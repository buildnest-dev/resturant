import { v } from 'convex/values';
import { getAuthUserId } from '../runtime/auth';
import type { Id } from '../types';
import { mutation, query } from '../runtime/server';
import { writeAudit } from './lib/audit';
import { badInput, forbidden, notFound } from './lib/errors';
import { ROLE_LETTER } from './lib/pins';
import { hashCode, randomCode } from './lib/secrets';
import { findDevice, requireStaff } from './lib/tenant';

const DAY = 86_400_000;
const roleV = v.union(v.literal('manager'), v.literal('cashier'), v.literal('kitchen'), v.literal('waiter'));

/** Who am I? Lets the app learn the restaurant slug after sign-in. Needs no address check by design. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const paired = await findDevice(ctx);
    if (paired) {
      return {
        staffId: '',
        name: paired.device.label,
        role: 'kitchen' as const,
        device: true,
        restaurantSlug: paired.restaurant.slug,
        restaurantName: paired.restaurant.name,
      };
    }
    const staff = await ctx.db
      .query('staff')
      .withIndex('by_userId', (q) => q.eq('userId', userId))
      .first();
    if (!staff || !staff.active) return null;
    const restaurant = await ctx.db.get(staff.restaurantId);
    if (!restaurant || restaurant.status === 'suspended') return null;
    return {
      staffId: staff.staffId,
      name: staff.name,
      role: staff.role,
      device: false,
      restaurantSlug: restaurant.slug,
      restaurantName: restaurant.name,
    };
  },
});

export const list = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurantId } = await requireStaff(ctx, ['owner', 'manager'], a.hostSlug);
    const rows = await ctx.db
      .query('staff')
      .withIndex('by_restaurant_staffId', (q) => q.eq('restaurantId', restaurantId))
      .collect();
    return await Promise.all(
      rows.map(async (s) => {
        const cred = await ctx.db
          .query('staffCredentials')
          .withIndex('by_staff', (q) => q.eq('staffDocId', s._id))
          .unique();
        return {
          id: s._id,
          staffId: s.staffId,
          name: s.name,
          role: s.role,
          active: s.active,
          hasPin: Boolean(cred?.pinHash),
          setupPending: Boolean(cred?.setupCodeHash && (cred.setupCodeExpires ?? 0) > Date.now()),
          locked: Boolean(cred?.lockedUntil && cred.lockedUntil > Date.now()),
        };
      })
    );
  },
});

/** Owner adds anyone except another owner; a manager adds cashier, kitchen and waiter staff only. */
export const add = mutation({
  args: { hostSlug: v.string(), name: v.string(), role: roleV },
  handler: async (ctx, a) => {
    const { staff: actor, restaurantId } = await requireStaff(ctx, ['owner', 'manager'], a.hostSlug);
    if (actor.role === 'manager' && a.role === 'manager') throw forbidden();
    const name = a.name.trim();
    if (name.length < 1 || name.length > 60) throw badInput('Enter a name of up to 60 characters.');

    const letter = ROLE_LETTER[a.role];
    const taken = new Set(
      (
        await ctx.db
          .query('staff')
          .withIndex('by_restaurant_staffId', (q) => q.eq('restaurantId', restaurantId))
          .collect()
      ).map((s) => s.staffId)
    );
    let staffId: string | null = null;
    for (let n = 1; n <= 99; n++) {
      const candidate = `${letter}${String(n).padStart(2, '0')}`;
      if (!taken.has(candidate)) {
        staffId = candidate;
        break;
      }
    }
    if (!staffId) throw badInput('This restaurant has used all 99 IDs for that role.');

    const userId = await ctx.db.insert('users', { name });
    const staffDocId = await ctx.db.insert('staff', {
      restaurantId,
      userId,
      staffId,
      name,
      role: a.role,
      active: true,
      createdBy: actor._id,
      createdAt: Date.now(),
    });
    const code = randomCode(8);
    await ctx.db.insert('staffCredentials', {
      staffDocId,
      failedTries: 0,
      setupCodeHash: await hashCode(staffDocId, code),
      setupCodeExpires: Date.now() + DAY,
    });
    await writeAudit(ctx, { restaurantId, actorStaffId: actor._id, action: 'staff.added', target: staffId, detail: a.role });
    // Shown once. Only its hash is kept.
    return { id: staffDocId, staffId, setupCode: code, expiresInHours: 24 };
  },
});

