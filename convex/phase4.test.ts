/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import rateLimiterTest from '@convex-dev/rate-limiter/test';
import { describe, expect, it } from 'vitest';
import { api } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { hashSecret } from './lib/secrets';

const modules = import.meta.glob('./**/*.*s');
const HOUR = 3_600_000;

function makeT() {
  const t = convexTest(schema, modules);
  rateLimiterTest.register(t);
  return t;
}
type T = ReturnType<typeof makeT>;

async function setup(t: T, slug: string, seatFirst = false) {
  return await t.run(async (ctx) => {
    const restaurantId = await ctx.db.insert('restaurants', {
      slug,
      name: slug.toUpperCase(),
      status: 'live',
      plan: 'test',
      graceDays: 7,
      address: 'x',
      timezone: 'Asia/Kolkata',
      settings: {
        gstPercent: 5,
        pricesIncludeGst: false,
        serviceChargePercent: 0,
        roundOff: true,
        waiterPinDigits: 4,
        discountLimitPercent: 10,
        requireSeatedBeforeGuestOrder: seatFirst,
        automations: { autoAcceptSec: 15, autoStartSec: 10, autoApproveBillSec: 20, autoCloseTableSec: 25, lateAfterPrepFactor: 1.5, alerts: true },
      },
      createdAt: Date.now(),
    });
    const categoryId = await ctx.db.insert('menuCategories', { restaurantId, name: 'Meals', sort: 1, active: true });
    const mk = (name: string, pricePaise: number, extra: Record<string, unknown> = {}) =>
      ctx.db.insert('menuItems', {
        restaurantId, categoryId, name, description: '', pricePaise, veg: true, allergens: [], active: true, soldOut: false,
        bestseller: false, prepMinutes: 10, sort: 1, updatedAt: Date.now(), ...extra,
      } as never);
    const dal = await mk('Dal', 15000);
    const naan = await mk('Naan', 5000);
    const gone = await mk('Gone', 9900, { soldOut: true });
    const tableId = await ctx.db.insert('tables', {
      restaurantId, number: 1, label: 'T1', seats: 4, qrToken: `${slug}-qr-token-abcdefghij`, active: true, status: 'free',
    } as never);
    const table2 = await ctx.db.insert('tables', {
      restaurantId, number: 2, label: 'T2', seats: 4, qrToken: `${slug}-qr-token-2-abcdefgh`, active: true, status: 'free',
    } as never);
    return { restaurantId, dal, naan, gone, tableId, table2, qr: `${slug}-qr-token-abcdefghij`, qr2: `${slug}-qr-token-2-abcdefgh` };
  });
}

async function addStaff(t: T, restaurantId: Id<'restaurants'>, staffId: string, role: 'owner' | 'manager' | 'cashier' | 'kitchen' | 'waiter', pin = '2468') {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', { name: staffId });
    const id = await ctx.db.insert('staff', { restaurantId, userId, staffId, name: `${staffId} Test`, role, active: true, createdAt: Date.now() });
    await ctx.db.insert('staffCredentials', { staffDocId: id, failedTries: 0, pinHash: await hashSecret(pin) });
    const sessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 14 * HOUR });
    return { id, as: `${userId}|${sessionId}` };
  });
}
const as = (t: T, s: { as: string }) => t.withIdentity({ subject: s.as });

const code = (e: unknown) => (e as { data?: { code?: string } }).data?.code;
async function failure(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return code(e) ?? String(e);
  }
  return 'NO_ERROR';
}

/** guestView for a table that is still open (narrows away the closed answer). */
async function guestOpen(t: T, args: { hostSlug: string; visitToken: string }) {
  const v = await t.query(api.visits.guestView, args);
  if (v.closed) throw new Error('visit is closed');
  return v;
}


