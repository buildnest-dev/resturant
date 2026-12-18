import { v } from 'convex/values';
import { mutation } from './_generated/server';
import { limiter } from './lib/limits';

const clean = (s: string | undefined, max: number) => (s ?? '').trim().replace(/\s+/g, ' ').slice(0, max);
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const PHONE_RE = /^[0-9+\-\s()]{7,20}$/;

/**
 * Public demo-request form. Business contact only. `website` is a honeypot: people never see it,
 * so a filled one is a bot and gets a normal-looking "ok" with nothing saved.
 */
export const submit = mutation({
  args: {
    name: v.string(),
    restaurantName: v.string(),
    city: v.string(),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    website: v.optional(v.string()),
  },
  handler: async (ctx, a): Promise<{ ok: boolean; message?: string }> => {
    if (a.website && a.website.trim() !== '') return { ok: true };
    const limited = await limiter.limit(ctx, 'leadsGlobal', { key: 'all' });
    if (!limited.ok) return { ok: false, message: 'Too many requests right now. Please try again in a little while.' };
    const name = clean(a.name, 60);
    const restaurantName = clean(a.restaurantName, 80);
    const city = clean(a.city, 40);
    const phone = clean(a.phone, 20);
    const email = clean(a.email, 254).toLowerCase();
    if (!name || !restaurantName || !city) return { ok: false, message: 'Please fill in your name, restaurant and city.' };
    if (!phone && !email) return { ok: false, message: 'Add a phone number or an e-mail so we can reach you.' };
    if (phone && !PHONE_RE.test(phone)) return { ok: false, message: 'That phone number does not look right.' };
    if (email && !EMAIL_RE.test(email)) return { ok: false, message: 'That e-mail does not look right.' };
    await ctx.db.insert('leads', {
      name, restaurantName, city, phone: phone || undefined, email: email || undefined, stage: 'new', notes: '', createdAt: Date.now(),
    });
    return { ok: true };
  },
});
