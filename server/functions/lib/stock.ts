import type { Doc, Id } from '../../types';
import type { MutationCtx, QueryCtx } from '../../runtime/server';

/** Kitchen quantities are kg and litres: three decimals is one gram. */
export const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** `qty` is optional: an item nobody counts is only ever marked low or finished by hand. */
export function stockStatus(s: Pick<Doc<'stock'>, 'qty' | 'lowAt' | 'mark'>): 'ok' | 'low' | 'finished' {
  if (s.mark === 'finished' || (s.qty !== undefined && s.qty <= 0)) return 'finished';
  if (s.mark === 'low' || (s.qty !== undefined && s.lowAt !== undefined && s.qty <= s.lowAt)) return 'low';
  return 'ok';
}

export function stockOf(ctx: Pick<QueryCtx, 'db'>, restaurantId: Id<'restaurants'>) {
  return ctx.db.query('stock').withIndex('by_restaurant', (q) => q.eq('restaurantId', restaurantId)).collect();
}

export async function finishedStock(ctx: Pick<QueryCtx, 'db'>, restaurantId: Id<'restaurants'>) {
  return new Set<string>((await stockOf(ctx, restaurantId)).filter((s) => stockStatus(s) === 'finished').map((s) => s._id));
}

/** A dish is off the menu by itself while something it needs is finished. */
export const needsFinished = (item: Pick<Doc<'menuItems'>, 'uses'>, finished: Set<string>) => Boolean(item.uses?.some((u) => finished.has(u.stockId)));

/** Takes an order's ingredients out of the counted stock. Call once, when cooking starts. */
export async function useStock(ctx: MutationCtx, order: Pick<Doc<'orders'>, '_id' | 'restaurantId'>) {
  const lines = await ctx.db
    .query('orderItems')
    .withIndex('by_restaurant_order', (q) => q.eq('restaurantId', order.restaurantId).eq('orderId', order._id))
    .collect();
  const used = new Map<Id<'stock'>, number>();
  for (const line of lines) {
    if (line.voided) continue;
    const item = await ctx.db.get(line.menuItemId);
    for (const u of item?.uses ?? []) used.set(u.stockId, (used.get(u.stockId) ?? 0) + u.qty * line.qty);
  }
  for (const [id, amount] of used) {
    const s = await ctx.db.get(id);
    if (s?.qty !== undefined) await ctx.db.patch(id, { qty: Math.max(0, round3(s.qty - amount)), updatedAt: Date.now() });
  }
}
