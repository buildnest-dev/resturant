// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createTestBackend } from '../testing';
import { api, internal } from '../runtime/api';
import type { Id } from '../types';
import { hashSecret } from './lib/secrets';

const HOUR = 3_600_000;

function makeT() {
  return createTestBackend();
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



async function ordered(t: T, slug = 'alpha') {
  const a = await setup(t, slug);
  const kitchen = await addStaff(t, a.restaurantId, 'K01', 'kitchen');
  const waiter = await addStaff(t, a.restaurantId, 'W01', 'waiter');
  const manager = await addStaff(t, a.restaurantId, 'M01', 'manager', '135790');
  const cashier = await addStaff(t, a.restaurantId, 'C01', 'cashier');
  const { visitToken } = await t.mutation(api.visits.open, { hostSlug: slug, qrToken: a.qr });
  const placed = await t.mutation(api.orders.placeGuest, { hostSlug: slug, visitToken, lines: [{ menuItemId: a.dal, qty: 1 }] });
  const orderId = (await t.run(async (ctx) => (await ctx.db.query('orders').collect())[0]._id)) as Id<'orders'>;
  return { a, slug, visitToken, orderId, placed, k: as(t, kitchen), w: as(t, waiter), m: as(t, manager), c: as(t, cashier) };
}
const statusOf = (t: T, id: Id<'orders'>) => t.run(async (ctx) => (await ctx.db.get(id))!.status);
const setAuto = (t: T, id: Id<'restaurants'>, patch: Record<string, unknown>) =>
  t.run(async (ctx) => {
    const r = (await ctx.db.get(id))!;
    await ctx.db.patch(id, { settings: { ...r.settings, automations: { ...r.settings.automations, ...patch } } });
  });

describe('automations: orders', () => {
  it('placing an order schedules the auto-accept and the late check on the server', async () => {
    const t = makeT();
    await ordered(t);
    const jobs = await t.run(async (ctx) => ctx.db.system.query('_scheduled_functions').collect());
    const names = jobs.map((j) => j.name);
    expect(names.some((n) => n.includes('autoAccept'))).toBe(true);
    expect(names.some((n) => n.includes('lateCheck'))).toBe(true);
  });

  it('auto-accept then auto-start walk the order forward', async () => {
    const t = makeT();
    const { orderId } = await ordered(t);
    await t.mutation(internal.automations.autoAccept, { orderId });
    expect(await statusOf(t, orderId)).toBe('accepted');
    await t.mutation(internal.automations.autoStart, { orderId });
    expect(await statusOf(t, orderId)).toBe('preparing');
  });

  it('does nothing when a person already moved the order', async () => {
    const t = makeT();
    const { orderId, k } = await ordered(t);
    await k.mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId, to: 'declined', reason: 'Out of dal' });
    await t.mutation(internal.automations.autoAccept, { orderId });
    expect(await statusOf(t, orderId)).toBe('declined');

    const two = makeT();
    const o2 = await ordered(two);
    await o2.k.mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId: o2.orderId, to: 'accepted' });
    await o2.k.mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId: o2.orderId, to: 'preparing' });
    await two.mutation(internal.automations.autoStart, { orderId: o2.orderId }); // already preparing
    await o2.k.mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId: o2.orderId, to: 'ready' });
    await two.mutation(internal.automations.autoStart, { orderId: o2.orderId });
    expect(await statusOf(two, o2.orderId)).toBe('ready');
  });

  it('does nothing when the restaurant switched the automation off before the timer fired', async () => {
    const t = makeT();
    const { orderId, a } = await ordered(t);
    await setAuto(t, a.restaurantId, { autoAcceptSec: null });
    await t.mutation(internal.automations.autoAccept, { orderId });
    expect(await statusOf(t, orderId)).toBe('received');
  });

  it('does nothing in a suspended restaurant', async () => {
    const t = makeT();
    const { orderId, a } = await ordered(t);
    await t.run(async (ctx) => ctx.db.patch(a.restaurantId, { status: 'suspended' }));
    await t.mutation(internal.automations.autoAccept, { orderId });
    expect(await statusOf(t, orderId)).toBe('received');
  });
});

