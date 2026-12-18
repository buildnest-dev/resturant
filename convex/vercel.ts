import { v } from 'convex/values';
import { internal } from './_generated/api';
import { internalAction, internalMutation } from './_generated/server';

/**
 * Adds a restaurant's two addresses to the Vercel project (plan 7.7). Needs VERCEL_TOKEN and VERCEL_PROJECT_ID
 * (typed into the deployment by the owner). Without them it does nothing and says so, so a missing token
 * never blocks onboarding.
 */
export const addRestaurantDomains = internalAction({
  args: { restaurantId: v.id('restaurants'), slug: v.string() },
  handler: async (ctx, a) => {
    const token = process.env.VERCEL_TOKEN;
    const project = process.env.VERCEL_PROJECT_ID;
    const base = process.env.ZAQSA_BASE_DOMAIN ?? 'zaqsa.com';
    const hosts = [`${a.slug}.restaurant.${base}`, `${a.slug}.menu.${base}`];
    if (!token || !project) {
      await ctx.runMutation(internal.vercel.recordDomains, { restaurantId: a.restaurantId, detail: 'skipped: Vercel is not configured', hosts });
      return { skipped: true };
    }
    const team = process.env.VERCEL_TEAM_ID ? `?teamId=${encodeURIComponent(process.env.VERCEL_TEAM_ID)}` : '';
    const results: string[] = [];
    for (const name of hosts) {
      try {
        const res = await fetch(`https://api.vercel.com/v10/projects/${encodeURIComponent(project)}/domains${team}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        results.push(`${name}: ${res.ok || res.status === 409 ? 'ok' : `failed ${res.status}`}`);
      } catch {
        results.push(`${name}: failed (network)`);
      }
    }
    await ctx.runMutation(internal.vercel.recordDomains, { restaurantId: a.restaurantId, detail: results.join('; '), hosts });
    return { skipped: false, results };
  },
});

export const recordDomains = internalMutation({
  args: { restaurantId: v.id('restaurants'), detail: v.string(), hosts: v.array(v.string()) },
  handler: async (ctx, a) => {
    await ctx.db.insert('auditLog', { restaurantId: a.restaurantId, action: 'domains.added', target: a.hosts.join(', '), detail: a.detail, createdAt: Date.now() });
  },
});