async function loadTarget(ctx: Parameters<typeof requireStaff>[0], hostSlug: string, id: Id<'staff'>) {
  const actorCtx = await requireStaff(ctx, ['owner', 'manager'], hostSlug);
  const target = await ctx.db.get(id);
  if (!target || target.restaurantId !== actorCtx.restaurantId) throw notFound(); // other restaurant = missing
  if (actorCtx.staff.role === 'manager' && (target.role === 'manager' || target.role === 'owner')) throw forbidden();
  if (target.role === 'owner' && actorCtx.staff.role !== 'owner') throw forbidden();
  return { ...actorCtx, target };
}

export const resetPin = mutation({
  args: { hostSlug: v.string(), id: v.id('staff') },
  handler: async (ctx, a) => {
    const { staff: actor, restaurantId, target } = await loadTarget(ctx, a.hostSlug, a.id);
    if (target.role === 'owner') throw badInput('Owners use a password. Ask ZAQSA for a new invite.');
    const cred = await ctx.db
      .query('staffCredentials')
      .withIndex('by_staff', (q) => q.eq('staffDocId', target._id))
      .unique();
    const code = randomCode(8);
    const fields = {
      pinHash: undefined,
      failedTries: 0,
      lockedUntil: undefined,
      setupCodeHash: await hashCode(target._id, code),
      setupCodeExpires: Date.now() + DAY,
    };
    if (cred) await ctx.db.patch(cred._id, fields);
    else await ctx.db.insert('staffCredentials', { staffDocId: target._id, ...fields });
    await signOutEverywhere(ctx, target.userId);
    await writeAudit(ctx, { restaurantId, actorStaffId: actor._id, action: 'staff.pin_reset', target: target.staffId });
    return { staffId: target.staffId, setupCode: code, expiresInHours: 24 };
  },
});

export const unlock = mutation({
  args: { hostSlug: v.string(), id: v.id('staff') },
  handler: async (ctx, a) => {
    const { staff: actor, restaurantId, target } = await loadTarget(ctx, a.hostSlug, a.id);
    const cred = await ctx.db
      .query('staffCredentials')
      .withIndex('by_staff', (q) => q.eq('staffDocId', target._id))
      .unique();
    if (cred) await ctx.db.patch(cred._id, { failedTries: 0, lockedUntil: undefined });
    await writeAudit(ctx, { restaurantId, actorStaffId: actor._id, action: 'staff.unlocked', target: target.staffId });
  },
});

export const deactivate = mutation({
  args: { hostSlug: v.string(), id: v.id('staff') },
  handler: async (ctx, a) => {
    const { staff: actor, restaurantId, target } = await loadTarget(ctx, a.hostSlug, a.id);
    if (target._id === actor._id) throw badInput('You cannot deactivate yourself.');
    await ctx.db.patch(target._id, { active: false }); // requireStaff refuses them from this moment
    await signOutEverywhere(ctx, target.userId);
    await writeAudit(ctx, { restaurantId, actorStaffId: actor._id, action: 'staff.deactivated', target: target.staffId });
  },
});

async function signOutEverywhere(ctx: Parameters<typeof requireStaff>[0] & { db: any }, userId?: Id<'users'>) {
  if (!userId) return;
  const sessions = await ctx.db
    .query('authSessions')
    .withIndex('userId', (q: any) => q.eq('userId', userId))
    .collect();
  for (const s of sessions) await ctx.db.delete(s._id);
}