const FY = (() => { const d = new Date(Date.now() + 5.5 * 3_600_000); const y = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; return `${y}-${String((y + 1) % 100).padStart(2, '0')}`; })();
async function tableWithOrder(t: T, slug = 'alpha') {
  const a = await setup(t, slug);
  const cashier = await addStaff(t, a.restaurantId, 'C01', 'cashier');
  const manager = await addStaff(t, a.restaurantId, 'M01', 'manager', '135790');
  const kitchen = await addStaff(t, a.restaurantId, 'K01', 'kitchen');
  const { visitToken } = await t.mutation(api.visits.open, { hostSlug: slug, qrToken: a.qr });
  await t.mutation(api.orders.placeGuest, { hostSlug: slug, visitToken, lines: [{ menuItemId: a.dal, qty: 1 }, { menuItemId: a.naan, qty: 1 }] });
  // the kitchen finishes the order so the table can be closed later
  const k = as(t, kitchen);
  const [order] = await k.query(api.orders.kitchenQueue, { hostSlug: slug });
  for (const to of ['accepted', 'preparing', 'ready', 'served'] as const) {
    await (to === 'served' ? as(t, await addStaff(t, a.restaurantId, 'W01', 'waiter')) : k).mutation(api.orders.setStatus, { hostSlug: slug, orderId: order.id as Id<'orders'>, to });
  }
  return { a, t, cashier: as(t, cashier), manager: as(t, manager), cashierRow: cashier, visitToken, slug };
}

describe('bill: request, approve, pay, close', () => {
  it('walks the whole path and hands out invoice number 1', async () => {
    const t = makeT();
    const { cashier, visitToken, slug } = await tableWithOrder(t);
    await t.mutation(api.bills.request, { hostSlug: slug, visitToken });
    let view = await guestOpen(t, { hostSlug: slug, visitToken });
    expect(view.bill.status).toBe('requested');
    expect(view.bill.totalPaise).toBe(21000); // 200.00 + 5% GST, already a whole rupee
    expect(view.bill.cgstPaise + view.bill.sgstPaise).toBe(1000);

    // a guest cannot approve or pay
    expect(await failure(t.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 21000 }))).toBe('NOT_SIGNED_IN');
    expect(await failure(cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 21000 }))).toBe('BAD_INPUT'); // not approved yet

    await cashier.mutation(api.bills.approve, { hostSlug: slug, tableNumber: 1 });
    const paid = await cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'upi', amountPaise: 21000, reference: 'UTR123' });
    expect(paid).toMatchObject({ paid: true, invoiceNo: `ZQ/${FY}/000001` });
    view = await guestOpen(t, { hostSlug: slug, visitToken });
    expect(view.bill.status).toBe('paid');
    expect(view.bill.invoiceNo).toBe(`ZQ/${FY}/000001`);
    expect(await failure(cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 100 }))).toBe('BAD_INPUT'); // already paid
  });

  it('close table: refused before payment, works after, and the guest then sees only a thank-you; feedback once', async () => {
    const t = makeT();
    const { cashier, visitToken, slug } = await tableWithOrder(t);
    expect(await failure(cashier.mutation(api.tables.close, { hostSlug: slug, tableNumber: 1 }))).toBe('BAD_INPUT');
    expect(await failure(t.mutation(api.feedback.submit, { hostSlug: slug, visitToken, rating: 5 }))).toBe('BAD_INPUT'); // not paid yet
    await cashier.mutation(api.bills.approve, { hostSlug: slug, tableNumber: 1 });
    await cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 21000 });
    await cashier.mutation(api.tables.close, { hostSlug: slug, tableNumber: 1 });

    const closed = await t.query(api.visits.guestView, { hostSlug: slug, visitToken });
    expect(closed).toMatchObject({ closed: true, feedbackGiven: false });
    expect(Object.keys(closed).sort()).toEqual(['closed', 'feedbackGiven', 'restaurantName']); // nothing else leaks
    expect(await failure(t.mutation(api.orders.placeGuest, { hostSlug: slug, visitToken, lines: [] }))).toBe('NOT_SIGNED_IN');

    await t.mutation(api.feedback.submit, { hostSlug: slug, visitToken, rating: 4, comment: 'Lovely' });
    await t.mutation(api.feedback.submit, { hostSlug: slug, visitToken, rating: 1 }); // second one is ignored
    expect(await t.run(async (ctx) => (await ctx.db.query('feedback').collect()).map((f) => f.rating))).toEqual([4]);
    expect(await t.query(api.visits.guestView, { hostSlug: slug, visitToken })).toMatchObject({ feedbackGiven: true });

    // table is free again: a new scan starts a fresh visit
    const again = await t.mutation(api.visits.open, { hostSlug: slug, qrToken: 'alpha-qr-token-abcdefghij' });
    expect((await guestOpen(t, { hostSlug: slug, visitToken: again.visitToken })).orders.length).toBe(0);
  });

  it('no new orders once the bill is approved', async () => {
    const t = makeT();
    const { cashier, visitToken, slug, a } = await tableWithOrder(t);
    await cashier.mutation(api.bills.approve, { hostSlug: slug, tableNumber: 1 });
    expect(await failure(t.mutation(api.orders.placeGuest, { hostSlug: slug, visitToken, lines: [{ menuItemId: a.dal, qty: 1 }] }))).toBe('BILL_LOCKED');
  });

  it('the kitchen cannot be left cooking: close refuses while an order is in progress', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const cashier = as(t, await addStaff(t, a.restaurantId, 'C01', 'cashier'));
    const { visitToken } = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    await t.mutation(api.orders.placeGuest, { hostSlug: 'alpha', visitToken, lines: [{ menuItemId: a.dal, qty: 1 }] });
    expect(await failure(cashier.mutation(api.tables.close, { hostSlug: 'alpha', tableNumber: 1 }))).toBe('BAD_INPUT');
  });

  it('an empty table (nothing ordered) can be closed without a bill', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const cashier = as(t, await addStaff(t, a.restaurantId, 'C01', 'cashier'));
    await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    await cashier.mutation(api.tables.close, { hostSlug: 'alpha', tableNumber: 1 });
  });
});

