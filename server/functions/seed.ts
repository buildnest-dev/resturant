import { internalMutation } from '../runtime/server';
import type { Id } from '../types';
import type { MutationCtx } from '../runtime/server';
import { hashCode, randomCode } from './lib/secrets';

/**
 * Demo restaurant `demo-kitchen`: the UI's six tables and eleven dishes, no orders, no guests.
 * Run on a DEV deployment only:  npx convex run seed:demoKitchen
 * Safe to run twice: it stops if the restaurant already exists.
 */

const MENU = [
  { name: 'Fresh Mint Mojito', cat: 'Drinks', rupees: 140, description: 'Lime, mint and soda over ice.', veg: true, allergens: [], bestseller: true, image: 'dish_mint_mojito_1796466937492.jpg', prep: 4 },
  { name: 'Cold Coffee with Ice Cream', cat: 'Drinks', rupees: 140, description: 'Chilled coffee topped with a scoop of ice cream.', veg: true, allergens: ['Dairy'], image: 'dish_cold_coffee_1796466940319.jpg', prep: 5 },
  { name: 'Masala Chai', cat: 'Drinks', rupees: 60, description: 'Milk tea simmered with whole spices.', veg: true, allergens: ['Dairy'], image: 'dish_masala_chai_1796467297806.jpg', prep: 6 },
  { name: 'Paneer Butter Masala', cat: 'Meals', rupees: 260, description: 'Soft paneer in a buttery tomato gravy.', veg: true, allergens: ['Dairy', 'Nuts'], bestseller: true, image: 'dish_paneer_butter_masala_1796466937927.jpg', prep: 14 },
  { name: 'Chicken Biryani', cat: 'Meals', rupees: 320, description: 'Long grain rice and chicken cooked on a low flame.', veg: false, allergens: ['Dairy'], bestseller: true, image: 'dish_chicken_biryani_1796466938055.jpg', prep: 18 },
  { name: 'Veg Sandwich', cat: 'Meals', rupees: 120, description: 'Grilled bread with fresh vegetables.', veg: true, allergens: ['Gluten', 'Dairy'], image: 'dish_veg_sandwich_1796467298346.jpg', prep: 8 },
  { name: 'Margherita Pizza', cat: 'Meals', rupees: 280, description: 'Tomato, mozzarella and basil.', veg: true, allergens: ['Gluten', 'Dairy'], image: 'dish_margherita_pizza_1796466938899.jpg', prep: 15 },
  { name: 'Butter Naan', cat: 'Meals', rupees: 50, description: 'Tandoor bread brushed with butter.', veg: true, allergens: ['Gluten', 'Dairy'], image: 'dish_butter_naan_1796467298304.jpg', prep: 6 },
  { name: 'Gulab Jamun', cat: 'Desserts', rupees: 110, description: 'Warm jamuns in cardamom syrup.', veg: true, allergens: ['Dairy', 'Gluten'], image: 'dish_gulab_jamun_1796467298155.jpg', soldOut: true, prep: 5 },
  { name: 'Chocolate Brownie', cat: 'Desserts', rupees: 150, description: 'Dense chocolate brownie.', veg: true, allergens: ['Gluten', 'Dairy', 'Nuts'], bestseller: true, image: 'dish_chocolate_brownie_1796466939012.jpg', prep: 7 },
  { name: 'Vanilla Ice Cream', cat: 'Desserts', rupees: 100, description: 'Two scoops of vanilla.', veg: true, allergens: ['Dairy'], image: 'dish_vanilla_ice_cream_1796467298950.jpg', prep: 3 },
] as const;

const TABLE_SEATS = [4, 2, 6, 4, 4, 8];

