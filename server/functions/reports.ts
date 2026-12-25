import { v } from 'convex/values';
import { internalMutation, query } from '../runtime/server';
import { badInput } from './lib/errors';
import { buildReport, istDateOf, istDayStart, istDayStartOf } from './lib/reports';
import { requireStaff } from './lib/tenant';

const DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Today so far, live. Owner and manager only. */
export const today = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurant, restaurantId } = await requireStaff(ctx, ['owner', 'manager'], a.hostSlug);
    const start = istDayStartOf(Date.now());
    const report = await buildReport(ctx, restaurant, start, start + DAY_MS);
    const visits = await ctx.db
      .query('visits')
      .withIndex('by_restaurant_closed', (q) => q.eq('restaurantId', restaurantId).eq('closedAt', undefined))
      .collect();
    const tables = (await ctx.db.query('tables').withIndex('by_restaurant_number', (q) => q.eq('restaurantId', restaurantId)).collect()).filter((t) => t.active);
    const feedback = (await ctx.db.query('feedback').withIndex('by_restaurant_created', (q) => q.eq('restaurantId', restaurantId).gte('createdAt', start)).collect());
    return {
      date: istDateOf(start),
      ...report,
      avgTicketPaise: report.billsPaid ? Math.round(report.salesPaise / report.billsPaid) : 0,
      openTables: visits.length,
      totalTables: tables.length,
      feedbackCount: feedback.length,
      feedbackAvg: feedback.length ? Math.round((feedback.reduce((s, f) => s + f.rating, 0) / feedback.length) * 10) / 10 : 0,
    };
  },
});

/** The owner's money view: the last `days` India-time days, including today. */
export const owner = query({
  args: { hostSlug: v.string(), days: v.number() },
  handler: async (ctx, a) => {
    const { restaurantId } = await requireStaff(ctx, ['owner'], a.hostSlug);
    if (a.days !== 7 && a.days !== 30) throw badInput('Pick 7 or 30 days.');
    const start = istDayStartOf(Date.now()) - (a.days - 1) * DAY_MS;
    const bills = (
      await ctx.db.query('bills').withIndex('by_restaurant_paid', (q) => q.eq('restaurantId', restaurantId).gte('paidAt', start)).collect()
    ).filter((b) => b.status === 'paid');
    const byDay = Array.from({ length: a.days }, (_, i) => ({ date: istDateOf(start + i * DAY_MS), salesPaise: 0, bills: 0 }));
    for (const b of bills) {
      const day = byDay[Math.floor((b.paidAt! - start) / DAY_MS)];
      if (!day) continue;
      day.salesPaise += b.totalPaise;
      day.bills += 1;
    }
    // shortcut: reads every payment of the restaurant; add a by-date index when a restaurant passes a few thousand payments.
    const payments = (
      await ctx.db.query('payments').withIndex('by_restaurant_bill', (q) => q.eq('restaurantId', restaurantId)).collect()
    ).filter((p) => p.createdAt >= start);
    const methods = (['cash', 'upi', 'card', 'other'] as const)
      .map((method) => ({ method, paise: payments.filter((p) => p.method === method).reduce((s, p) => s + p.amountPaise, 0) }))
      .filter((m) => m.paise > 0);
    const ratings = await ctx.db
      .query('feedback')
      .withIndex('by_restaurant_created', (q) => q.eq('restaurantId', restaurantId).gte('createdAt', start))
      .collect();
    return {
      salesPaise: byDay.reduce((s, d) => s + d.salesPaise, 0),
      gstPaise: bills.reduce((s, b) => s + b.cgstPaise + b.sgstPaise, 0),
      discountPaise: bills.reduce((s, b) => s + b.discountPaise, 0),
      billsPaid: bills.length,
      byDay,
      methods,
      ratingCount: ratings.length,
      ratingAvg: ratings.length ? Math.round((ratings.reduce((s, f) => s + f.rating, 0) / ratings.length) * 10) / 10 : 0,
      recent: ratings.sort((x, y) => y.createdAt - x.createdAt).slice(0, 8).map((f) => ({ date: istDateOf(f.createdAt), rating: f.rating, comment: f.comment ?? '' })),
    };
  },
});

/** Stored nightly rows for a date range ("YYYY-MM-DD", at most 92 days). */
export const range = query({
  args: { hostSlug: v.string(), from: v.string(), to: v.string() },
  handler: async (ctx, a) => {
    const { restaurantId } = await requireStaff(ctx, ['owner', 'manager'], a.hostSlug);
    if (!DATE_RE.test(a.from) || !DATE_RE.test(a.to) || a.from > a.to) throw badInput('Pick a valid date range.');
    if ((istDayStart(a.to) - istDayStart(a.from)) / DAY_MS > 92) throw badInput('Pick at most 3 months at a time.');
    return await ctx.db
      .query('dailyReports')
      .withIndex('by_restaurant_date', (q) => q.eq('restaurantId', restaurantId).gte('date', a.from).lte('date', a.to))
      .collect();
  },
});

/** Nightly job (04:00 India time): writes yesterday's row for every live restaurant. Safe to run twice. */
export const closeDay = internalMutation({
  args: { now: v.optional(v.number()) },
  handler: async (ctx, a) => {
    const now = a.now ?? Date.now();
    const end = istDayStartOf(now);
    const start = end - DAY_MS;
    const date = istDateOf(start);
    const restaurants = await ctx.db.query('restaurants').collect();
    let written = 0;
    for (const r of restaurants) {
      if (r.status !== 'live') continue;
      const { ordersCount, salesPaise, gstPaise, byChannel, topItems, avgPrepMinutes } = await buildReport(ctx, r, start, end);
      const row = { restaurantId: r._id, date, ordersCount, salesPaise, gstPaise, byChannel, topItems, avgPrepMinutes, createdAt: now };
      const existing = await ctx.db
        .query('dailyReports')
        .withIndex('by_restaurant_date', (q) => q.eq('restaurantId', r._id).eq('date', date))
        .unique();
      if (existing) await ctx.db.replace(existing._id, row);
      else await ctx.db.insert('dailyReports', row);
      written += 1;
    }
    return written;
  },
});
