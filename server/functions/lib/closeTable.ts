import type { Doc } from '../../types';
import type { MutationCtx } from '../../runtime/server';
import { badInput } from './errors';
import { billableLines, findBill } from './bills';

/**
 * Ends a visit and frees the table. Refuses unless the bill is paid (or nothing was billed) and the kitchen
 * has finished. Used by the cashier's Close button and by the auto-close timer, so both follow the same rules.
 */
export async function closeVisit(ctx: MutationCtx, table: Doc<'tables'>, visit: Doc<'visits'>) {
  const restaurantId = table.restaurantId;
  const bill = await findBill(ctx, restaurantId, visit._id);
  const { lines } = await billableLines(ctx, restaurantId, visit._id);
  if (lines.length > 0 && bill?.status !== 'paid') throw badInput('Collect payment before closing this table.');

  // Orders still being cooked would vanish from the kitchen's view of this table, so ask first.
  const orders = await ctx.db
    .query('orders')
    .withIndex('by_restaurant_visit', (q) => q.eq('restaurantId', restaurantId).eq('visitId', visit._id))
    .collect();
  if (orders.some((o) => o.status === 'received' || o.status === 'accepted' || o.status === 'preparing')) {
    throw badInput('The kitchen is still working on this table.');
  }

  // A paid table has its food: an order nobody marked Served must not stay on the screens.
  for (const o of orders.filter((x) => x.status === 'ready')) {
    await ctx.db.patch(o._id, { status: 'served', statusTimes: { ...o.statusTimes, served: Date.now() } });
  }

  await ctx.db.patch(visit._id, { closedAt: Date.now(), diners: [] }); // nicknames are wiped on close
  await ctx.db.patch(table._id, { currentVisitId: undefined, status: 'free' });
  const requests = await ctx.db
    .query('requests')
    .withIndex('by_restaurant_visit', (q) => q.eq('restaurantId', restaurantId).eq('visitId', visit._id))
    .collect();
  for (const r of requests) if (r.status !== 'resolved') await ctx.db.patch(r._id, { status: 'resolved' });
}
