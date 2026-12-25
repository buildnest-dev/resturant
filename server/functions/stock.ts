/** Kitchen stock. The kitchen (also a paired kitchen screen), manager and owner all work on it. */
import { v } from 'convex/values';
import type { Id } from '../types';
import { mutation, query, type MutationCtx } from '../runtime/server';
import { writeAudit } from './lib/audit';
import { badInput, notFound } from './lib/errors';
import { round3, stockOf, stockStatus } from './lib/stock';
import { requireKitchen } from './lib/tenant';

const ROLES = ['owner', 'manager', 'kitchen'] as const;
const UNITS = ['kg', 'g', 'litre', 'ml', 'pcs', 'packet'];
const MAX_ITEMS = 300;
const MAX_QTY = 100_000;

const amount = (n: number | undefined, what: string) => {
  if (n === undefined) return undefined;
  if (!(n >= 0 && n <= MAX_QTY)) throw badInput(`${what} must be a number from 0 to ${MAX_QTY}.`);
  return round3(n);
};

async function own(ctx: MutationCtx, hostSlug: string, stockId: Id<'stock'>) {
  const who = await requireKitchen(ctx, ROLES, hostSlug);
  const item = await ctx.db.get(stockId);
  if (!item || item.restaurantId !== who.restaurantId) throw notFound();
  return { ...who, item };
}

export const list = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurant, restaurantId } = await requireKitchen(ctx, ROLES, a.hostSlug);
    const dishes = (await ctx.db.query('menuItems').withIndex('by_restaurant', (q) => q.eq('restaurantId', restaurantId)).collect()).filter((d) => d.active);
    const items = (await stockOf(ctx, restaurantId)).sort((x, y) => x.name.localeCompare(y.name));
    return {
      restaurantName: restaurant.name,
      dishes: dishes.map((d) => ({ id: d._id, name: d.name })),
      items: items.map((s) => ({
        id: s._id,
        name: s.name,
        unit: s.unit,
        qty: s.qty,
        lowAt: s.lowAt,
        fullAt: s.fullAt,
        status: stockStatus(s),
        /** What to buy to be full again, when the numbers for that are known. */
        toBuy: s.fullAt !== undefined ? Math.max(0, round3(s.fullAt - (s.qty ?? 0))) || undefined : undefined,
        usedIn: dishes.flatMap((d) => (d.uses ?? []).filter((u) => u.stockId === s._id).map((u) => ({ dishId: d._id, name: d.name, qty: u.qty }))),
      })),
    };
  },
});

/** Adds an item, or changes its name, unit and levels. */
export const save = mutation({
  args: {
    hostSlug: v.string(),
    stockId: v.optional(v.id('stock')),
    name: v.string(),
    unit: v.string(),
    qty: v.optional(v.number()),
    lowAt: v.optional(v.number()),
    fullAt: v.optional(v.number()),
  },
  handler: async (ctx, a) => {
    const { restaurantId } = await requireKitchen(ctx, ROLES, a.hostSlug);
    const name = a.name.trim().replace(/\s+/g, ' ');
    if (name.length < 1 || name.length > 40) throw badInput('A name is 1 to 40 letters.');
    if (!UNITS.includes(a.unit)) throw badInput('Unknown unit.');
    const all = await stockOf(ctx, restaurantId);
    if (all.some((s) => s._id !== a.stockId && s.name.toLowerCase() === name.toLowerCase())) throw badInput(`${name} is already on the list.`);
    const fields = { name, unit: a.unit, qty: amount(a.qty, 'Quantity'), lowAt: amount(a.lowAt, 'Low level'), fullAt: amount(a.fullAt, 'Full level'), updatedAt: Date.now() };
    if (a.stockId) {
      if (!all.some((s) => s._id === a.stockId)) throw notFound();
      await ctx.db.patch(a.stockId, fields);
      return a.stockId;
    }
    if (all.length >= MAX_ITEMS) throw badInput('The stock list is full.');
    return await ctx.db.insert('stock', { restaurantId, ...fields });
  },
});

/** The kitchen's one tap: running low, finished, or fine after all. */
export const mark = mutation({
  args: { hostSlug: v.string(), stockId: v.id('stock'), to: v.union(v.literal('low'), v.literal('finished'), v.literal('ok')) },
  handler: async (ctx, a) => {
    const { staff, restaurantId, item } = await own(ctx, a.hostSlug, a.stockId);
    if (a.to === 'ok' && item.qty !== undefined && item.qty <= 0) throw badInput(`Enter how much ${item.name} there is.`);
    await ctx.db.patch(item._id, {
      mark: a.to === 'ok' ? undefined : a.to,
      qty: a.to === 'finished' && item.qty !== undefined ? 0 : item.qty,
      updatedAt: Date.now(),
    });
    await writeAudit(ctx, { restaurantId, actorStaffId: staff?._id, action: `stock.${a.to}`, target: item.name });
  },
});

/** Stock came in from the market. Without a number the item is simply available again. */
export const bought = mutation({
  args: { hostSlug: v.string(), stockId: v.id('stock'), qty: v.optional(v.number()) },
  handler: async (ctx, a) => {
    const { staff, restaurantId, item } = await own(ctx, a.hostSlug, a.stockId);
    const added = amount(a.qty, 'Quantity');
    if (added === undefined && item.qty !== undefined) throw badInput(`Enter how much ${item.name} came in.`);
    await ctx.db.patch(item._id, {
      mark: undefined,
      qty: added === undefined ? undefined : round3((item.qty ?? 0) + added),
      updatedAt: Date.now(),
    });
    await writeAudit(ctx, { restaurantId, actorStaffId: staff?._id, action: 'stock.bought', target: item.name, detail: added === undefined ? '' : `${added} ${item.unit}` });
  },
});

export const remove = mutation({
  args: { hostSlug: v.string(), stockId: v.id('stock') },
  handler: async (ctx, a) => {
    const { restaurantId, item } = await own(ctx, a.hostSlug, a.stockId);
    const dishes = await ctx.db.query('menuItems').withIndex('by_restaurant', (q) => q.eq('restaurantId', restaurantId)).collect();
    for (const d of dishes) {
      if (d.uses?.some((u) => u.stockId === item._id)) await ctx.db.patch(d._id, { uses: d.uses.filter((u) => u.stockId !== item._id) });
    }
    await ctx.db.delete(item._id);
  },
});

/** How much of an item one plate of a dish takes. 0 removes the link. */
export const setUse = mutation({
  args: { hostSlug: v.string(), stockId: v.id('stock'), dishId: v.id('menuItems'), qty: v.number() },
  handler: async (ctx, a) => {
    const { restaurantId, item } = await own(ctx, a.hostSlug, a.stockId);
    const dish = await ctx.db.get(a.dishId);
    if (!dish || dish.restaurantId !== restaurantId) throw notFound();
    const qty = amount(a.qty, 'Quantity per plate')!;
    const rest = (dish.uses ?? []).filter((u) => u.stockId !== item._id);
    await ctx.db.patch(dish._id, { uses: qty > 0 ? [...rest, { stockId: item._id, qty }] : rest });
  },
});
