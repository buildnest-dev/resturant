import { v } from 'convex/values';
import { internal } from '../runtime/api';
import type { Doc, Id } from '../types';
import { internalMutation, type MutationCtx } from '../runtime/server';
import { writeAudit } from './lib/audit';
import { ensureBill } from './lib/bills';
import { closeVisit } from './lib/closeTable';
import { useStock } from './lib/stock';
import { ConvexError } from 'convex/values';

/**
 * Timers that run on the server, once, however many screens are open. Every job re-reads the row first and does
 * nothing if a person already moved it, so a timer can never undo or double a person's step.
 * Settings are read when the timer fires, so turning an automation off also stops timers already waiting.
 */

type Role = Doc<'alerts'>['roles'][number];

async function raiseAlert(ctx: MutationCtx, restaurant: Doc<'restaurants'>, kind: string, targetId: string, roles: Role[]) {
  if (!restaurant.settings.automations.alerts) return;
  const recent = await ctx.db
    .query('alerts')
    .withIndex('by_restaurant_created', (q) => q.eq('restaurantId', restaurant._id))
    .order('desc')
    .take(100);
  if (recent.some((a) => a.kind === kind && a.targetId === targetId)) return; // one alert per thing
  await ctx.db.insert('alerts', { restaurantId: restaurant._id, kind, targetId, roles, createdAt: Date.now() });
}

async function liveRestaurant(ctx: MutationCtx, id: Id<'restaurants'>) {
  const r = await ctx.db.get(id);
  return r && r.status === 'live' ? r : null;
}

export const autoAccept = internalMutation({
  args: { orderId: v.id('orders') },
  handler: async (ctx, a) => {
    const order = await ctx.db.get(a.orderId);
    if (!order || order.status !== 'received') return;
    const r = await liveRestaurant(ctx, order.restaurantId);
    const startAfter = r?.settings.automations.autoStartSec;
    if (!r || r.settings.automations.autoAcceptSec === null) return;
    await ctx.db.patch(order._id, { status: 'accepted', statusTimes: { ...order.statusTimes, accepted: Date.now() } });
    await writeAudit(ctx, { restaurantId: r._id, action: 'order.accepted', target: `KOT ${order.kotNumber}`, detail: 'automatic' });
    if (startAfter !== null && startAfter !== undefined) {
      await ctx.scheduler.runAfter(startAfter * 1000, internal.automations.autoStart, { orderId: order._id });
    }
  },
});

export const autoStart = internalMutation({
  args: { orderId: v.id('orders') },
  handler: async (ctx, a) => {
    const order = await ctx.db.get(a.orderId);
    if (!order || order.status !== 'accepted') return;
    const r = await liveRestaurant(ctx, order.restaurantId);
    if (!r || r.settings.automations.autoStartSec === null) return;
    await ctx.db.patch(order._id, { status: 'preparing', statusTimes: { ...order.statusTimes, preparing: Date.now() } });
    await useStock(ctx, order);
    await writeAudit(ctx, { restaurantId: r._id, action: 'order.preparing', target: `KOT ${order.kotNumber}`, detail: 'automatic' });
  },
});

export const lateCheck = internalMutation({
  args: { orderId: v.id('orders') },
  handler: async (ctx, a) => {
    const order = await ctx.db.get(a.orderId);
    if (!order || !['received', 'accepted', 'preparing'].includes(order.status)) return;
    const r = await liveRestaurant(ctx, order.restaurantId);
    if (r) await raiseAlert(ctx, r, 'late_order', order._id, ['kitchen', 'manager', 'owner']);
  },
});

export const readyWaiting = internalMutation({
  args: { orderId: v.id('orders') },
  handler: async (ctx, a) => {
    const order = await ctx.db.get(a.orderId);
    if (!order || order.status !== 'ready') return;
    const r = await liveRestaurant(ctx, order.restaurantId);
    if (r) await raiseAlert(ctx, r, 'ready_waiting', order._id, order.channel === 'dine_in' ? ['waiter', 'manager', 'owner'] : ['cashier', 'manager', 'owner']);
  },
});

export const requestOpen = internalMutation({
  args: { requestId: v.id('requests') },
  handler: async (ctx, a) => {
    const req = await ctx.db.get(a.requestId);
    if (!req || req.status !== 'open') return;
    const r = await liveRestaurant(ctx, req.restaurantId);
    if (r) await raiseAlert(ctx, r, 'request_open', req._id, ['waiter', 'manager', 'owner']);
  },
});

export const autoApproveBill = internalMutation({
  args: { billId: v.id('bills') },
  handler: async (ctx, a) => {
    const bill = await ctx.db.get(a.billId);
    if (!bill || bill.status !== 'requested' || !bill.visitId) return;
    const r = await liveRestaurant(ctx, bill.restaurantId);
    if (!r || r.settings.automations.autoApproveBillSec === null) return;
    const visit = await ctx.db.get(bill.visitId);
    if (!visit || visit.closedAt !== undefined) return;
    const fresh = await ensureBill(ctx, r, visit); // pick up any late order before the numbers freeze
    if (fresh.totalPaise <= 0) return;
    await ctx.db.patch(fresh._id, { status: 'approved' });
    await ctx.db.patch(visit.tableId, { status: 'paying' });
    await writeAudit(ctx, { restaurantId: r._id, action: 'bill.approved', target: String(visit.tableId), detail: 'automatic' });
  },
});

export const autoCloseTable = internalMutation({
  args: { tableId: v.id('tables'), visitId: v.id('visits') },
  handler: async (ctx, a) => {
    const table = await ctx.db.get(a.tableId);
    if (!table || table.currentVisitId !== a.visitId) return;
    const r = await liveRestaurant(ctx, table.restaurantId);
    if (!r || r.settings.automations.autoCloseTableSec === null) return;
    const visit = await ctx.db.get(a.visitId);
    if (!visit || visit.closedAt !== undefined) return;
    try {
      await closeVisit(ctx, table, visit);
    } catch (e) {
      if (e instanceof ConvexError) return; // not ready to close (kitchen busy, unpaid): leave it to a person
      throw e;
    }
    await writeAudit(ctx, { restaurantId: r._id, action: 'table.closed', target: `T${table.number}`, detail: 'automatic' });
  },
});
