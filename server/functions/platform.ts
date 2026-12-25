import { v } from 'convex/values';
import { internal } from '../runtime/api';
import type { Id } from '../types';
import { mutation, query } from '../runtime/server';
import { DEMO_SLUGS, slugProblem } from '../../src/lib/hosts';
import { badInput, notFound } from './lib/errors';
import { normalizeSlug, pinDigitsFor, pinProblem } from './lib/pins';
import { NEW_RESTAURANT_SETTINGS, setupChecklist } from './lib/provision';
import { hashSecret } from './lib/secrets';
import { requireTeam } from './lib/team';
import { signOutEverywhere } from './lib/tenant';
import { DEMO_STAFF, loadDemoMenuAndTables } from './seed';

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const STAGES = ['new', 'contacted', 'demo', 'won', 'lost'];

/** Team functions only touch restaurants, leads and plan fields. They never read orders, bills or guests. */
export const listLeads = query({
  args: {},
  handler: async (ctx) => {
    await requireTeam(ctx);
    const rows = await ctx.db.query('leads').order('desc').take(200);
    return rows.map((l) => ({ id: l._id, name: l.name, restaurantName: l.restaurantName, city: l.city, phone: l.phone, email: l.email, stage: l.stage, notes: l.notes, createdAt: l.createdAt }));
  },
});

export const updateLead = mutation({
  args: { leadId: v.id('leads'), stage: v.string(), notes: v.string() },
  handler: async (ctx, a) => {
    await requireTeam(ctx);
    if (!STAGES.includes(a.stage)) throw badInput('Unknown stage.');
    const lead = await ctx.db.get(a.leadId);
    if (!lead) throw notFound();
    await ctx.db.patch(lead._id, { stage: a.stage, notes: a.notes.slice(0, 1000) });
  },
});

export const listRestaurants = query({
  args: {},
  handler: async (ctx) => {
    await requireTeam(ctx);
    const rows = await ctx.db.query('restaurants').collect();
    return await Promise.all(
      rows.map(async (r) => {
        const list = await setupChecklist(ctx, r._id);
        const log = await ctx.db.query('auditLog').withIndex('by_restaurant_created', (q) => q.eq('restaurantId', r._id)).order('desc').take(100);
        const domains = log.find((x) => x.action === 'domains.added')?.detail;
        return { domains, id: r._id, name: r.name, slug: r.slug, status: r.status, plan: r.plan, createdAt: r.createdAt, goLiveAt: r.goLiveAt, setupDone: list.filter((i) => i.done).length, setupTotal: list.length };
      })
    );
  },
});

/** New restaurant: status `provisioned`, owner invited by e-mail, its two addresses added to Vercel. */
export const createRestaurant = mutation({
  args: { name: v.string(), slug: v.string(), gstin: v.optional(v.string()), ownerEmail: v.string(), ownerName: v.string(), leadId: v.optional(v.id('leads')) },
  handler: async (ctx, a) => {
    const member = await requireTeam(ctx);
    const slug = normalizeSlug(a.slug);
    const problem = slugProblem(slug);
    if (problem) throw badInput(problem);
    const name = a.name.trim();
    const ownerName = a.ownerName.trim();
    const ownerEmail = a.ownerEmail.trim().toLowerCase();
    if (!name || name.length > 80) throw badInput('Give the restaurant a name (up to 80 letters).');
    if (!ownerName) throw badInput("Add the owner's name.");
    if (!EMAIL_RE.test(ownerEmail)) throw badInput("That owner e-mail does not look right.");
    const gstin = (a.gstin ?? '').trim().toUpperCase();
    if (gstin && !GSTIN_RE.test(gstin)) throw badInput('That GSTIN does not look right.');
    const taken = await ctx.db.query('restaurants').withIndex('by_slug', (q) => q.eq('slug', slug)).unique();
    if (taken) throw badInput('That address name is already used.');

    const restaurantId = await ctx.db.insert('restaurants', {
      slug, name, status: 'provisioned', plan: 'standard', graceDays: 7, address: '', timezone: 'Asia/Kolkata',
      gstin: gstin || undefined, settings: NEW_RESTAURANT_SETTINGS, createdAt: Date.now(),
    });
    await ctx.db.insert('auditLog', { restaurantId, action: 'restaurant.created', target: slug, detail: `team:${member.email}`, createdAt: Date.now() });
    if (a.leadId) {
      const lead = await ctx.db.get(a.leadId);
      if (lead) await ctx.db.patch(lead._id, { stage: 'won' });
    }
    await ctx.scheduler.runAfter(0, internal.owners.invite, { slug, email: ownerEmail, name: ownerName });
    await ctx.scheduler.runAfter(0, internal.vercel.addRestaurantDomains, { restaurantId, slug });
    return { restaurantId, slug };
  },
});

/** Adds the two addresses again, for when the first try failed or was skipped. */
export const retryDomains = mutation({
  args: { restaurantId: v.id('restaurants') },
  handler: async (ctx, a) => {
    await requireTeam(ctx);
    const r = await ctx.db.get(a.restaurantId);
    if (!r) throw notFound();
    await ctx.scheduler.runAfter(0, internal.vercel.addRestaurantDomains, { restaurantId: r._id, slug: r.slug });
  },
});

