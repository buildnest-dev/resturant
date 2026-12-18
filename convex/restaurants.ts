import { v } from 'convex/values';
import { query } from './_generated/server';
import { normalizeSlug } from './lib/pins';

/** Public: name and open status only. */
export const publicInfo = query({
  args: { slug: v.string() },
  handler: async (ctx, a) => {
    const r = await ctx.db
      .query('restaurants')
      .withIndex('by_slug', (q) => q.eq('slug', normalizeSlug(a.slug)))
      .unique();
    if (!r) return null;
    return { name: r.name, open: r.status === 'live' };
  },
});
