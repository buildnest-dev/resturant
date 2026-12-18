import { ConvexError, v } from 'convex/values';
import { mutation } from './_generated/server';
import { findBill } from './lib/bills';
import { badInput } from './lib/errors';
import { limiter } from './lib/limits';
import { requireGuest } from './lib/tenant';

/** One rating per visit, after the bill is paid. A rating and an optional comment; no name, no phone. */
export const submit = mutation({
  args: { hostSlug: v.string(), visitToken: v.string(), rating: v.number(), comment: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const { restaurantId, visitId, visit } = await requireGuest(ctx, a.visitToken, a.hostSlug, { allowClosed: true });
    if (!Number.isInteger(a.rating) || a.rating < 1 || a.rating > 5) throw badInput('Pick 1 to 5 stars.');
    const limited = await limiter.limit(ctx, 'feedbackPerVisit', { key: visitId });
    if (!limited.ok) throw new ConvexError({ code: 'RATE_LIMITED', retryAfterMs: limited.retryAfter });
    const bill = await findBill(ctx, restaurantId, visit._id);
    if (bill?.status !== 'paid') throw badInput('You can rate after the bill is paid.');
    const existing = await ctx.db.query('feedback').withIndex('by_visit', (q) => q.eq('visitId', visitId)).collect();
    if (existing.length > 0) return;
    await ctx.db.insert('feedback', { restaurantId, visitId, rating: a.rating, comment: (a.comment ?? '').trim().slice(0, 400) || undefined, createdAt: Date.now() });
  },
});
