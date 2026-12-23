/** Kitchen screens that are paired instead of signed in: they see the kitchen queue and nothing else. */
import { v } from 'convex/values';
import { internalMutation, mutation, query } from '../runtime/server';
import { writeAudit } from './lib/audit';
import { badInput, notFound } from './lib/errors';
import { limiter } from './lib/limits';
import { normalizeSlug } from './lib/pins';
import { hashCode, randomCode } from './lib/secrets';
import { requireStaff } from './lib/tenant';

const PAIRING_MS = 10 * 60_000;
const MANAGE = ['owner', 'manager'] as const;

export const createPairingCode = mutation({
  args: { hostSlug: v.string(), label: v.string() },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, MANAGE, a.hostSlug);
    const label = a.label.trim();
    if (label.length < 1 || label.length > 40) throw badInput('Give the screen a name of up to 40 characters.');
    const code = randomCode(8);
    await ctx.db.insert('devices', {
      restaurantId,
      kind: 'kitchen_display',
      label,
      pairedBy: staff._id,
      pairingCodeHash: await hashCode(restaurantId, code),
      pairingExpires: Date.now() + PAIRING_MS,
      active: true,
    });
    await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'device.code_created', target: label });
    // Shown once. Only its hash is kept.
    return { label, code, expiresInMinutes: PAIRING_MS / 60_000 };
  },
});

export const list = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurantId } = await requireStaff(ctx, MANAGE, a.hostSlug);
    const rows = await ctx.db.query('devices').withIndex('by_restaurant', (q) => q.eq('restaurantId', restaurantId)).collect();
    return rows
      .filter((d) => d.active && (d.userId || (d.pairingExpires ?? 0) > Date.now()))
      .map((d) => ({ id: d._id, label: d.label, paired: Boolean(d.userId) }));
  },
});

export const revoke = mutation({
  args: { hostSlug: v.string(), id: v.id('devices') },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, MANAGE, a.hostSlug);
    const device = await ctx.db.get(a.id);
    if (!device || device.restaurantId !== restaurantId) throw notFound();
    await ctx.db.patch(device._id, { active: false }); // refused from this moment
    await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'device.removed', target: device.label });
  },
});

/** Uses up a pairing code. Returns null for every failure, so the rate limit is saved. */
export const claim = internalMutation({
  args: { slug: v.string(), code: v.string() },
  handler: async (ctx, a) => {
    const slug = normalizeSlug(a.slug);
    const limited = await limiter.limit(ctx, 'pairPerRestaurant', { key: slug });
    const restaurant = await ctx.db.query('restaurants').withIndex('by_slug', (q) => q.eq('slug', slug)).unique();
    if (!limited.ok || !restaurant || restaurant.status === 'suspended') return null;
    const hash = await hashCode(restaurant._id, a.code);
    const rows = await ctx.db.query('devices').withIndex('by_restaurant', (q) => q.eq('restaurantId', restaurant._id)).collect();
    const device = rows.find((d) => d.active && !d.userId && d.pairingCodeHash === hash && (d.pairingExpires ?? 0) > Date.now());
    if (!device) return null;
    const userId = await ctx.db.insert('users', { name: device.label });
    await ctx.db.patch(device._id, { userId, pairingCodeHash: undefined, pairingExpires: undefined });
    return userId;
  },
});