describe('alerts', () => {
  it('a late order alerts kitchen and manager once, not the waiter; each person dismisses their own', async () => {
    const t = makeT();
    const { orderId, k, w, m } = await ordered(t);
    await t.mutation(internal.automations.lateCheck, { orderId });
    await t.mutation(internal.automations.lateCheck, { orderId }); // second run adds nothing
    const forKitchen = await k.query(api.alerts.mine, { hostSlug: 'alpha' });
    expect(forKitchen.length).toBe(1);
    expect(forKitchen[0].text).toContain('Table 1');
    expect((await w.query(api.alerts.mine, { hostSlug: 'alpha' })).length).toBe(0);
    expect((await m.query(api.alerts.mine, { hostSlug: 'alpha' })).length).toBe(1);
    await k.mutation(api.alerts.dismiss, { hostSlug: 'alpha', alertId: forKitchen[0].id });
    expect((await k.query(api.alerts.mine, { hostSlug: 'alpha' })).length).toBe(0);
    expect((await m.query(api.alerts.mine, { hostSlug: 'alpha' })).length).toBe(1);
  });

  it('no alert once the order is ready, or when alerts are off', async () => {
    const t = makeT();
    const { orderId, k, a } = await ordered(t);
    for (const to of ['accepted', 'preparing', 'ready'] as const) await k.mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId, to });
    await t.mutation(internal.automations.lateCheck, { orderId });
    expect((await k.query(api.alerts.mine, { hostSlug: 'alpha' })).length).toBe(0);
    await setAuto(t, a.restaurantId, { alerts: false });
    await t.mutation(internal.automations.readyWaiting, { orderId });
    expect(await t.run(async (ctx) => (await ctx.db.query('alerts').collect()).length)).toBe(0);
  });

  it('ready-and-waiting and unanswered-request alerts go to waiters', async () => {
    const t = makeT();
    const { orderId, k, w, visitToken } = await ordered(t);
    for (const to of ['accepted', 'preparing', 'ready'] as const) await k.mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId, to });
    await t.mutation(internal.automations.readyWaiting, { orderId });
    await t.mutation(api.requests.create, { hostSlug: 'alpha', visitToken, label: 'Water' });
    const reqId = await t.run(async (ctx) => (await ctx.db.query('requests').collect())[0]._id);
    await t.mutation(internal.automations.requestOpen, { requestId: reqId });
    const texts = (await w.query(api.alerts.mine, { hostSlug: 'alpha' })).map((x) => x.text).join(' | ');
    expect(texts).toContain('ready and waiting');
    expect(texts).toContain('Water');
  });

  it("another restaurant's staff cannot dismiss or see it", async () => {
    const t = makeT();
    const { orderId } = await ordered(t);
    await t.mutation(internal.automations.lateCheck, { orderId });
    const b = await setup(t, 'beta');
    const k2 = as(t, await addStaff(t, b.restaurantId, 'K01', 'kitchen'));
    expect((await k2.query(api.alerts.mine, { hostSlug: 'beta' })).length).toBe(0);
    const alertId = await t.run(async (ctx) => (await ctx.db.query('alerts').collect())[0]._id);
    expect(await failure(k2.mutation(api.alerts.dismiss, { hostSlug: 'beta', alertId }))).toBe('NOT_FOUND');
  });
});