/** Demo restaurant only: fills menu and tables, sets the four staff PINs the team typed, and opens it. */
export const loadDemo = mutation({
  args: { restaurantId: v.id('restaurants'), pin: v.string(), waiterPin: v.string() },
  handler: async (ctx, a) => {
    const member = await requireTeam(ctx);
    const r = await ctx.db.get(a.restaurantId);
    if (!r) throw notFound();
    if (!DEMO_SLUGS.has(r.slug)) throw badInput('Demo data can only go into a demo restaurant.');
    if (r.status === 'suspended') throw badInput('Resume this restaurant first.');
    const waiterDigits = pinDigitsFor('waiter', r.settings.waiterPinDigits);
    const problem = pinProblem(a.pin, 6) ?? pinProblem(a.waiterPin, waiterDigits);
    if (problem) throw badInput(problem);

    await loadDemoMenuAndTables(ctx, r._id);
    const now = Date.now();
    for (const [staffId, name, role] of DEMO_STAFF) {
      const row = await ctx.db.query('staff').withIndex('by_restaurant_staffId', (q) => q.eq('restaurantId', r._id).eq('staffId', staffId)).unique();
      const staffDocId = row?._id ?? (await ctx.db.insert('staff', { restaurantId: r._id, staffId, name, role, active: true, createdAt: now }));
      const userId = row?.userId ?? (await ctx.db.insert('users', { name }));
      await ctx.db.patch(staffDocId, { userId, role, active: true });
      const cred = await ctx.db.query('staffCredentials').withIndex('by_staff', (q) => q.eq('staffDocId', staffDocId)).unique();
      const fields = { pinHash: await hashSecret(role === 'waiter' ? a.waiterPin : a.pin), failedTries: 0, lockedUntil: undefined, setupCodeHash: undefined, setupCodeExpires: undefined };
      if (cred) await ctx.db.patch(cred._id, fields);
      else await ctx.db.insert('staffCredentials', { staffDocId, ...fields });
    }
    await ctx.db.patch(r._id, { status: 'live', plan: 'demo', goLiveAt: r.goLiveAt ?? now, address: r.address || 'Sample address, not a real restaurant' });
    await ctx.db.insert('auditLog', { restaurantId: r._id, action: 'demo.loaded', target: r.slug, detail: `team:${member.email}`, createdAt: now });
  },
});

const loadRestaurant = async (ctx: { db: any }, id: Id<'restaurants'>) => {
  const r = await ctx.db.get(id);
  if (!r) throw notFound();
  return r as { _id: Id<'restaurants'>; status: 'provisioned' | 'live' | 'suspended'; goLiveAt?: number; slug: string };
};

export const goLive = mutation({
  args: { restaurantId: v.id('restaurants') },
  handler: async (ctx, a) => {
    const member = await requireTeam(ctx);
    const r = await loadRestaurant(ctx, a.restaurantId);
    if (r.status === 'suspended') throw badInput('Resume this restaurant first.');
    const list = await setupChecklist(ctx, r._id);
    const missing = list.filter((i) => !i.done).map((i) => i.label);
    if (missing.length) throw badInput(`Not ready yet: ${missing.join(', ')}.`);
    await ctx.db.patch(r._id, { status: 'live', goLiveAt: r.goLiveAt ?? Date.now() });
    await ctx.db.insert('auditLog', { restaurantId: r._id, action: 'restaurant.live', target: r.slug, detail: `team:${member.email}`, createdAt: Date.now() });
  },
});

export const suspend = mutation({
  args: { restaurantId: v.id('restaurants'), reason: v.string() },
  handler: async (ctx, a) => {
    const member = await requireTeam(ctx);
    const r = await loadRestaurant(ctx, a.restaurantId);
    await ctx.db.patch(r._id, { status: 'suspended' });
    const staff = await ctx.db.query('staff').withIndex('by_restaurant_staffId', (q) => q.eq('restaurantId', r._id)).collect();
    const screens = await ctx.db.query('devices').withIndex('by_restaurant', (q) => q.eq('restaurantId', r._id)).collect();
    for (const p of [...staff, ...screens]) await signOutEverywhere(ctx, p.userId);
    await ctx.db.insert('auditLog', { restaurantId: r._id, action: 'restaurant.suspended', target: r.slug, detail: `team:${member.email} ${a.reason.slice(0, 200)}`, createdAt: Date.now() });
  },
});

/** Back to live if it ever went live, otherwise back to provisioned. */
export const resume = mutation({
  args: { restaurantId: v.id('restaurants') },
  handler: async (ctx, a) => {
    const member = await requireTeam(ctx);
    const r = await loadRestaurant(ctx, a.restaurantId);
    if (r.status !== 'suspended') return;
    await ctx.db.patch(r._id, { status: r.goLiveAt ? 'live' : 'provisioned' });
    await ctx.db.insert('auditLog', { restaurantId: r._id, action: 'restaurant.resumed', target: r.slug, detail: `team:${member.email}`, createdAt: Date.now() });
  },
});
