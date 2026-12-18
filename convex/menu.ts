import { v } from 'convex/values';
import type { Doc, Id } from './_generated/dataModel';
import { mutation, query, type QueryCtx } from './_generated/server';
import { notFound } from './lib/errors';
import { writeAudit } from './lib/audit';
import { normalizeSlug } from './lib/pins';
import { requireStaff } from './lib/tenant';

async function present(ctx: QueryCtx, restaurant: Doc<'restaurants'>) {
  const categories = await ctx.db
    .query('menuCategories')
    .withIndex('by_restaurant', (q) => q.eq('restaurantId', restaurant._id))
    .collect();
  const items = await ctx.db
    .query('menuItems')
    .withIndex('by_restaurant', (q) => q.eq('restaurantId', restaurant._id))
    .collect();
  const catName = new Map(categories.map((c) => [c._id, c.name]));
  const out: { id: Id<'menuItems'>; name: string; category: string; pricePaise: number; description: string; veg: boolean; allergens: string[]; image: string | undefined; soldOut: boolean; bestseller: boolean; prepMinutes: number }[] = [];
  for (const i of items) {
    if (!i.active) continue;
    out.push({
      id: i._id,
      name: i.name,
      category: catName.get(i.categoryId) ?? 'Other',
      pricePaise: i.pricePaise,
      description: i.description,
      veg: i.veg,
      allergens: i.allergens,
      image: i.imageId ? ((await ctx.storage.getUrl(i.imageId)) ?? undefined) : i.imageUrl,
      soldOut: i.soldOut,
      bestseller: i.bestseller,
      prepMinutes: i.prepMinutes,
    });
  }
  return out;
}

/** Public: a live restaurant's menu by its address. Sold-out dishes are shown as sold out, not hidden. */
export const list = query({
  args: { slug: v.string() },
  handler: async (ctx, a) => {
    const restaurant = await ctx.db
      .query('restaurants')
      .withIndex('by_slug', (q) => q.eq('slug', normalizeSlug(a.slug)))
      .unique();
    if (!restaurant || restaurant.status !== 'live') return null;
    return await present(ctx, restaurant);
  },
});

export const listAll = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurant } = await requireStaff(ctx, ['owner', 'manager', 'cashier', 'kitchen', 'waiter'], a.hostSlug);
    return await present(ctx, restaurant);
  },
});

export const setSoldOut = mutation({
  args: { hostSlug: v.string(), itemId: v.id('menuItems'), soldOut: v.boolean() },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, ['owner', 'manager', 'kitchen'], a.hostSlug);
    const item = await ctx.db.get(a.itemId);
    if (!item || item.restaurantId !== restaurantId) throw notFound();
    if (item.soldOut !== a.soldOut) {
      await ctx.db.patch(item._id, { soldOut: a.soldOut, updatedAt: Date.now() });
      await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'menu.sold_out', target: item.name, detail: String(a.soldOut) });
    }
  },
});
