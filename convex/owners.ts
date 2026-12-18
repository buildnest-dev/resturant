import { v } from 'convex/values';
import { internal } from './_generated/api';
import { internalMutation } from './_generated/server';
import { writeAudit } from './lib/audit';
import { normalizeSlug } from './lib/pins';
import { hashCode, randomCode } from './lib/secrets';

const DAY = 86_400_000;

/**
 * Invite (or re-invite) a restaurant's owner. Only ZAQSA runs this: it is internal, so no browser can call it.
 *   npx convex run owners:invite '{"slug":"demo-kitchen","email":"owner@example.com","name":"Owner"}'
 * The setup code is returned to the caller once; the e-mail link carries it too.
 */
export const invite = internalMutation({
  args: { slug: v.string(), email: v.string(), name: v.string() },
  handler: async (ctx, a) => {
    const restaurant = await ctx.db
      .query('restaurants')
      .withIndex('by_slug', (q) => q.eq('slug', normalizeSlug(a.slug)))
      .unique();
    if (!restaurant) throw new Error('No restaurant with that slug.');
    const email = a.email.trim().toLowerCase();

    let owner = (
      await ctx.db
        .query('staff')
        .withIndex('by_email', (q) => q.eq('email', email))
        .collect()
    ).find((s) => s.restaurantId === restaurant._id && s.role === 'owner');
    if (!owner) {
      const id = await ctx.db.insert('staff', {
        restaurantId: restaurant._id,
        staffId: 'O01',
        name: a.name,
        role: 'owner',
        active: true,
        email,
        createdAt: Date.now(),
      });
      owner = (await ctx.db.get(id))!;
    }
    const code = randomCode(8);
    const fields = { setupCodeHash: await hashCode(owner._id, code), setupCodeExpires: Date.now() + DAY };
    const cred = await ctx.db
      .query('staffCredentials')
      .withIndex('by_staff', (q) => q.eq('staffDocId', owner!._id))
      .unique();
    if (cred) await ctx.db.patch(cred._id, fields);
    else await ctx.db.insert('staffCredentials', { staffDocId: owner._id, failedTries: 0, ...fields });

    const base = process.env.ZAQSA_BASE_DOMAIN ?? 'zaqsa.com';
    const link = `https://${restaurant.slug}.restaurant.${base}/setup-owner?email=${encodeURIComponent(email)}&code=${code}`;
    await ctx.scheduler.runAfter(0, internal.email.sendOwnerInvite, {
      to: email,
      name: a.name,
      restaurantName: restaurant.name,
      link,
    });
    await writeAudit(ctx, { restaurantId: restaurant._id, action: 'owner.invited', target: email });
    return { staffId: owner.staffId, setupCode: code, expiresInHours: 24 };
  },
});