describe('split bills', () => {
  it('three shares add up to the total; each is paid once; the invoice appears only with the last', async () => {
    const t = makeT();
    const { cashier, visitToken, slug } = await tableWithOrder(t);
    await t.mutation(api.bills.setSplitGuest, { hostSlug: slug, visitToken, count: 3 });
    await cashier.mutation(api.bills.approve, { hostSlug: slug, tableNumber: 1 });
    const [bill] = await cashier.query(api.bills.active, { hostSlug: slug });
    expect(bill.sharesPaise).toEqual([7000, 7000, 7000]);

    expect(await failure(cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 6999, share: 0 }))).toBe('BAD_INPUT');
    const r1 = await cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 7000, share: 0 });
    expect(r1).toMatchObject({ paid: false, remainingPaise: 14000 });
    expect(await failure(cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 7000, share: 0 }))).toBe('BAD_INPUT'); // already paid
    expect(await failure(cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 7000, share: 3 }))).toBe('BAD_INPUT'); // no such share
    expect(await failure(t.mutation(api.bills.setSplitGuest, { hostSlug: slug, visitToken, count: 2 }))).toBe('BAD_INPUT'); // payment started
    await cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'upi', amountPaise: 7000, share: 1 });
    const last = await cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'card', amountPaise: 7000, share: 2 });
    expect(last).toMatchObject({ paid: true });
  });

  it('shares that do not divide evenly still sum exactly', async () => {
    const t = makeT();
    const { cashier, visitToken, slug } = await tableWithOrder(t);
    await t.mutation(api.bills.setSplitGuest, { hostSlug: slug, visitToken, count: 4 });
    await cashier.mutation(api.bills.approve, { hostSlug: slug, tableNumber: 1 });
    const [bill] = await cashier.query(api.bills.active, { hostSlug: slug });
    expect(bill.sharesPaise.reduce((x, y) => x + y, 0)).toBe(bill.totalPaise);
  });

  it('refuses split counts out of range', async () => {
    const t = makeT();
    const { visitToken, slug } = await tableWithOrder(t);
    for (const count of [0, 13, 2.5]) expect(await failure(t.mutation(api.bills.setSplitGuest, { hostSlug: slug, visitToken, count }))).toBe('BAD_INPUT');
  });

  it('a payment bigger than what is left is refused', async () => {
    const t = makeT();
    const { cashier, slug } = await tableWithOrder(t);
    await cashier.mutation(api.bills.approve, { hostSlug: slug, tableNumber: 1 });
    expect(await failure(cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 21001 }))).toBe('BAD_INPUT');
    expect(await failure(cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 0 }))).toBe('BAD_INPUT');
    expect(await failure(cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 10.5 }))).toBe('BAD_INPUT');
  });
});

