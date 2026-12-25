import { ConvexError, v } from 'convex/values';
import type { Doc } from '../types';
import { internal } from '../runtime/api';
import { mutation, query, type QueryCtx } from '../runtime/server';
import { writeAudit } from './lib/audit';
import { badInput, forbidden, notFound } from './lib/errors';
import { limiter } from './lib/limits';
import { ACTIVE_STATUSES, assertBillOpen, createOrder, ensureOpenVisit, itemsFor } from './lib/orders';
import { istDayStartOf } from './lib/reports';
import { useStock } from './lib/stock';
import { requireGuest, requireKitchen, requireStaff } from './lib/tenant';

const lineV = v.object({
  menuItemId: v.id('menuItems'),
  qty: v.number(),
  options: v.optional(v.array(v.string())),
  note: v.optional(v.string()),
  diner: v.optional(v.string()),
});

/** A guest orders for their own table. The browser sends dish ids and counts; the server sets every price. */
export const placeGuest = mutation({
  args: { hostSlug: v.string(), visitToken: v.string(), lines: v.array(lineV), note: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const { restaurantId, tableId, visitId, restaurant } = await requireGuest(ctx, a.visitToken, a.hostSlug);
    const table = (await ctx.db.get(tableId))!;
    if (restaurant.settings.requireSeatedBeforeGuestOrder && table.status === 'free') {
      throw new ConvexError({ code: 'WAIT_FOR_WAITER' });
    }
    await assertBillOpen(ctx, restaurantId, visitId);
    const limited = await limiter.limit(ctx, 'orderPerVisit', { key: visitId });
    if (!limited.ok) throw new ConvexError({ code: 'RATE_LIMITED', retryAfterMs: limited.retryAfter });
    return await createOrder(ctx, { restaurantId, table, visitId, source: 'guest', lines: a.lines, note: a.note });
  },
});

export const placeStaff = mutation({
  args: { hostSlug: v.string(), tableNumber: v.number(), lines: v.array(lineV), note: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, ['owner', 'manager', 'cashier', 'waiter'], a.hostSlug);
    const table = await ctx.db
      .query('tables')
      .withIndex('by_restaurant_number', (q) => q.eq('restaurantId', restaurantId).eq('number', a.tableNumber))
      .unique();
    if (!table || !table.active) throw notFound();
    const visit = await ensureOpenVisit(ctx, table, 'staff');
    const fresh = (await ctx.db.get(table._id))!;
    return await createOrder(ctx, {
      restaurantId,
      table: fresh,
      visitId: visit._id,
      source: staff.role === 'cashier' ? 'cashier' : 'waiter',
      placedBy: staff._id,
      lines: a.lines,
      note: a.note,
    });
  },
});

const CHANNEL_NAME = { zomato: 'Zomato', swiggy: 'Swiggy', direct: 'Direct' } as const;
const DELIVERY_ROLES = ['owner', 'manager', 'cashier'] as const;

/**
 * A Zomato, Swiggy or direct order typed in by hand. Only a short piece of the platform's order number
 * is kept: there is no room for a phone number, because we never store guest details.
 */
export const enterDelivery = mutation({
  args: {
    hostSlug: v.string(),
    channel: v.union(v.literal('zomato'), v.literal('swiggy'), v.literal('direct')),
    reference: v.string(),
    lines: v.array(lineV),
    note: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, DELIVERY_ROLES, a.hostSlug);
    const reference = a.reference.trim().replace(/^#/, '');
    if (!/^[A-Za-z0-9-]{1,6}$/.test(reference)) throw badInput('Enter the last 1 to 6 letters or digits of the order number.');
    const customerLabel = `${CHANNEL_NAME[a.channel]} #${reference}`;
    const order = await createOrder(ctx, {
      restaurantId,
      channel: a.channel,
      customerLabel,
      source: 'cashier',
      placedBy: staff._id,
      lines: a.lines,
      note: a.note,
    });
    await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'order.delivery', target: `KOT ${order.kotNumber}`, detail: customerLabel });
    return order;
  },
});

/** Delivery orders of today, plus any older one still in the kitchen. Never part of a table bill. */
export const delivery = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurantId } = await requireStaff(ctx, DELIVERY_ROLES, a.hostSlug);
    const found = new Map<string, Doc<'orders'>>();
    const today = await ctx.db
      .query('orders')
      .withIndex('by_restaurant_created', (q) => q.eq('restaurantId', restaurantId).gte('createdAt', istDayStartOf(Date.now())))
      .collect();
    for (const o of today) found.set(o._id, o);
    for (const status of ACTIVE_STATUSES) {
      for (const o of await ctx.db
        .query('orders')
        .withIndex('by_restaurant_status', (q) => q.eq('restaurantId', restaurantId).eq('status', status))
        .collect()) found.set(o._id, o);
    }
    const rows = [...found.values()].filter((o) => o.channel !== 'dine_in').sort((x, y) => y.createdAt - x.createdAt);
    return await Promise.all(rows.map((o) => view(ctx, o, undefined)));
  },
});