describe('automations: bill and table', () => {
  it('auto-approve approves a requested bill, and leaves one a cashier already approved', async () => {
    const t = makeT();
    const { visitToken, c, slug } = await ordered(t);
    await t.mutation(api.bills.request, { hostSlug: slug, visitToken });
    const billId = await t.run(async (ctx) => (await ctx.db.query('bills').collect())[0]._id);
    await t.mutation(internal.automations.autoApproveBill, { billId });
    expect(await t.run(async (ctx) => (await ctx.db.get(billId))!.status)).toBe('approved');
    // a person approving first: the timer then sees "approved" and does nothing more
    const again = makeT();
    const o = await ordered(again);
    await again.mutation(api.bills.request, { hostSlug: o.slug, visitToken: o.visitToken });
    await o.c.mutation(api.bills.approve, { hostSlug: o.slug, tableNumber: 1 });
    const id2 = await again.run(async (ctx) => (await ctx.db.query('bills').collect())[0]._id);
    await again.mutation(internal.automations.autoApproveBill, { billId: id2 });
    expect(await again.run(async (ctx) => (await ctx.db.get(id2))!.approvedBy)).toBeTruthy(); // still the cashier's name
    void c;
  });

  it('auto-close frees a paid table, but never an unpaid one', async () => {
    const t = makeT();
    const { k, c, slug, a, orderId, w } = await ordered(t);
    const tableId = a.tableId;
    const visitId = await t.run(async (ctx) => (await ctx.db.get(tableId))!.currentVisitId!);
    await t.mutation(internal.automations.autoCloseTable, { tableId, visitId });
    expect(await t.run(async (ctx) => (await ctx.db.get(tableId))!.currentVisitId)).toBe(visitId); // kitchen busy + unpaid
    for (const to of ['accepted', 'preparing', 'ready'] as const) await k.mutation(api.orders.setStatus, { hostSlug: slug, orderId, to });
    await w.mutation(api.orders.setStatus, { hostSlug: slug, orderId, to: 'served' });
    await t.mutation(internal.automations.autoCloseTable, { tableId, visitId });
    expect(await t.run(async (ctx) => (await ctx.db.get(tableId))!.currentVisitId)).toBe(visitId); // still unpaid
    await c.mutation(api.bills.approve, { hostSlug: slug, tableNumber: 1 });
    await c.mutation(api.payments.record, { hostSlug: slug, tableNumber: 1, method: 'cash', amountPaise: 15800 });
    await t.mutation(internal.automations.autoCloseTable, { tableId, visitId });
    expect(await t.run(async (ctx) => (await ctx.db.get(tableId))!.currentVisitId ?? null)).toBeNull();
    const jobs = await t.run(async (ctx) => ctx.db.system.query('_scheduled_functions').collect());
    expect(jobs.some((j) => j.name.includes('autoCloseTable'))).toBe(true); // payment scheduled it
  });
});

