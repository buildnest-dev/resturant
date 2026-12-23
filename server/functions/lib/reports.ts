import type { Doc } from '../../../convex/_generated/dataModel';
import type { QueryCtx } from '../../runtime/server';

const IST_MS = 5.5 * 3_600_000;
const DAY_MS = 86_400_000;

/** Start (as a UTC millisecond) of an India-time calendar day given as "YYYY-MM-DD". */
export const istDayStart = (date: string) => Date.parse(`${date}T00:00:00Z`) - IST_MS;
export const istDayStartOf = (ms: number) => Math.floor((ms + IST_MS) / DAY_MS) * DAY_MS - IST_MS;
export const istDateOf = (ms: number) => new Date(ms + IST_MS).toISOString().slice(0, 10);

/** Sales and activity for restaurant `r` between two moments. One function so "today" and the nightly row agree. */
export async function buildReport(ctx: QueryCtx, r: Doc<'restaurants'>, fromMs: number, toMs: number) {
  const orders = (
    await ctx.db
      .query('orders')
      .withIndex('by_restaurant_created', (q) => q.eq('restaurantId', r._id).gte('createdAt', fromMs).lt('createdAt', toMs))
      .collect()
  ).filter((o) => o.status !== 'declined');

  const channels = new Map<string, { channel: string; salesPaise: number; orders: number }>();
  const items = new Map<string, { name: string; qty: number; salesPaise: number }>();
  const hourly = Array.from({ length: 24 }, () => 0);
  let prepTotal = 0;
  let prepCount = 0;
  for (const o of orders) {
    const c = channels.get(o.channel) ?? { channel: o.channel, salesPaise: 0, orders: 0 };
    c.salesPaise += o.subtotalPaise;
    c.orders += 1;
    channels.set(o.channel, c);
    hourly[new Date(o.createdAt + IST_MS).getUTCHours()] += 1;
    if (o.statusTimes.ready) {
      prepTotal += (o.statusTimes.ready - o.createdAt) / 60_000;
      prepCount += 1;
    }
    const rows = await ctx.db
      .query('orderItems')
      .withIndex('by_restaurant_order', (q) => q.eq('restaurantId', r._id).eq('orderId', o._id))
      .collect();
    for (const i of rows) {
      if (i.voided) continue;
      const cur = items.get(i.nameSnapshot) ?? { name: i.nameSnapshot, qty: 0, salesPaise: 0 };
      cur.qty += i.qty;
      cur.salesPaise += i.qty * i.unitPaise;
      items.set(i.nameSnapshot, cur);
    }
  }

  const paid = await ctx.db
    .query('bills')
    .withIndex('by_restaurant_paid', (q) => q.eq('restaurantId', r._id).gte('paidAt', fromMs).lt('paidAt', toMs))
    .collect();
  const salesPaise = paid.filter((b) => b.status === 'paid').reduce((s, b) => s + b.totalPaise, 0);
  const gstPaise = paid.filter((b) => b.status === 'paid').reduce((s, b) => s + b.cgstPaise + b.sgstPaise, 0);

  return {
    ordersCount: orders.length,
    billsPaid: paid.length,
    salesPaise,
    gstPaise,
    byChannel: [...channels.values()].sort((a, b) => b.salesPaise - a.salesPaise),
    topItems: [...items.values()].sort((a, b) => b.qty - a.qty || b.salesPaise - a.salesPaise).slice(0, 10),
    avgPrepMinutes: prepCount ? Math.round((prepTotal / prepCount) * 10) / 10 : 0,
    hourly,
  };
}
