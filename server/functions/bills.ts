import { v } from 'convex/values';
import { istDayStartOf } from './lib/reports';
import type { Doc } from '../types';
import { internal } from '../runtime/api';
import { mutation, query } from '../runtime/server';
import { writeAudit } from './lib/audit';
import { computeBill } from './lib/billing';
import { ensureBill, findBill, paymentsOf, presentBill, previewBill, settingsOf } from './lib/bills';
import { badInput, notFound } from './lib/errors';
import { checkOverridePin } from './lib/override';
import { requireGuest, requireStaff } from './lib/tenant';

const CASH_ROLES = ['owner', 'manager', 'cashier'] as const;
const FLOOR_ROLES = ['owner', 'manager', 'cashier', 'waiter'] as const;
const locked = (b: Doc<'bills'>) => b.status === 'paid' || b.status === 'void';

async function openVisitAt(ctx: Parameters<typeof requireStaff>[0] & { db: any }, restaurantId: Doc<'restaurants'>['_id'], tableNumber: number) {
  const table = await ctx.db
    .query('tables')
    .withIndex('by_restaurant_number', (q: any) => q.eq('restaurantId', restaurantId).eq('number', tableNumber))
    .unique();
  if (!table || !table.currentVisitId) throw notFound();
  const visit = await ctx.db.get(table.currentVisitId);
  if (!visit || visit.closedAt !== undefined) throw notFound();
  return { table: table as Doc<'tables'>, visit: visit as Doc<'visits'> };
}

/** Every open table's bill, for the cashier. Computed live until someone requests or approves it. */
export const active = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurant, restaurantId } = await requireStaff(ctx, FLOOR_ROLES, a.hostSlug);
    const visits = await ctx.db
      .query('visits')
      .withIndex('by_restaurant_closed', (q) => q.eq('restaurantId', restaurantId).eq('closedAt', undefined))
      .collect();
    type View = Awaited<ReturnType<typeof presentBill>> | Awaited<ReturnType<typeof previewBill>>;
    const out: (View & { tableNumber: number })[] = [];
    for (const visit of visits) {
      const table = await ctx.db.get(visit.tableId);
      if (!table) continue;
      const bill = await findBill(ctx, restaurantId, visit._id);
      const view = bill ? await presentBill(ctx, bill) : await previewBill(ctx, restaurant, visit);
      out.push({ tableNumber: table.number, ...view });
    }
    return out;
  },
});

/** A guest asks for the bill. They never mark anything paid. */
export const request = mutation({
  args: { hostSlug: v.string(), visitToken: v.string() },
  handler: async (ctx, a) => {
    const { restaurant, visit, tableId } = await requireGuest(ctx, a.visitToken, a.hostSlug);
    const bill = await ensureBill(ctx, restaurant, visit);
    if (bill.subtotalPaise === 0) throw badInput('Order something first.');
    if (bill.status === 'open') {
      await ctx.db.patch(bill._id, { status: 'requested' });
      const wait = restaurant.settings.automations.autoApproveBillSec;
      if (wait !== null) await ctx.scheduler.runAfter(wait * 1000, internal.automations.autoApproveBill, { billId: bill._id });
      const table = await ctx.db.get(tableId);
      if (table && table.status !== 'paying') await ctx.db.patch(tableId, { status: 'bill_requested' });
    }
  },
});

async function applySplit(ctx: any, restaurant: Doc<'restaurants'>, visit: Doc<'visits'>, count: number) {
  if (!Number.isInteger(count) || count < 1 || count > 12) throw badInput('Split between 1 and 12 people.');
  const bill = await findBill(ctx, restaurant._id, visit._id);
  if (bill) {
    if (locked(bill)) throw badInput('This bill is already paid.');
    if ((await paymentsOf(ctx, restaurant._id, bill._id)).length > 0) throw badInput('Payment has started, so the split cannot change.');
    await ctx.db.patch(bill._id, { splitCount: count });
  }
  await ctx.db.patch(visit._id, { splitCount: count });
}

export const setSplitGuest = mutation({
  args: { hostSlug: v.string(), visitToken: v.string(), count: v.number() },
  handler: async (ctx, a) => {
    const { restaurant, visit } = await requireGuest(ctx, a.visitToken, a.hostSlug);
    await applySplit(ctx, restaurant, visit, a.count);
  },
});

export const setSplit = mutation({
  args: { hostSlug: v.string(), tableNumber: v.number(), count: v.number() },
  handler: async (ctx, a) => {
    const { restaurant, restaurantId } = await requireStaff(ctx, CASH_ROLES, a.hostSlug);
    const { visit } = await openVisitAt(ctx, restaurantId, a.tableNumber);
    await applySplit(ctx, restaurant, visit, a.count);
  },
});

