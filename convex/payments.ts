import { v } from 'convex/values';
import { internal } from './_generated/api';
import { mutation } from './_generated/server';
import { writeAudit } from './lib/audit';
import { splitShares } from './lib/billing';
import { findBill, nextInvoice, paymentsOf } from './lib/bills';
import { badInput, notFound } from './lib/errors';
import { requireStaff } from './lib/tenant';

const method = v.union(v.literal('cash'), v.literal('upi'), v.literal('card'), v.literal('other'));

/**
 * The cashier records money received (cash, UPI to the restaurant's own ID, card machine). No payment gateway in v1.
 * When the payments cover the total, the SAME mutation gives the invoice number, so two cashiers can never share one.
 */
export const record = mutation({
  args: {
    hostSlug: v.string(),
    tableNumber: v.number(),
    method,
    amountPaise: v.number(),
    share: v.optional(v.number()),
    reference: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, ['owner', 'manager', 'cashier'], a.hostSlug);
    const table = await ctx.db
      .query('tables')
      .withIndex('by_restaurant_number', (q) => q.eq('restaurantId', restaurantId).eq('number', a.tableNumber))
      .unique();
    if (!table || !table.currentVisitId) throw notFound();
    const bill = await findBill(ctx, restaurantId, table.currentVisitId);
    if (!bill) throw notFound();
    if (bill.status === 'paid') throw badInput('This bill is already paid.');
    if (bill.status !== 'approved') throw badInput('Approve the bill first.');
    if (!Number.isInteger(a.amountPaise) || a.amountPaise <= 0) throw badInput('Enter an amount above zero.');

    const payments = await paymentsOf(ctx, restaurantId, bill._id);
    const paidSoFar = payments.reduce((s, p) => s + p.amountPaise, 0);
    const remaining = bill.totalPaise - paidSoFar;
    if (a.amountPaise > remaining) throw badInput('That is more than what is left to pay.');

    if (a.share !== undefined) {
      const shares = splitShares(bill.totalPaise, bill.splitCount);
      if (!Number.isInteger(a.share) || a.share < 0 || a.share >= shares.length) throw badInput('That share does not exist.');
      if (payments.some((p) => p.share === a.share)) throw badInput('That share is already paid.');
      if (a.amountPaise !== shares[a.share]) throw badInput('The amount must match the share.');
    }

    await ctx.db.insert('payments', {
      restaurantId,
      billId: bill._id,
      method: a.method,
      amountPaise: a.amountPaise,
      share: a.share,
      reference: (a.reference ?? '').trim().slice(0, 60) || undefined,
      recordedBy: staff._id,
      createdAt: Date.now(),
    });

    if (paidSoFar + a.amountPaise < bill.totalPaise) return { paid: false as const, remainingPaise: remaining - a.amountPaise };

    const invoiceNo = await nextInvoice(ctx, restaurantId, bill.fy);
    await ctx.db.patch(bill._id, { status: 'paid', paidAt: Date.now(), invoiceNo });
    const closeAfter = (await ctx.db.get(restaurantId))?.settings.automations.autoCloseTableSec;
    if (closeAfter !== null && closeAfter !== undefined) {
      await ctx.scheduler.runAfter(closeAfter * 1000, internal.automations.autoCloseTable, { tableId: table._id, visitId: table.currentVisitId });
    }
    await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'bill.paid', target: `T${table.number}`, detail: invoiceNo });
    return { paid: true as const, invoiceNo, remainingPaise: 0 };
  },
});
