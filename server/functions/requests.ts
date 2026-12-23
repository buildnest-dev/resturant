import { ConvexError, v } from 'convex/values';
import type { Id } from '../../convex/_generated/dataModel';
import { internal } from '../runtime/api';
import { mutation, query } from '../runtime/server';
import { notFound } from './lib/errors';
import { limiter } from './lib/limits';
import { requireGuest, requireStaff } from './lib/tenant';

const FLOOR_ROLES = ['owner', 'manager', 'cashier', 'waiter'] as const;

export const create = mutation({
  args: { hostSlug: v.string(), visitToken: v.string(), label: v.string() },
  handler: async (ctx, a) => {
    const { restaurantId, tableId, visitId } = await requireGuest(ctx, a.visitToken, a.hostSlug);
    const label = a.label.trim().slice(0, 60);
    if (!label) throw new ConvexError({ code: 'BAD_INPUT', message: 'Say what you need.' });
    const limited = await limiter.limit(ctx, 'requestPerVisit', { key: visitId });
    if (!limited.ok) throw new ConvexError({ code: 'RATE_LIMITED', retryAfterMs: limited.retryAfter });
    const id = await ctx.db.insert('requests', { restaurantId, tableId, visitId, label, status: 'open', createdAt: Date.now() });
    await ctx.scheduler.runAfter(120_000, internal.automations.requestOpen, { requestId: id });
  },
});

/** Open and assigned requests, oldest first. */
export const list = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurantId } = await requireStaff(ctx, FLOOR_ROLES, a.hostSlug);
    const rows = [
      ...(await ctx.db.query('requests').withIndex('by_restaurant_status', (q) => q.eq('restaurantId', restaurantId).eq('status', 'open')).collect()),
      ...(await ctx.db.query('requests').withIndex('by_restaurant_status', (q) => q.eq('restaurantId', restaurantId).eq('status', 'assigned')).collect()),
    ].sort((x, y) => x.createdAt - y.createdAt);
    const out: { id: Id<'requests'>; tableNumber: number; label: string; status: 'open' | 'assigned' | 'resolved'; createdAt: number }[] = [];
    for (const r of rows) {
      const t = await ctx.db.get(r.tableId);
      out.push({ id: r._id, tableNumber: t?.number ?? 0, label: r.label, status: r.status, createdAt: r.createdAt });
    }
    return out;
  },
});

export const setStatus = mutation({
  args: { hostSlug: v.string(), requestId: v.id('requests'), to: v.union(v.literal('assigned'), v.literal('resolved')) },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, FLOOR_ROLES, a.hostSlug);
    const r = await ctx.db.get(a.requestId);
    if (!r || r.restaurantId !== restaurantId) throw notFound();
    await ctx.db.patch(r._id, { status: a.to, assignedTo: r.assignedTo ?? staff._id });
  },
});