/** Cashier approves the bill: the numbers freeze and the guest can pay. */
export const approve = mutation({
  args: { hostSlug: v.string(), tableNumber: v.number() },
  handler: async (ctx, a) => {
    const { staff, restaurant, restaurantId } = await requireStaff(ctx, CASH_ROLES, a.hostSlug);
    const { table, visit } = await openVisitAt(ctx, restaurantId, a.tableNumber);
    const bill = await ensureBill(ctx, restaurant, visit);
    if (bill.subtotalPaise === 0) throw badInput('There is nothing to bill yet.');
    if (bill.totalPaise === 0) throw badInput('The total is zero. Reduce the discount.');
    if (bill.status === 'open' || bill.status === 'requested') {
      await ctx.db.patch(bill._id, { status: 'approved', approvedBy: staff._id });
      await ctx.db.patch(table._id, { status: 'paying' });
      await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'bill.approved', target: `T${table.number}` });
    }
  },
});

/**
 * Discount in paise. Up to the restaurant's limit a cashier may give it alone; above it a manager or owner
 * must type their PIN. Returns a result instead of throwing so wrong PIN tries are counted.
 */
export const applyDiscount = mutation({
  args: { hostSlug: v.string(), tableNumber: v.number(), discountPaise: v.number(), overridePin: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const { staff, restaurant, restaurantId } = await requireStaff(ctx, CASH_ROLES, a.hostSlug);
    const { visit, table } = await openVisitAt(ctx, restaurantId, a.tableNumber);
    if (!Number.isInteger(a.discountPaise) || a.discountPaise < 0) throw badInput('Discount must be zero or more.');
    const bill = await ensureBill(ctx, restaurant, visit);
    if (locked(bill) || bill.status === 'approved') throw badInput('The bill is approved. Discounts must be set before approval.');
    if (a.discountPaise > bill.subtotalPaise) throw badInput('The discount is more than the bill.');

    const percent = bill.subtotalPaise === 0 ? 0 : (a.discountPaise * 100) / bill.subtotalPaise;
    let overrideBy: Doc<'staff'>['_id'] | undefined;
    if (percent > restaurant.settings.discountLimitPercent && staff.role === 'cashier') {
      const check = await checkOverridePin(ctx, staff, a.overridePin);
      if (!check.ok) return { ok: false as const, reason: check.reason };
      overrideBy = check.approver;
    }
    const t = computeBill(bill.lines.map((l) => ({ qty: l.qty, unitPaise: l.unitPaise })), settingsOf(restaurant), a.discountPaise);
    await ctx.db.patch(bill._id, { ...t, discountBy: overrideBy ?? staff._id });
    await writeAudit(ctx, {
      restaurantId,
      actorStaffId: staff._id,
      action: 'bill.discount',
      target: `T${table.number}`,
      detail: `${a.discountPaise} paise`,
      overrideBy,
    });
    return { ok: true as const };
  },
});

/** Bills paid today, newest first, so a receipt can still be printed after the table is closed. */
export const paidToday = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { restaurantId } = await requireStaff(ctx, CASH_ROLES, a.hostSlug);
    const rows = await ctx.db
      .query('bills')
      .withIndex('by_restaurant_paid', (q) => q.eq('restaurantId', restaurantId).gte('paidAt', istDayStartOf(Date.now())))
      .order('desc')
      .take(30);
    return await Promise.all(
      rows.map(async (b) => {
        const visit = b.visitId ? await ctx.db.get(b.visitId) : null;
        const table = visit ? await ctx.db.get(visit.tableId) : null;
        return { id: b._id, invoiceNo: b.invoiceNo, tableNumber: table?.number, totalPaise: b.totalPaise, paidAt: b.paidAt };
      })
    );
  },
});

/** Printable receipt data for a paid or approved bill. Staff only. */
export const receipt = query({
  args: { hostSlug: v.string(), billId: v.id('bills') },
  handler: async (ctx, a) => {
    const { restaurant, restaurantId } = await requireStaff(ctx, CASH_ROLES, a.hostSlug);
    const bill = await ctx.db.get(a.billId);
    if (!bill || bill.restaurantId !== restaurantId) throw notFound();
    const view = await presentBill(ctx, bill);
    const payments = await paymentsOf(ctx, restaurantId, bill._id);
    return {
      restaurant: { name: restaurant.legalName ?? restaurant.name, tradeName: restaurant.name, gstin: restaurant.gstin, address: restaurant.address, phone: restaurant.phone },
      gstPercent: restaurant.settings.gstPercent,
      paidAt: bill.paidAt,
      payments: payments.map((p) => ({ method: p.method, amountPaise: p.amountPaise, reference: p.reference })),
      ...view,
    };
  },
});

