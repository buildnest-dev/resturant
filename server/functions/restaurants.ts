import { v } from 'convex/values';
import { mutation, query } from '../runtime/server';
import { writeAudit } from './lib/audit';
import { badInput } from './lib/errors';
import { normalizeSlug } from './lib/pins';
import { setupChecklist } from './lib/provision';
import { requireStaff } from './lib/tenant';

/** Public: name and open/suspended status only. */
export const publicInfo = query({
  args: { slug: v.string() },
  handler: async (ctx, a) => {
    const r = await ctx.db
      .query('restaurants')
      .withIndex('by_slug', (q) => q.eq('slug', normalizeSlug(a.slug)))
      .unique();
    if (!r) return null;
    return { name: r.name, open: r.status === 'live', suspended: r.status === 'suspended' };
  },
});

/** Owner and manager: the profile and settings screen reads these. */
export const manage = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurant } = await requireStaff(ctx, ['owner', 'manager'], a.hostSlug);
    return {
      name: restaurant.name,
      slug: restaurant.slug,
      legalName: restaurant.legalName,
      gstin: restaurant.gstin,
      address: restaurant.address,
      phone: restaurant.phone,
      upiId: restaurant.upiId,
      upiPayeeName: restaurant.upiPayeeName,
      settings: restaurant.settings,
    };
  },
});

const secOrOff = v.union(v.number(), v.null());
const intIn = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;
const secOk = (n: number | null) => n === null || intIn(n, 1, 3600);

export const updateSettings = mutation({
  args: {
    hostSlug: v.string(),
    gstPercent: v.number(),
    pricesIncludeGst: v.boolean(),
    serviceChargePercent: v.number(),
    roundOff: v.boolean(),
    discountLimitPercent: v.number(),
    requireSeatedBeforeGuestOrder: v.boolean(),
    autoAcceptSec: secOrOff,
    autoStartSec: secOrOff,
    autoApproveBillSec: secOrOff,
    autoCloseTableSec: secOrOff,
    lateAfterPrepFactor: v.number(),
    alerts: v.boolean(),
  },
  handler: async (ctx, a) => {
    const { staff, restaurant, restaurantId } = await requireStaff(ctx, ['owner', 'manager'], a.hostSlug);
    if (!intIn(a.gstPercent, 0, 28)) throw badInput('GST must be a whole number from 0 to 28.');
    if (!intIn(a.serviceChargePercent, 0, 20)) throw badInput('Service charge must be a whole number from 0 to 20.');
    if (!intIn(a.discountLimitPercent, 0, 100)) throw badInput('The discount limit must be 0 to 100.');
    for (const s of [a.autoAcceptSec, a.autoStartSec, a.autoApproveBillSec, a.autoCloseTableSec]) {
      if (!secOk(s)) throw badInput('Automatic timers must be 1 to 3600 seconds, or off.');
    }
    if (!(a.lateAfterPrepFactor >= 1 && a.lateAfterPrepFactor <= 5)) throw badInput('The late factor must be between 1 and 5.');
    await ctx.db.patch(restaurantId, {
      settings: {
        ...restaurant.settings,
        gstConfirmed: true,
        gstPercent: a.gstPercent,
        pricesIncludeGst: a.pricesIncludeGst,
        serviceChargePercent: a.serviceChargePercent,
        roundOff: a.roundOff,
        discountLimitPercent: a.discountLimitPercent,
        requireSeatedBeforeGuestOrder: a.requireSeatedBeforeGuestOrder,
        automations: {
          autoAcceptSec: a.autoAcceptSec,
          autoStartSec: a.autoStartSec,
          autoApproveBillSec: a.autoApproveBillSec,
          autoCloseTableSec: a.autoCloseTableSec,
          lateAfterPrepFactor: a.lateAfterPrepFactor,
          alerts: a.alerts,
        },
      },
    });
    await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'settings.updated', target: restaurant.slug });
  },
});

const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const UPI_RE = /^[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z]{2,32}$/;
const text = (s: string | undefined, max: number) => (s ?? '').trim().slice(0, max);

/** Legal details that print on the bill, and the UPI ID the guest's payment QR points to. Empty text clears a field. */
export const updateProfile = mutation({
  args: {
    hostSlug: v.string(),
    legalName: v.string(),
    gstin: v.string(),
    address: v.string(),
    phone: v.string(),
    upiId: v.string(),
    upiPayeeName: v.string(),
  },
  handler: async (ctx, a) => {
    const { staff, restaurant, restaurantId } = await requireStaff(ctx, ['owner', 'manager'], a.hostSlug);
    const gstin = text(a.gstin, 15).toUpperCase();
    const upi = text(a.upiId, 100);
    if (gstin && !GSTIN_RE.test(gstin)) throw badInput('That GSTIN does not look right. It has 15 letters and digits.');
    if (upi && !UPI_RE.test(upi)) throw badInput('A UPI ID looks like name@bank.');
    const address = text(a.address, 200);
    if (!address) throw badInput('Address is needed on the bill.');
    await ctx.db.patch(restaurantId, {
      legalName: text(a.legalName, 100) || undefined,
      gstin: gstin || undefined,
      address,
      phone: text(a.phone, 20) || undefined,
      upiId: upi || undefined,
      upiPayeeName: text(a.upiPayeeName, 50) || undefined,
    });
    await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'profile.updated', target: restaurant.slug });
  },
});

/** Owner and manager: what is still missing before this restaurant can open to guests. */
export const checklist = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurant, restaurantId } = await requireStaff(ctx, ['owner', 'manager'], a.hostSlug);
    return { status: restaurant.status, items: await setupChecklist(ctx, restaurantId) };
  },
});

/** Owner presses "Open for guests" once every item is done. */
export const goLive = mutation({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { staff, restaurant, restaurantId } = await requireStaff(ctx, ['owner'], a.hostSlug);
    if (restaurant.status === 'live') return;
    const missing = (await setupChecklist(ctx, restaurantId)).filter((i) => !i.done).map((i) => i.label);
    if (missing.length) throw badInput(`Not ready yet: ${missing.join(', ')}.`);
    await ctx.db.patch(restaurantId, { status: 'live', goLiveAt: restaurant.goLiveAt ?? Date.now() });
    await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'restaurant.live', target: restaurant.slug });
  },
});