/** 24 url-safe characters from the platform's secure random source, not Math.random. */
function qrToken(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

/** The demo menu and tables. Does nothing for a restaurant that already has that part. */
export async function loadDemoMenuAndTables(ctx: MutationCtx, restaurantId: Id<'restaurants'>) {
  const now = Date.now();
  const hasMenu = await ctx.db.query('menuItems').withIndex('by_restaurant', (q) => q.eq('restaurantId', restaurantId)).first();
  if (!hasMenu) {
  const categoryIds = new Map<string, Id<'menuCategories'>>();
  for (const [i, name] of ['Drinks', 'Meals', 'Desserts'].entries()) {
    categoryIds.set(name, await ctx.db.insert('menuCategories', { restaurantId, name, sort: i, active: true }));
  }

  for (const [i, m] of MENU.entries()) {
    await ctx.db.insert('menuItems', {
      restaurantId,
      categoryId: categoryIds.get(m.cat)!,
      name: m.name,
      description: m.description,
      pricePaise: m.rupees * 100,
      veg: m.veg,
      allergens: [...m.allergens],
      imageUrl: `/src/assets/images/${m.image}`,
      soldOut: 'soldOut' in m ? Boolean(m.soldOut) : false,
      bestseller: 'bestseller' in m ? Boolean(m.bestseller) : false,
      prepMinutes: m.prep,
      active: true,
      sort: i,
      updatedAt: now,
    });
  }
  }

  const hasTables = await ctx.db.query('tables').withIndex('by_restaurant_number', (q) => q.eq('restaurantId', restaurantId)).first();
  if (hasTables) return;
  for (const [i, seats] of TABLE_SEATS.entries()) {
    await ctx.db.insert('tables', {
      restaurantId,
      number: i + 1,
      seats,
      qrToken: qrToken(),
      status: 'free',
      active: true,
    });
  }
}

export const DEMO_STAFF = [
  ['M01', 'Demo Manager', 'manager'],
  ['C01', 'Demo Cashier', 'cashier'],
  ['K01', 'Demo Chef', 'kitchen'],
  ['W01', 'Demo Waiter', 'waiter'],
] as const;

/** Gives staff rows without a login a user and a fresh 24-hour setup code. Returned once, only hashes are stored. */
async function issueSetupCodes(ctx: MutationCtx, restaurantId: Id<'restaurants'>) {
  const codes: Record<string, string> = {};
  const rows = await ctx.db
    .query('staff')
    .withIndex('by_restaurant_staffId', (q) => q.eq('restaurantId', restaurantId))
    .collect();
  for (const row of rows) {
    if (row.role === 'owner') continue;
    let cred = await ctx.db
      .query('staffCredentials')
      .withIndex('by_staff', (q) => q.eq('staffDocId', row._id))
      .unique();
    if (cred?.pinHash) continue; // already has a PIN
    if (!row.userId) await ctx.db.patch(row._id, { userId: await ctx.db.insert('users', { name: row.name }) });
    const code = randomCode(8);
    const fields = { setupCodeHash: await hashCode(row._id, code), setupCodeExpires: Date.now() + 86_400_000 };
    if (cred) await ctx.db.patch(cred._id, fields);
    else await ctx.db.insert('staffCredentials', { staffDocId: row._id, failedTries: 0, ...fields });
    codes[row.staffId] = code;
  }
  return codes;
}

export const demoKitchen = internalMutation({
  args: {},
  handler: async (ctx) => {
    const slug = 'demo-kitchen';
    const existing = await ctx.db
      .query('restaurants')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique();
    if (existing) return { created: false, restaurantId: existing._id };
    // (a second run changes nothing; use seed:demoSetupCodes to get fresh codes)

    const now = Date.now();
    const restaurantId = await ctx.db.insert('restaurants', {
      slug,
      name: 'Demo Kitchen',
      status: 'live',
      plan: 'demo',
      graceDays: 7,
      address: 'Sample address, not a real restaurant',
      timezone: 'Asia/Kolkata',
      settings: {
        gstPercent: 5,
        pricesIncludeGst: false,
        serviceChargePercent: 0,
        roundOff: true,
        waiterPinDigits: 4,
        discountLimitPercent: 10,
        requireSeatedBeforeGuestOrder: false,
        automations: {
          autoAcceptSec: 15,
          autoStartSec: 10,
          autoApproveBillSec: 20,
          autoCloseTableSec: 25,
          lateAfterPrepFactor: 1.5,
          alerts: true,
        },
      },
      createdAt: now,
    });

    await loadDemoMenuAndTables(ctx, restaurantId);

    // Staff rows; each gets a one-time setup code so a PIN can be chosen (plan section 5).
    for (const [staffId, name, role] of DEMO_STAFF) {
      await ctx.db.insert('staff', { restaurantId, staffId, name, role, active: true, createdAt: now });
    }

    const setupCodes = await issueSetupCodes(ctx, restaurantId);
    return { created: true, restaurantId, setupCodes };
  },
});

/** Fresh setup codes for demo staff who have no PIN yet:  npx convex run seed:demoSetupCodes */
export const demoSetupCodes = internalMutation({
  args: {},
  handler: async (ctx) => {
    const r = await ctx.db
      .query('restaurants')
      .withIndex('by_slug', (q) => q.eq('slug', 'demo-kitchen'))
      .unique();
    if (!r) throw new Error('Run seed:demoKitchen first.');
    return await issueSetupCodes(ctx, r._id);
  },
});

/** Dev helper: gives the demo kitchen a UPI ID so the guest bill can show a payment QR. */
export const demoSetUpi = internalMutation({
  args: {},
  handler: async (ctx) => {
    const r = await ctx.db.query('restaurants').withIndex('by_slug', (q) => q.eq('slug', 'demo-kitchen')).unique();
    if (!r) return null;
    await ctx.db.patch(r._id, { upiId: 'demokitchen@upi', upiPayeeName: 'Demo Kitchen', legalName: 'Demo Kitchen Pvt Ltd', gstin: '29ABCDE1234F1Z5' });
    return 'ok';
  },
});

/** Dev helper: forgets the demo manager's PIN and returns a fresh setup code:  npx convex run seed:demoResetManager */
export const demoResetManager = internalMutation({
  args: {},
  handler: async (ctx) => {
    const r = await ctx.db.query('restaurants').withIndex('by_slug', (q) => q.eq('slug', 'demo-kitchen')).unique();
    if (!r) throw new Error('Run seed:demoKitchen first.');
    const m = await ctx.db.query('staff').withIndex('by_restaurant_staffId', (q) => q.eq('restaurantId', r._id).eq('staffId', 'M01')).unique();
    if (!m) throw new Error('No M01 in the demo kitchen.');
    const cred = await ctx.db.query('staffCredentials').withIndex('by_staff', (q) => q.eq('staffDocId', m._id)).unique();
    if (cred) await ctx.db.patch(cred._id, { pinHash: undefined, failedTries: 0, lockedUntil: undefined });
    return await issueSetupCodes(ctx, r._id);
  },
});
