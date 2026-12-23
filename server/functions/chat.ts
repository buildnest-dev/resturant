import { ConvexError, v } from 'convex/values';
import type { Id } from '../../convex/_generated/dataModel';
import { mutation, query } from '../runtime/server';
import { notFound } from './lib/errors';
import { limiter } from './lib/limits';
import { firstName } from './lib/orders';
import { requireGuest, requireStaff } from './lib/tenant';

const FLOOR_ROLES = ['owner', 'manager', 'cashier', 'waiter'] as const;
const clean = (text: string) => {
  const t = text.trim().slice(0, 400);
  if (!t) throw new ConvexError({ code: 'BAD_INPUT', message: 'Write a message first.' });
  return t;
};

export const sendGuest = mutation({
  args: { hostSlug: v.string(), visitToken: v.string(), text: v.string() },
  handler: async (ctx, a) => {
    const { restaurantId, tableId, visitId } = await requireGuest(ctx, a.visitToken, a.hostSlug);
    const text = clean(a.text);
    const limited = await limiter.limit(ctx, 'chatPerVisit', { key: visitId });
    if (!limited.ok) throw new ConvexError({ code: 'RATE_LIMITED', retryAfterMs: limited.retryAfter });
    await ctx.db.insert('messages', { restaurantId, tableId, visitId, sender: 'guest', text, createdAt: Date.now() });
  },
});

export const sendStaff = mutation({
  args: { hostSlug: v.string(), tableNumber: v.number(), text: v.string() },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, FLOOR_ROLES, a.hostSlug);
    const text = clean(a.text);
    const table = await ctx.db
      .query('tables')
      .withIndex('by_restaurant_number', (q) => q.eq('restaurantId', restaurantId).eq('number', a.tableNumber))
      .unique();
    if (!table || !table.currentVisitId) throw notFound(); // nobody is seated there
    const visit = await ctx.db.get(table.currentVisitId);
    if (!visit || visit.closedAt !== undefined) throw notFound();
    await ctx.db.insert('messages', {
      restaurantId,
      tableId: table._id,
      visitId: visit._id,
      sender: 'staff',
      staffDocId: staff._id,
      text,
      createdAt: Date.now(),
    });
  },
});

/** Chat for every table that is open now, oldest first. */
export const threads = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurantId } = await requireStaff(ctx, FLOOR_ROLES, a.hostSlug);
    const visits = await ctx.db
      .query('visits')
      .withIndex('by_restaurant_closed', (q) => q.eq('restaurantId', restaurantId).eq('closedAt', undefined))
      .collect();
    const out: { id: Id<'messages'>; tableNumber: number; sender: 'guest' | 'staff'; senderName: string; text: string; createdAt: number }[] = [];
    for (const vis of visits) {
      const table = await ctx.db.get(vis.tableId);
      const rows = await ctx.db
        .query('messages')
        .withIndex('by_restaurant_visit', (q) => q.eq('restaurantId', restaurantId).eq('visitId', vis._id))
        .collect();
      for (const m of rows) {
        const who = m.staffDocId ? await ctx.db.get(m.staffDocId) : null;
        out.push({
          id: m._id,
          tableNumber: table?.number ?? 0,
          sender: m.sender,
          senderName: m.sender === 'staff' ? firstName(who?.name ?? 'Staff') : 'Guest',
          text: m.text,
          createdAt: m.createdAt,
        });
      }
    }
    return out.sort((x, y) => x.createdAt - y.createdAt);
  },
});