describe('invoice numbers', () => {
  it('two cashiers paying two tables at the same moment get different, consecutive numbers', async () => {
    const t = makeT();
    const { a, slug, cashier } = await tableWithOrder(t);
    const cashier2 = as(t, await addStaff(t, a.restaurantId, 'C02', 'cashier'));
    // table 2: guest order, kitchen not needed for billing
    const two = await t.mutation(api.visits.open, { hostSlug: slug, qrToken: a.qr2 });
    await t.mutation(api.orders.placeGuest, { hostSlug: slug, visitToken: two.visitToken, lines: [{ menuItemId: a.naan, qty: 2 }] });
    await cashier.mutation(api.bills.approve, { hostSlug: slug, tableNumber: 1 });
    await cashier2.mutation(api.bills.approve, { hostSlug: slug, tableNumber: 2 });
    const [r1, r2] = await Promise.all([
      cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 21000 }),
      cashier2.mutation(api.payments.record, { hostSlug: slug, tableNumber: 2, method: 'cash', amountPaise: 10500 }),
    ]);
    const numbers = [r1, r2].map((r) => ('invoiceNo' in r ? r.invoiceNo : '')).sort();
    expect(numbers).toEqual([`ZQ/${FY}/000001`, `ZQ/${FY}/000002`]);
  });

  it('each restaurant counts on its own', async () => {
    const t = makeT();
    const one = await tableWithOrder(t, 'alpha');
    const two = await tableWithOrder(t, 'beta');
    await one.cashier.mutation(api.bills.approve, { hostSlug: 'alpha', tableNumber: 1 });
    await two.cashier.mutation(api.bills.approve, { hostSlug: 'beta', tableNumber: 1 });
    const x = await one.cashier.mutation(api.payments.record, { hostSlug: 'alpha', tableNumber: 1, method: 'cash', amountPaise: 21000 });
    const y = await two.cashier.mutation(api.payments.record, { hostSlug: 'beta', tableNumber: 1, method: 'cash', amountPaise: 21000 });
    expect([x, y].map((r) => ('invoiceNo' in r ? r.invoiceNo : ''))).toEqual([`ZQ/${FY}/000001`, `ZQ/${FY}/000001`]);
  });
});

describe('discounts and manager override', () => {
  it('a cashier may give up to the limit alone; above it needs a manager PIN', async () => {
    const t = makeT();
    const { cashier, slug, manager } = await tableWithOrder(t);
    // limit is 10% of 20000 = 2000
    expect(await cashier.mutation(api.bills.applyDiscount, { hostSlug: slug, tableNumber: 1, discountPaise: 2000 })).toEqual({ ok: true });
    expect(await cashier.mutation(api.bills.applyDiscount, { hostSlug: slug, tableNumber: 1, discountPaise: 5000 })).toEqual({ ok: false, reason: 'OVERRIDE_REQUIRED' });
    expect(await cashier.mutation(api.bills.applyDiscount, { hostSlug: slug, tableNumber: 1, discountPaise: 5000, overridePin: '000000' })).toEqual({ ok: false, reason: 'OVERRIDE_WRONG' });
    expect(await cashier.mutation(api.bills.applyDiscount, { hostSlug: slug, tableNumber: 1, discountPaise: 5000, overridePin: '135790' })).toEqual({ ok: true });
    const [bill] = await cashier.query(api.bills.active, { hostSlug: slug });
    expect(bill.discountPaise).toBe(5000);
    expect(bill.totalPaise).toBe(15800); // 15000 + 5% = 157.50, rounded to the rupee
    // a manager needs no second PIN
    expect(await manager.mutation(api.bills.applyDiscount, { hostSlug: slug, tableNumber: 1, discountPaise: 8000 })).toEqual({ ok: true });
  });

  it('records who approved the override in the audit log', async () => {
    const t = makeT();
    const { cashier, slug } = await tableWithOrder(t);
    await cashier.mutation(api.bills.applyDiscount, { hostSlug: slug, tableNumber: 1, discountPaise: 5000, overridePin: '135790' });
    const rows = await t.run(async (ctx) => ctx.db.query('auditLog').collect());
    const row = rows.find((r) => r.action === 'bill.discount');
    expect(row?.overrideBy).toBeTruthy();
    expect(row?.actorStaffId).not.toBe(row?.overrideBy);
  });

  it('five wrong override PINs lock further tries', async () => {
    const t = makeT();
    const { cashier, slug } = await tableWithOrder(t);
    for (let i = 0; i < 5; i++) await cashier.mutation(api.bills.applyDiscount, { hostSlug: slug, tableNumber: 1, discountPaise: 5000, overridePin: '111111' });
    expect(await cashier.mutation(api.bills.applyDiscount, { hostSlug: slug, tableNumber: 1, discountPaise: 5000, overridePin: '135790' })).toEqual({ ok: false, reason: 'OVERRIDE_LOCKED' });
  });

  it('a discount cannot be changed after the bill is approved, or exceed the bill', async () => {
    const t = makeT();
    const { cashier, slug } = await tableWithOrder(t);
    expect(await failure(cashier.mutation(api.bills.applyDiscount, { hostSlug: slug, tableNumber: 1, discountPaise: 99999, overridePin: '135790' }))).toBe('BAD_INPUT');
    await cashier.mutation(api.bills.approve, { hostSlug: slug, tableNumber: 1 });
    expect(await failure(cashier.mutation(api.bills.applyDiscount, { hostSlug: slug, tableNumber: 1, discountPaise: 100 }))).toBe('BAD_INPUT');
  });
});