describe('reports', () => {
  async function dayWithSale() {
    const t = makeT();
    const o = await ordered(t);
    for (const to of ['accepted', 'preparing', 'ready'] as const) await o.k.mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId: o.orderId, to });
    await o.w.mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId: o.orderId, to: 'served' });
    await o.c.mutation(api.bills.approve, { hostSlug: 'alpha', tableNumber: 1 });
    await o.c.mutation(api.payments.record, { hostSlug: 'alpha', tableNumber: 1, method: 'upi', amountPaise: 15800 });
    return { t, ...o };
  }

  it('today shows sales, GST, channel split, top dishes, open tables and average ticket', async () => {
    const { t, m } = await dayWithSale();
    const r = await m.query(api.reports.today, { hostSlug: 'alpha' });
    expect(r.ordersCount).toBe(1);
    expect(r.salesPaise).toBe(15800); // 150.00 + 5% = 157.50, rounded to the rupee
    expect(r.gstPaise).toBe(750);
    expect(r.avgTicketPaise).toBe(15800);
    expect(r.byChannel).toEqual([{ channel: 'dine_in', salesPaise: 15000, orders: 1 }]);
    expect(r.topItems[0]).toMatchObject({ name: 'Dal', qty: 1, salesPaise: 15000 });
    expect(r.openTables).toBe(1);
    expect(r.totalTables).toBe(2);
    expect(r.hourly.reduce((x, y) => x + y, 0)).toBe(1);
    void t;
  });

  it('only owner and manager see it, and only their own restaurant', async () => {
    const { t, w, c } = await dayWithSale();
    expect(await failure(w.query(api.reports.today, { hostSlug: 'alpha' }))).toBe('FORBIDDEN');
    expect(await failure(c.query(api.reports.today, { hostSlug: 'alpha' }))).toBe('FORBIDDEN');
    const b = await setup(t, 'beta');
    const m2 = as(t, await addStaff(t, b.restaurantId, 'M01', 'manager'));
    expect((await m2.query(api.reports.today, { hostSlug: 'beta' })).salesPaise).toBe(0);
  });

  it('the owner view is for the owner alone and adds up sales, methods and ratings', async () => {
    const { t, m, a } = await dayWithSale();
    expect(await failure(m.query(api.reports.owner, { hostSlug: 'alpha', days: 7 }))).toBe('FORBIDDEN');
    const o = as(t, await addStaff(t, a.restaurantId, 'O01', 'owner'));
    const r = await o.query(api.reports.owner, { hostSlug: 'alpha', days: 7 });
    expect(r).toMatchObject({ salesPaise: 15800, billsPaid: 1, gstPaise: 750, ratingCount: 0, methods: [{ method: 'upi', paise: 15800 }] });
    expect(r.byDay).toHaveLength(7);
    expect(r.byDay[6]).toMatchObject({ salesPaise: 15800, bills: 1 });
    expect(await failure(o.query(api.reports.owner, { hostSlug: 'alpha', days: 400 }))).toBe('BAD_INPUT');
    const b = await setup(t, 'beta');
    expect(await failure(o.query(api.reports.owner, { hostSlug: 'beta', days: 7 }))).toBe('NOT_SIGNED_IN'); // refused at another restaurant
    void b;
  });

  it('the nightly job writes yesterday once, even if it runs twice, and skips restaurants that are not live', async () => {
    const { t, m, a } = await dayWithSale();
    const dead = await setup(t, 'gamma');
    await t.run(async (ctx) => ctx.db.patch(dead.restaurantId, { status: 'suspended' }));
    const tomorrow = Date.now() + 86_400_000; // "yesterday" from then is today
    expect(await t.mutation(internal.reports.closeDay, { now: tomorrow })).toBe(1);
    await t.mutation(internal.reports.closeDay, { now: tomorrow });
    const rows = await t.run(async (ctx) => ctx.db.query('dailyReports').collect());
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ restaurantId: a.restaurantId, ordersCount: 1, salesPaise: 15800 });
    const range = await m.query(api.reports.range, { hostSlug: 'alpha', from: rows[0].date, to: rows[0].date });
    expect(range.length).toBe(1);
  });

  it('range refuses nonsense dates and spans over 3 months', async () => {
    const { m } = await dayWithSale();
    expect(await failure(m.query(api.reports.range, { hostSlug: 'alpha', from: 'x', to: 'y' }))).toBe('BAD_INPUT');
    expect(await failure(m.query(api.reports.range, { hostSlug: 'alpha', from: '2026-12-10', to: '2026-12-01' }))).toBe('BAD_INPUT');
    expect(await failure(m.query(api.reports.range, { hostSlug: 'alpha', from: '2026-01-01', to: '2026-12-01' }))).toBe('BAD_INPUT');
  });
});

