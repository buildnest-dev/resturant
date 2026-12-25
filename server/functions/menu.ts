import { v } from 'convex/values';
import type { Doc, Id } from '../types';
import { mutation, query, type QueryCtx } from '../runtime/server';
import { badInput, notFound } from './lib/errors';
import { writeAudit } from './lib/audit';
import { normalizeSlug } from './lib/pins';
import { finishedStock, needsFinished } from './lib/stock';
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
  const finished = await finishedStock(ctx, restaurant._id);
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
      soldOut: i.soldOut || needsFinished(i, finished),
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

// ---------- Menu management (owner and manager) ----------
const MANAGE = ['owner', 'manager'] as const;
const ALLERGENS = ['Nuts', 'Dairy', 'Gluten'];
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 1_000_000;

/** Every dish including hidden ones, with its category, for the menu editor. */
export const manage = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurantId } = await requireStaff(ctx, MANAGE, a.hostSlug);
    const categories = await ctx.db.query('menuCategories').withIndex('by_restaurant', (q) => q.eq('restaurantId', restaurantId)).collect();
    const items = await ctx.db.query('menuItems').withIndex('by_restaurant', (q) => q.eq('restaurantId', restaurantId)).collect();
    const names = new Map(categories.map((c) => [c._id, c.name]));
    return {
      categories: categories.map((c) => c.name),
      items: await Promise.all(
        items.map(async (i) => ({
          id: i._id,
          name: i.name,
          category: names.get(i.categoryId) ?? 'Other',
          description: i.description,
          pricePaise: i.pricePaise,
          veg: i.veg,
          allergens: i.allergens,
          prepMinutes: i.prepMinutes,
          bestseller: i.bestseller,
          active: i.active,
          soldOut: i.soldOut,
          image: i.imageId ? ((await ctx.storage.getUrl(i.imageId)) ?? undefined) : i.imageUrl,
        }))
      ),
    };
  },
});

export const upsertItem = mutation({
  args: {
    hostSlug: v.string(),
    itemId: v.optional(v.id('menuItems')),
    name: v.string(),
    description: v.string(),
    pricePaise: v.number(),
    category: v.string(),
    veg: v.boolean(),
    allergens: v.array(v.string()),
    prepMinutes: v.number(),
    bestseller: v.boolean(),
    active: v.boolean(),
  },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, MANAGE, a.hostSlug);
    const name = a.name.trim();
    if (name.length < 1 || name.length > 60) throw badInput('A dish name is 1 to 60 letters.');
    if (!Number.isInteger(a.pricePaise) || a.pricePaise < 100 || a.pricePaise > 10_000_000) throw badInput('Price must be between ₹1 and ₹1,00,000.');
    if (!Number.isInteger(a.prepMinutes) || a.prepMinutes < 1 || a.prepMinutes > 120) throw badInput('Prep time is 1 to 120 minutes.');
    if (!a.allergens.every((x) => ALLERGENS.includes(x))) throw badInput('Unknown allergen.');
    const catName = a.category.trim().slice(0, 30);
    if (!catName) throw badInput('Pick a category.');

    const cats = await ctx.db.query('menuCategories').withIndex('by_restaurant', (q) => q.eq('restaurantId', restaurantId)).collect();
    const cat = cats.find((c) => c.name.toLowerCase() === catName.toLowerCase());
    const categoryId = cat?._id ?? (await ctx.db.insert('menuCategories', { restaurantId, name: catName, sort: cats.length + 1, active: true }));

    const fields = {
      categoryId,
      name,
      description: a.description.trim().slice(0, 200),
      pricePaise: a.pricePaise,
      veg: a.veg,
      allergens: [...new Set(a.allergens)],
      prepMinutes: a.prepMinutes,
      bestseller: a.bestseller,
      active: a.active,
      updatedAt: Date.now(),
    };
    if (a.itemId) {
      const item = await ctx.db.get(a.itemId);
      if (!item || item.restaurantId !== restaurantId) throw notFound();
      await ctx.db.patch(item._id, fields); // past orders keep the name and price they were sold at
      await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'menu.edited', target: name });
      return item._id;
    }
    const existing = await ctx.db.query('menuItems').withIndex('by_restaurant', (q) => q.eq('restaurantId', restaurantId)).collect();
    const id = await ctx.db.insert('menuItems', { restaurantId, soldOut: false, sort: existing.length + 1, ...fields });
    await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'menu.added', target: name });
    return id;
  },
});

export const generateUploadUrl = mutation({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    await requireStaff(ctx, MANAGE, a.hostSlug);
    return await ctx.storage.generateUploadUrl();
  },
});

/** Attaches an uploaded photo. Anything that is not a small JPEG, PNG or WebP is deleted again and refused. */
export const setImage = mutation({
  args: { hostSlug: v.string(), itemId: v.id('menuItems'), storageId: v.id('_storage') },
  handler: async (ctx, a) => {
    const { restaurantId } = await requireStaff(ctx, MANAGE, a.hostSlug);
    const meta = await ctx.db.system.get(a.storageId);
    const item = await ctx.db.get(a.itemId);
    if (!meta || !item || item.restaurantId !== restaurantId) {
      if (meta) await ctx.storage.delete(a.storageId);
      throw notFound();
    }
    if (!meta.contentType || !IMAGE_TYPES.includes(meta.contentType) || meta.size > MAX_IMAGE_BYTES) {
      // Returned, not thrown: a thrown error would roll back the delete and leave the bad file in storage.
      await ctx.storage.delete(a.storageId);
      return { ok: false as const, message: 'Use a JPEG, PNG or WebP photo under 1 MB.' };
    }
    if (item.imageId) await ctx.storage.delete(item.imageId);
    await ctx.db.patch(item._id, { imageId: a.storageId, imageUrl: undefined, updatedAt: Date.now() });
    return { ok: true as const };
  },
});
