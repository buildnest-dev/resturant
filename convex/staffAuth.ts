import { v } from 'convex/values';
import { internalMutation, mutation } from './_generated/server';
import { limiter } from './lib/limits';
import { normalizeSlug, normalizeStaffId, pinDigitsFor, pinProblem } from './lib/pins';
import { hashCode, hashSecret, verifySecret } from './lib/secrets';

const MAX_TRIES = 5;
const LOCK_MS = 15 * 60_000;

/**
 * Called by the `staff-pin` sign-in. Returns {ok:false} for every failure (never throws), so the
 * failed-try counter and rate limits are saved. Wrong address, wrong Staff ID and wrong PIN look the same.
 */
export const verifyPin = internalMutation({
  args: { slug: v.string(), staffId: v.string(), pin: v.string() },
  handler: async (ctx, a) => {
    const slug = normalizeSlug(a.slug);
    const staffId = normalizeStaffId(a.staffId);
    const byRestaurant = await limiter.limit(ctx, 'signInPerRestaurant', { key: slug });
    const byStaff = await limiter.limit(ctx, 'signInPerStaff', { key: `${slug}:${staffId}` });

    const restaurant = await ctx.db
      .query('restaurants')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique();
    const staff = restaurant
      ? await ctx.db
          .query('staff')
          .withIndex('by_restaurant_staffId', (q) => q.eq('restaurantId', restaurant._id).eq('staffId', staffId))
          .unique()
      : null;
    const cred = staff
      ? await ctx.db
          .query('staffCredentials')
          .withIndex('by_staff', (q) => q.eq('staffDocId', staff._id))
          .unique()
      : null;

    // Always hash-compare, even for an unknown Staff ID.
    const pinOk = await verifySecret(a.pin, cred?.pinHash);
    const fail = { ok: false as const };
    if (!byRestaurant.ok || !byStaff.ok) return fail;
    if (!restaurant || restaurant.status === 'suspended') return fail;
    if (!staff || !staff.active || staff.role === 'owner' || !staff.userId || !cred) return fail;
    const now = Date.now();
    if (cred.lockedUntil && cred.lockedUntil > now) return fail;

    if (!pinOk) {
      const tries = cred.failedTries + 1;
      await ctx.db.patch(
        cred._id,
        tries >= MAX_TRIES ? { failedTries: 0, lockedUntil: now + LOCK_MS } : { failedTries: tries }
      );
      return fail;
    }
    if (cred.failedTries !== 0 || cred.lockedUntil) {
      await ctx.db.patch(cred._id, { failedTries: 0, lockedUntil: undefined });
    }
    return { ok: true as const, userId: staff.userId };
  },
});

/** Staff chooses their own PIN with the one-time setup code the manager or owner gave them. */
export const completeSetup = mutation({
  args: { slug: v.string(), staffId: v.string(), setupCode: v.string(), pin: v.string() },
  handler: async (ctx, a) => {
    const slug = normalizeSlug(a.slug);
    const staffId = normalizeStaffId(a.staffId);
    const limited = await limiter.limit(ctx, 'setupPerStaff', { key: `${slug}:${staffId}` });
    const generic = { ok: false as const, message: 'Those details did not work. Ask your manager for a new setup code.' };
    if (!limited.ok) return generic;

    const restaurant = await ctx.db
      .query('restaurants')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique();
    if (!restaurant || restaurant.status === 'suspended') return generic;
    const staff = await ctx.db
      .query('staff')
      .withIndex('by_restaurant_staffId', (q) => q.eq('restaurantId', restaurant._id).eq('staffId', staffId))
      .unique();
    if (!staff || !staff.active || staff.role === 'owner') return generic;
    const cred = await ctx.db
      .query('staffCredentials')
      .withIndex('by_staff', (q) => q.eq('staffDocId', staff._id))
      .unique();
    if (!cred?.setupCodeHash || !cred.setupCodeExpires || cred.setupCodeExpires < Date.now()) return generic;
    if ((await hashCode(staff._id, a.setupCode)) !== cred.setupCodeHash) return generic;

    const problem = pinProblem(a.pin, pinDigitsFor(staff.role, restaurant.settings.waiterPinDigits));
    if (problem) return { ok: false as const, message: problem }; // code is right, so the reason is safe to show

    await ctx.db.patch(cred._id, {
      pinHash: await hashSecret(a.pin),
      setupCodeHash: undefined,
      setupCodeExpires: undefined,
      failedTries: 0,
      lockedUntil: undefined,
    });
    await ctx.db.insert('auditLog', {
      restaurantId: restaurant._id,
      actorStaffId: staff._id,
      action: 'staff.pin_set',
      target: staff.staffId,
      detail: '',
      createdAt: Date.now(),
    });
    return { ok: true as const };
  },
});

/** Owner invite: checks e-mail + code without using it up. Returns the owner's staff id or null. */
export const checkOwnerInvite = internalMutation({
  args: { slug: v.string(), email: v.string(), code: v.string() },
  handler: async (ctx, a) => {
    const slug = normalizeSlug(a.slug);
    const email = a.email.trim().toLowerCase();
    const limited = await limiter.limit(ctx, 'ownerSetupPerRestaurant', { key: slug });
    if (!limited.ok) return null;
    const restaurant = await ctx.db
      .query('restaurants')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique();
    if (!restaurant || restaurant.status === 'suspended') return null;
    const owner = (
      await ctx.db
        .query('staff')
        .withIndex('by_email', (q) => q.eq('email', email))
        .collect()
    ).find((s) => s.restaurantId === restaurant._id && s.role === 'owner' && s.active);
    if (!owner) return null;
    const cred = await ctx.db
      .query('staffCredentials')
      .withIndex('by_staff', (q) => q.eq('staffDocId', owner._id))
      .unique();
    if (!cred?.setupCodeHash || !cred.setupCodeExpires || cred.setupCodeExpires < Date.now()) return null;
    if ((await hashCode(owner._id, a.code)) !== cred.setupCodeHash) return null;
    return { staffDocId: owner._id, name: owner.name };
  },
});

export const finishOwnerSetup = internalMutation({
  args: { staffDocId: v.id('staff'), userId: v.id('users') },
  handler: async (ctx, a) => {
    const staff = await ctx.db.get(a.staffDocId);
    if (!staff) return;
    await ctx.db.patch(staff._id, { userId: a.userId });
    const cred = await ctx.db
      .query('staffCredentials')
      .withIndex('by_staff', (q) => q.eq('staffDocId', staff._id))
      .unique();
    if (cred) await ctx.db.patch(cred._id, { setupCodeHash: undefined, setupCodeExpires: undefined });
    await ctx.db.insert('auditLog', {
      restaurantId: staff.restaurantId,
      actorStaffId: staff._id,
      action: 'owner.password_set',
      target: staff.staffId,
      detail: '',
      createdAt: Date.now(),
    });
  },
});