describe('settings and profile', () => {
  const full = (over: Record<string, unknown> = {}) => ({
    hostSlug: 'alpha', gstPercent: 12, pricesIncludeGst: false, serviceChargePercent: 0, roundOff: true, discountLimitPercent: 10,
    requireSeatedBeforeGuestOrder: false, autoAcceptSec: 15, autoStartSec: 10, autoApproveBillSec: null, autoCloseTableSec: 25,
    lateAfterPrepFactor: 1.5, alerts: true, ...over,
  });

  it('manager changes GST and the next bill uses it; waiter and cashier cannot', async () => {
    const t = makeT();
    const { m, w, c, visitToken } = await ordered(t);
    expect(await failure(w.mutation(api.restaurants.updateSettings, full()))).toBe('FORBIDDEN');
    expect(await failure(c.mutation(api.restaurants.updateSettings, full()))).toBe('FORBIDDEN');
    await m.mutation(api.restaurants.updateSettings, full());
    await t.mutation(api.bills.request, { hostSlug: 'alpha', visitToken });
    const bill = await t.run(async (ctx) => (await ctx.db.query('bills').collect())[0]);
    expect(bill.cgstPaise + bill.sgstPaise).toBe(1800); // 12% of 15000
    expect((await m.query(api.restaurants.manage, { hostSlug: 'alpha' })).settings.automations.autoApproveBillSec).toBeNull();
  });

  it('refuses out-of-range values', async () => {
    const t = makeT();
    const { m } = await ordered(t);
    for (const bad of [{ gstPercent: 29 }, { gstPercent: 5.5 }, { serviceChargePercent: 21 }, { discountLimitPercent: 101 }, { autoAcceptSec: 0 }, { autoStartSec: 99999 }, { lateAfterPrepFactor: 0.5 }]) {
      expect(await failure(m.mutation(api.restaurants.updateSettings, full(bad)))).toBe('BAD_INPUT');
    }
  });

  it('profile checks GSTIN and UPI ID, and the receipt then carries them', async () => {
    const t = makeT();
    const { m } = await ordered(t);
    const p = (over: Record<string, string> = {}) => ({ hostSlug: 'alpha', legalName: 'Alpha Foods', gstin: '29ABCDE1234F1Z5', address: '1 MG Road', phone: '98765', upiId: 'alpha@okbank', upiPayeeName: 'Alpha', ...over });
    expect(await failure(m.mutation(api.restaurants.updateProfile, p({ gstin: '123' })))).toBe('BAD_INPUT');
    expect(await failure(m.mutation(api.restaurants.updateProfile, p({ upiId: 'no-at-sign' })))).toBe('BAD_INPUT');
    expect(await failure(m.mutation(api.restaurants.updateProfile, p({ address: '  ' })))).toBe('BAD_INPUT');
    await m.mutation(api.restaurants.updateProfile, p());
    expect((await m.query(api.restaurants.manage, { hostSlug: 'alpha' })).upiId).toBe('alpha@okbank');
    await m.mutation(api.restaurants.updateProfile, p({ gstin: '', upiId: '' })); // empty clears
    expect((await m.query(api.restaurants.manage, { hostSlug: 'alpha' })).gstin).toBeUndefined();
  });
});

describe('menu editing', () => {
  const dish = (over: Record<string, unknown> = {}) => ({
    hostSlug: 'alpha', name: 'Rajma', description: 'Slow cooked', pricePaise: 12000, category: 'Meals', veg: true,
    allergens: ['Dairy'], prepMinutes: 12, bestseller: false, active: true, ...over,
  });

  it('manager adds, edits and hides a dish; past orders keep the price they were sold at', async () => {
    const t = makeT();
    const { m, a, visitToken, w } = await ordered(t);
    const id = await m.mutation(api.menu.upsertItem, dish());
    expect((await t.query(api.menu.list, { slug: 'alpha' }))?.some((i) => i.name === 'Rajma')).toBe(true);
    await m.mutation(api.menu.upsertItem, dish({ itemId: a.dal, pricePaise: 20000, name: 'Dal Tadka' }));
    const live = await w.query(api.orders.live, { hostSlug: 'alpha' });
    expect(live[0].items[0]).toMatchObject({ name: 'Dal', pricePaise: 15000 }); // snapshot, not the new menu
    await m.mutation(api.menu.upsertItem, dish({ itemId: id, active: false }));
    expect((await t.query(api.menu.list, { slug: 'alpha' }))?.some((i) => i.name === 'Rajma')).toBe(false);
    expect((await m.query(api.menu.manage, { hostSlug: 'alpha' })).items.some((i) => i.name === 'Rajma' && !i.active)).toBe(true);
    void visitToken;
  });

  it('creates a new category on the fly and validates input', async () => {
    const t = makeT();
    const { m } = await ordered(t);
    await m.mutation(api.menu.upsertItem, dish({ category: 'Starters' }));
    expect((await m.query(api.menu.manage, { hostSlug: 'alpha' })).categories).toContain('Starters');
    for (const bad of [{ name: '' }, { pricePaise: 50 }, { pricePaise: 12.5 }, { prepMinutes: 0 }, { allergens: ['Soy'] }, { category: ' ' }]) {
      expect(await failure(m.mutation(api.menu.upsertItem, dish(bad)))).toBe('BAD_INPUT');
    }
  });

  it('only owner and manager; another restaurant cannot edit this dish', async () => {
    const t = makeT();
    const { w, a } = await ordered(t);
    expect(await failure(w.mutation(api.menu.upsertItem, dish()))).toBe('FORBIDDEN');
    const b = await setup(t, 'beta');
    const m2 = as(t, await addStaff(t, b.restaurantId, 'M01', 'manager'));
    expect(await failure(m2.mutation(api.menu.upsertItem, dish({ hostSlug: 'beta', itemId: a.dal })))).toBe('NOT_FOUND');
  });

  it('photos: a small PNG is kept; wrong type or too large is deleted and refused', async () => {
    const t = makeT();
    const { m, a } = await ordered(t);
    const store = (type: string, size: number) => t.run(async (ctx) => ctx.storage.store(new Blob([new Uint8Array(size)], { type })));
    const good = await store('image/png', 500);
    await m.mutation(api.menu.setImage, { hostSlug: 'alpha', itemId: a.dal, storageId: good });
    const bad = await store('text/html', 500);
    expect((await m.mutation(api.menu.setImage, { hostSlug: 'alpha', itemId: a.dal, storageId: bad })).ok).toBe(false);
    expect(await t.run(async (ctx) => ctx.storage.get(bad))).toBeNull();
    const big = await store('image/jpeg', 1_000_001);
    expect((await m.mutation(api.menu.setImage, { hostSlug: 'alpha', itemId: a.dal, storageId: big })).ok).toBe(false);
    expect(await t.run(async (ctx) => ctx.storage.get(big))).toBeNull();
    expect((await m.query(api.menu.manage, { hostSlug: 'alpha' })).items.find((i) => i.id === a.dal)?.image).toBeTruthy();
  });
});