describe('who may touch money, and only their own restaurant', () => {
  it('waiter and kitchen cannot approve or pay; another restaurant sees nothing', async () => {
    const t = makeT();
    const { a, slug, cashier } = await tableWithOrder(t);
    const waiter = as(t, await addStaff(t, a.restaurantId, 'W02', 'waiter'));
    expect(await failure(waiter.mutation(api.bills.approve, { hostSlug: slug, tableNumber: 1 }))).toBe('FORBIDDEN');
    await cashier.mutation(api.bills.approve, { hostSlug: slug, tableNumber: 1 });
    expect(await failure(waiter.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 21000 }))).toBe('FORBIDDEN');
    expect(await failure(waiter.mutation(api.tables.close, { hostSlug: slug, tableNumber: 1 }))).toBe('FORBIDDEN');

    const b = await setup(t, 'beta');
    const other = as(t, await addStaff(t, b.restaurantId, 'C01', 'cashier'));
    expect(await failure(other.mutation(api.bills.approve, { hostSlug: 'beta', tableNumber: 1 }))).toBe('NOT_FOUND');
    expect(await failure(other.mutation(api.payments.record, { hostSlug: 'beta', tableNumber: 1, method: 'cash', amountPaise: 21000 }))).toBe('NOT_FOUND');
    expect((await other.query(api.bills.active, { hostSlug: 'beta' })).length).toBe(0);
    const [bill] = await cashier.query(api.bills.active, { hostSlug: slug });
    expect(await failure(other.query(api.bills.receipt, { hostSlug: 'beta', billId: bill.id as Id<'bills'> }))).toBe('NOT_FOUND');
  });

  it('receipt carries the legal details and payments', async () => {
    const t = makeT();
    const { a, slug, cashier } = await tableWithOrder(t);
    await t.run(async (ctx) => ctx.db.patch(a.restaurantId, { legalName: 'Alpha Foods Pvt Ltd', gstin: '29ABCDE1234F1Z5' }));
    await cashier.mutation(api.bills.approve, { hostSlug: slug, tableNumber: 1 });
    await cashier.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'upi', amountPaise: 21000, reference: 'UTR1' });
    const [bill] = await cashier.query(api.bills.active, { hostSlug: slug });
    const r = await cashier.query(api.bills.receipt, { hostSlug: slug, billId: bill.id as Id<'bills'> });
    expect(r.restaurant).toMatchObject({ name: 'Alpha Foods Pvt Ltd', gstin: '29ABCDE1234F1Z5' });
    expect(r.payments).toEqual([{ method: 'upi', amountPaise: 21000, reference: 'UTR1' }]);
    expect(r.invoiceNo).toMatch(/^ZQ\/\d{4}-\d{2}\/000001$/);
  });
});