async function view(ctx: QueryCtx, o: Doc<'orders'>, tableNumber: number | undefined) {
  return {
    id: o._id,
    kotNumber: o.kotNumber,
    tableNumber,
    status: o.status,
    createdAt: o.createdAt,
    statusTimes: o.statusTimes,
    note: o.note,
    source: o.source === 'guest' ? ('guest' as const) : ('staff' as const),
    channel: o.channel,
    label: o.customerLabel,
    items: await itemsFor(ctx, o._id, o.restaurantId),
  };
}

async function tableNumbers(ctx: QueryCtx, restaurantId: Doc<'restaurants'>['_id']) {
  const tables = await ctx.db
    .query('tables')
    .withIndex('by_restaurant_number', (q) => q.eq('restaurantId', restaurantId))
    .collect();
  return new Map(tables.map((t) => [t._id, t.number]));
}

/** The kitchen's queue, oldest first. Live. */
export const kitchenQueue = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurantId } = await requireKitchen(ctx, ['owner', 'manager', 'kitchen'], a.hostSlug);
    const numbers = await tableNumbers(ctx, restaurantId);
    const rows: Doc<'orders'>[] = [];
    for (const status of ACTIVE_STATUSES) {
      rows.push(
        ...(await ctx.db
          .query('orders')
          .withIndex('by_restaurant_status', (q) => q.eq('restaurantId', restaurantId).eq('status', status))
          .collect())
      );
    }
    rows.sort((x, y) => x.createdAt - y.createdAt);
    return await Promise.all(rows.map((o) => view(ctx, o, o.tableId ? numbers.get(o.tableId) : undefined)));
  },
});

/**
 * Orders the floor needs: everything in progress, plus served orders of tables still open
 * (the cashier bills them). Orders of closed visits never come back.
 */
export const live = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurantId } = await requireStaff(ctx, ['owner', 'manager', 'cashier', 'waiter'], a.hostSlug);
    const numbers = await tableNumbers(ctx, restaurantId);
    const seen = new Set<string>();
    const rows: Doc<'orders'>[] = [];
    const add = (o: Doc<'orders'>) => {
      if (!seen.has(o._id)) {
        seen.add(o._id);
        rows.push(o);
      }
    };
    for (const status of ACTIVE_STATUSES) {
      for (const o of await ctx.db
        .query('orders')
        .withIndex('by_restaurant_status', (q) => q.eq('restaurantId', restaurantId).eq('status', status))
        .collect()) add(o);
    }
    const openVisits = await ctx.db
      .query('visits')
      .withIndex('by_restaurant_closed', (q) => q.eq('restaurantId', restaurantId).eq('closedAt', undefined))
      .collect();
    for (const vis of openVisits) {
      for (const o of await ctx.db
        .query('orders')
        .withIndex('by_restaurant_visit', (q) => q.eq('restaurantId', restaurantId).eq('visitId', vis._id))
        .collect()) if (o.status !== 'declined') add(o);
    }
    rows.sort((x, y) => x.createdAt - y.createdAt);
    const dineIn = rows.filter((o) => o.channel === 'dine_in'); // delivery has its own list
    return await Promise.all(dineIn.map((o) => view(ctx, o, o.tableId ? numbers.get(o.tableId) : undefined)));
  },
});

const NEXT: Record<Doc<'orders'>['status'], readonly Doc<'orders'>['status'][]> = {
  received: ['accepted', 'declined'],
  accepted: ['preparing'],
  preparing: ['ready'],
  ready: ['served'],
  served: [],
  declined: [],
};
const statusV = v.union(
  v.literal('accepted'),
  v.literal('preparing'),
  v.literal('ready'),
  v.literal('served'),
  v.literal('declined')
);

/** One step at a time, only along the allowed path. Kitchen cooks; waiters mark served, cashiers hand over delivery. */
export const setStatus = mutation({
  args: { hostSlug: v.string(), orderId: v.id('orders'), to: statusV, reason: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const { staff, device, restaurantId } = await requireKitchen(ctx, ['owner', 'manager', 'kitchen', 'waiter', 'cashier'], a.hostSlug);
    if (staff?.role === 'waiter' && a.to !== 'served') throw forbidden();
    if (device && a.to === 'served') throw forbidden();
    const order = await ctx.db.get(a.orderId);
    if (!order || order.restaurantId !== restaurantId) throw notFound();
    if (staff?.role === 'cashier' && (a.to !== 'served' || order.channel === 'dine_in')) throw forbidden();
    if (!NEXT[order.status].includes(a.to)) throw badInput(`An order that is ${order.status} cannot go to ${a.to}.`);
    await ctx.db.patch(order._id, {
      status: a.to,
      statusTimes: { ...order.statusTimes, [a.to]: Date.now() },
      declineReason: a.to === 'declined' ? (a.reason ?? '').trim().slice(0, 120) || undefined : undefined,
    });
    if (a.to === 'preparing') await useStock(ctx, order);
    if (a.to === 'ready') await ctx.scheduler.runAfter(90_000, internal.automations.readyWaiting, { orderId: order._id });
    await writeAudit(ctx, { restaurantId, actorStaffId: staff?._id, action: `order.${a.to}`, target: `KOT ${order.kotNumber}`, detail: device?.label });
  },
});