describe('table management and QR', () => {
  it('adds the next table number with its own random QR token', async () => {
    const t = makeT();
    const { m } = await ordered(t);
    const n = await m.mutation(api.tables.add, { hostSlug: 'alpha', seats: 6 });
    expect(n).toBe(3);
    const floor = await m.query(api.tables.floor, { hostSlug: 'alpha' });
    const tokens = floor.map((x) => x.qrToken);
    expect(new Set(tokens).size).toBe(3);
    expect(tokens.every((x) => (x?.length ?? 0) >= 24)).toBe(true);
  });

  it('rotating the QR kills the old printed code but not a guest already seated', async () => {
    const t = makeT();
    const { m, a, visitToken } = await ordered(t);
    const fresh = await m.mutation(api.tables.rotateQr, { hostSlug: 'alpha', tableNumber: 1 });
    expect(fresh).not.toBe(a.qr);
    expect(await failure(t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr }))).toBe('QR_INVALID');
    expect((await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: fresh })).tableNumber).toBe(1);
    expect((await t.query(api.visits.guestView, { hostSlug: 'alpha', visitToken })).closed).toBe(false);
  });

  it('cannot switch off an occupied table; waiters cannot manage tables; other restaurants get not found', async () => {
    const t = makeT();
    const { m, w } = await ordered(t);
    expect(await failure(m.mutation(api.tables.update, { hostSlug: 'alpha', tableNumber: 1, seats: 4, active: false }))).toBe('BAD_INPUT');
    await m.mutation(api.tables.update, { hostSlug: 'alpha', tableNumber: 2, seats: 8, active: false });
    expect(await failure(w.mutation(api.tables.add, { hostSlug: 'alpha', seats: 4 }))).toBe('FORBIDDEN');
    expect(await failure(w.mutation(api.tables.rotateQr, { hostSlug: 'alpha', tableNumber: 1 }))).toBe('FORBIDDEN');
    const b = await setup(t, 'beta');
    const m2 = as(t, await addStaff(t, b.restaurantId, 'M01', 'manager'));
    expect(await failure(m2.mutation(api.tables.rotateQr, { hostSlug: 'beta', tableNumber: 9 }))).toBe('NOT_FOUND');
    expect(await failure(m.mutation(api.tables.add, { hostSlug: 'alpha', seats: 0 }))).toBe('BAD_INPUT');
  });
});
