import type { Doc, Id } from '../../../convex/_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../../runtime/server';
import { computeBill, splitShares, financialYear, invoiceNumber, type BillSettings } from './billing';

type Ctx = QueryCtx | MutationCtx;

export const settingsOf = (r: Doc<'restaurants'>): BillSettings => ({
  gstPercent: r.settings.gstPercent,
  pricesIncludeGst: r.settings.pricesIncludeGst,
  serviceChargePercent: r.settings.serviceChargePercent,
  roundOff: r.settings.roundOff,
});

/** Orders that count toward the bill: everything the kitchen did not decline. */
export async function billableLines(ctx: Ctx, restaurantId: Id<'restaurants'>, visitId: Id<'visits'>) {
  const orders = await ctx.db
    .query('orders')
    .withIndex('by_restaurant_visit', (q) => q.eq('restaurantId', restaurantId).eq('visitId', visitId))
    .collect();
  const live = orders.filter((o) => o.status !== 'declined');
  const merged = new Map<string, { name: string; qty: number; unitPaise: number }>();
  for (const o of live) {
    const items = await ctx.db
      .query('orderItems')
      .withIndex('by_restaurant_order', (q) => q.eq('restaurantId', restaurantId).eq('orderId', o._id))
      .collect();
    for (const i of items) {
      if (i.voided) continue;
      const key = `${i.menuItemId}:${i.unitPaise}`;
      const prev = merged.get(key);
      if (prev) prev.qty += i.qty;
      else merged.set(key, { name: i.nameSnapshot, qty: i.qty, unitPaise: i.unitPaise });
    }
  }
  return { orderIds: live.map((o) => o._id), lines: [...merged.values()] };
}

export async function findBill(ctx: Ctx, restaurantId: Id<'restaurants'>, visitId: Id<'visits'>) {
  const rows = await ctx.db
    .query('bills')
    .withIndex('by_restaurant_visit', (q) => q.eq('restaurantId', restaurantId).eq('visitId', visitId))
    .collect();
  return rows.find((b) => b.status !== 'void') ?? null;
}

export async function paymentsOf(ctx: Ctx, restaurantId: Id<'restaurants'>, billId: Id<'bills'>) {
  return await ctx.db
    .query('payments')
    .withIndex('by_restaurant_bill', (q) => q.eq('restaurantId', restaurantId).eq('billId', billId))
    .collect();
}

/** What a screen needs to draw a bill. Shares and paid amounts come from the stored rows. */
export async function presentBill(ctx: Ctx, bill: Doc<'bills'>) {
  const payments = await paymentsOf(ctx, bill.restaurantId, bill._id);
  const paid = payments.reduce((s, p) => s + p.amountPaise, 0);
  const shares = splitShares(bill.totalPaise, bill.splitCount);
  return {
    id: bill._id,
    status: bill.status,
    invoiceNo: bill.invoiceNo,
    lines: bill.lines,
    subtotalPaise: bill.subtotalPaise,
    discountPaise: bill.discountPaise,
    serviceChargePaise: bill.serviceChargePaise,
    cgstPaise: bill.cgstPaise,
    sgstPaise: bill.sgstPaise,
    roundOffPaise: bill.roundOffPaise,
    totalPaise: bill.totalPaise,
    splitCount: bill.splitCount,
    sharesPaise: shares,
    paidShares: payments.filter((p) => p.share !== undefined).map((p) => p.share as number),
    paidPaise: paid,
    remainingPaise: Math.max(0, bill.totalPaise - paid),
  };
}

/** A bill that is not saved yet, computed from the current orders. Used before anyone requests it. */
export async function previewBill(ctx: Ctx, restaurant: Doc<'restaurants'>, visit: Doc<'visits'>) {
  const { lines } = await billableLines(ctx, restaurant._id, visit._id);
  const t = computeBill(lines.map((l) => ({ qty: l.qty, unitPaise: l.unitPaise })), settingsOf(restaurant), 0);
  const shares = splitShares(t.totalPaise, visit.splitCount);
  return {
    id: null,
    status: 'open' as const,
    invoiceNo: undefined,
    lines,
    ...t,
    splitCount: visit.splitCount,
    sharesPaise: shares,
    paidShares: [] as number[],
    paidPaise: 0,
    remainingPaise: t.totalPaise,
  };
}

/** Creates the visit's bill, or re-reads the orders into it while it is still open or requested. */
export async function ensureBill(ctx: MutationCtx, restaurant: Doc<'restaurants'>, visit: Doc<'visits'>) {
  const { orderIds, lines } = await billableLines(ctx, restaurant._id, visit._id);
  const existing = await findBill(ctx, restaurant._id, visit._id);
  const fields = (discountPaise: number) => {
    const t = computeBill(lines.map((l) => ({ qty: l.qty, unitPaise: l.unitPaise })), settingsOf(restaurant), discountPaise);
    return { orderIds, lines, ...t };
  };
  if (!existing) {
    const id = await ctx.db.insert('bills', {
      restaurantId: restaurant._id,
      visitId: visit._id,
      fy: financialYear(Date.now()),
      status: 'open',
      splitCount: visit.splitCount,
      ...fields(0),
    });
    return (await ctx.db.get(id))!;
  }
  // After approval the numbers are frozen so the guest sees what the cashier approved.
  if (existing.status === 'open' || existing.status === 'requested') {
    await ctx.db.patch(existing._id, fields(existing.discountPaise));
    return (await ctx.db.get(existing._id))!;
  }
  return existing;
}

/** Next consecutive invoice number for the restaurant's financial year. Call inside the paying mutation only. */
export async function nextInvoice(ctx: MutationCtx, restaurantId: Id<'restaurants'>, fy: string): Promise<string> {
  const row = await ctx.db
    .query('invoiceCounters')
    .withIndex('by_restaurant_fy', (q) => q.eq('restaurantId', restaurantId).eq('fy', fy))
    .unique();
  if (!row) {
    await ctx.db.insert('invoiceCounters', { restaurantId, fy, next: 2 });
    return invoiceNumber(fy, 1);
  }
  await ctx.db.patch(row._id, { next: row.next + 1 });
  return invoiceNumber(fy, row.next);
}
