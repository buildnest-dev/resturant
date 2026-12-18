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

async function addStaff(t: T, restaurantId: Id<'restaurants'>, staffId: string, role: 'owner' | 'manager' | 'cashier' | 'kitchen' | 'waiter') {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', { name: staffId });
    const id = await ctx.db.insert('staff', { restaurantId, userId, staffId, name: `${staffId} Test`, role, active: true, createdAt: Date.now() });
    await ctx.db.insert('staffCredentials', { staffDocId: id, failedTries: 0, pinHash: await hashSecret('2468') });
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

describe('guest opens a table', () => {
  it('gets a token for the right QR and address; wrong QR, wrong address and non-live all look the same', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    await setup(t, 'beta');
    const ok = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    expect(ok.tableNumber).toBe(1);
    expect(ok.visitToken.length).toBeGreaterThan(20);
    expect(await failure(t.mutation(api.visits.open, { hostSlug: 'beta', qrToken: a.qr }))).toBe('QR_INVALID');
    expect(await failure(t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: 'nope-nope-nope-nope-nope' }))).toBe('QR_INVALID');
    await t.run(async (ctx) => ctx.db.patch(a.restaurantId, { status: 'suspended' }));
    expect(await failure(t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr }))).toBe('QR_INVALID');
  });

  it('two phones at one table share a visit; each has its own token', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const p1 = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    const p2 = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    expect(p1.visitToken).not.toBe(p2.visitToken);
    await t.mutation(api.orders.placeGuest, { hostSlug: 'alpha', visitToken: p1.visitToken, lines: [{ menuItemId: a.dal, qty: 1 }] });
    const view = await guestOpen(t, { hostSlug: 'alpha', visitToken: p2.visitToken });
    expect(view.orders.length).toBe(1);
  });

  it('with seat-first on, a guest cannot open a free table but can once a waiter seats it', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha', true);
    const w = await addStaff(t, a.restaurantId, 'W01', 'waiter');
    expect(await failure(t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr }))).toBe('WAIT_FOR_WAITER');
    await as(t, w).mutation(api.tables.seat, { hostSlug: 'alpha', tableNumber: 1, nickname: 'Asha' });
    const ok = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    expect(ok.visitToken.length).toBeGreaterThan(20);
  });
});

describe('phones at one table', () => {
  it('the 21st scan replaces the oldest phone instead of locking the table', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const first = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    for (let i = 0; i < 20; i++) await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    expect(await failure(guestOpen(t, { hostSlug: 'alpha', visitToken: first.visitToken }))).toBe('NOT_SIGNED_IN');
    const last = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    expect((await guestOpen(t, { hostSlug: 'alpha', visitToken: last.visitToken })).tableNumber).toBe(1);
  });
});

describe('placing orders', () => {
  it('prices from the menu and ignores anything the browser might claim', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const { visitToken } = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    const r = await t.mutation(api.orders.placeGuest, {
      hostSlug: 'alpha', visitToken,
      lines: [{ menuItemId: a.dal, qty: 2 }, { menuItemId: a.naan, qty: 3, note: 'extra butter' }],
    });
    expect(r.subtotalPaise).toBe(2 * 15000 + 3 * 5000);
    expect(r.kotNumber).toBe(1);
  });

  it('refuses bad quantity, empty orders, sold-out dishes and dishes from another restaurant', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const b = await setup(t, 'beta');
    const { visitToken } = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    const place = (lines: { menuItemId: Id<'menuItems'>; qty: number }[]) =>
      t.mutation(api.orders.placeGuest, { hostSlug: 'alpha', visitToken, lines });
    expect(await failure(place([{ menuItemId: a.dal, qty: 0 }]))).toBe('BAD_INPUT');
    expect(await failure(place([{ menuItemId: a.dal, qty: 21 }]))).toBe('BAD_INPUT');
    expect(await failure(place([{ menuItemId: a.dal, qty: 1.5 }]))).toBe('BAD_INPUT');
    expect(await failure(place([]))).toBe('BAD_INPUT');
    expect(await failure(place([{ menuItemId: a.gone, qty: 1 }]))).toBe('ITEM_UNAVAILABLE');
    expect(await failure(place([{ menuItemId: b.dal, qty: 1 }]))).toBe('NOT_FOUND');
  });

  it('rate-limits a guest who orders again within seconds', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const { visitToken } = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    const lines = [{ menuItemId: a.dal, qty: 1 }];
    await t.mutation(api.orders.placeGuest, { hostSlug: 'alpha', visitToken, lines });
    expect(await failure(t.mutation(api.orders.placeGuest, { hostSlug: 'alpha', visitToken, lines }))).toBe('RATE_LIMITED');
  });

  it('a visit token from one restaurant is useless at another address', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    await setup(t, 'beta');
    const { visitToken } = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    expect(await failure(guestOpen(t, { hostSlug: 'beta', visitToken }))).toBe('NOT_SIGNED_IN');
    expect(await failure(t.mutation(api.orders.placeGuest, { hostSlug: 'beta', visitToken, lines: [{ menuItemId: a.dal, qty: 1 }] }))).toBe('NOT_SIGNED_IN');
  });

  it('a guest sees only their own table', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const one = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    const two = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr2 });
    await t.mutation(api.orders.placeGuest, { hostSlug: 'alpha', visitToken: one.visitToken, lines: [{ menuItemId: a.dal, qty: 1 }] });
    const v2 = await guestOpen(t, { hostSlug: 'alpha', visitToken: two.visitToken });
    expect(v2.orders.length).toBe(0);
    expect(v2.tableNumber).toBe(2);
  });

  it('KOT numbers count up per restaurant', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const w = await addStaff(t, a.restaurantId, 'W01', 'waiter');
    const me = as(t, w);
    const x = await me.mutation(api.orders.placeStaff, { hostSlug: 'alpha', tableNumber: 1, lines: [{ menuItemId: a.dal, qty: 1 }] });
    const y = await me.mutation(api.orders.placeStaff, { hostSlug: 'alpha', tableNumber: 2, lines: [{ menuItemId: a.naan, qty: 1 }] });
    expect([x.kotNumber, y.kotNumber]).toEqual([1, 2]);
  });
});

describe('kitchen flow', () => {
  async function ordered() {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const k = await addStaff(t, a.restaurantId, 'K01', 'kitchen');
    const w = await addStaff(t, a.restaurantId, 'W01', 'waiter');
    const c = await addStaff(t, a.restaurantId, 'C01', 'cashier');
    const { visitToken } = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    await t.mutation(api.orders.placeGuest, { hostSlug: 'alpha', visitToken, lines: [{ menuItemId: a.dal, qty: 1 }] });
    const queue = await as(t, k).query(api.orders.kitchenQueue, { hostSlug: 'alpha' });
    return { t, a, k, w, c, visitToken, orderId: queue[0].id as Id<'orders'>, queue };
  }

  it('the kitchen sees the order, moves it one step at a time, and the guest sees each step', async () => {
    const { t, k, visitToken, orderId, queue } = await ordered();
    expect(queue.length).toBe(1);
    expect(queue[0].tableNumber).toBe(1);
    const kitchen = as(t, k);
    expect(await failure(kitchen.mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId, to: 'ready' }))).toBe('BAD_INPUT');
    for (const to of ['accepted', 'preparing', 'ready'] as const) {
      await kitchen.mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId, to });
      const view = await guestOpen(t, { hostSlug: 'alpha', visitToken });
      expect(view.orders[0].status).toBe(to);
    }
  });

  it('only a waiter or above may mark served; a waiter cannot cook; a cashier cannot touch kitchen status', async () => {
    const { t, k, w, c, orderId } = await ordered();
    const kitchen = as(t, k);
    for (const to of ['accepted', 'preparing', 'ready'] as const) await kitchen.mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId, to });
    expect(await failure(as(t, c).mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId, to: 'served' }))).toBe('FORBIDDEN');
    await as(t, w).mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId, to: 'served' });
  });

  it('a waiter cannot start cooking', async () => {
    const { t, w, orderId } = await ordered();
    expect(await failure(as(t, w).mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId, to: 'accepted' }))).toBe('FORBIDDEN');
  });

  it('kitchen queue is for kitchen, manager and owner only', async () => {
    const { t, w, c } = await ordered();
    expect(await failure(as(t, w).query(api.orders.kitchenQueue, { hostSlug: 'alpha' }))).toBe('FORBIDDEN');
    expect(await failure(as(t, c).query(api.orders.kitchenQueue, { hostSlug: 'alpha' }))).toBe('FORBIDDEN');
  });

  it("another restaurant's kitchen cannot see or change this order", async () => {
    const { t, orderId } = await ordered();
    const b = await setup(t, 'beta');
    const k2 = await addStaff(t, b.restaurantId, 'K01', 'kitchen');
    expect((await as(t, k2).query(api.orders.kitchenQueue, { hostSlug: 'beta' })).length).toBe(0);
    expect(await failure(as(t, k2).mutation(api.orders.setStatus, { hostSlug: 'beta', orderId, to: 'accepted' }))).toBe('NOT_FOUND');
  });

  it('a declined order leaves the queue and can be declined only before it is accepted', async () => {
    const { t, k, orderId } = await ordered();
    const kitchen = as(t, k);
    await kitchen.mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId, to: 'declined', reason: 'Out of dal' });
    expect((await kitchen.query(api.orders.kitchenQueue, { hostSlug: 'alpha' })).length).toBe(0);
    expect(await failure(kitchen.mutation(api.orders.setStatus, { hostSlug: 'alpha', orderId, to: 'accepted' }))).toBe('BAD_INPUT');
  });
});

describe('requests, chat and the floor', () => {
  it('guest requests reach waiters; chat goes both ways; staff show by first name only', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const w = await addStaff(t, a.restaurantId, 'W01', 'waiter');
    const { visitToken } = await t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr });
    await t.mutation(api.requests.create, { hostSlug: 'alpha', visitToken, label: 'Water please' });
    const waiter = as(t, w);
    const reqs = await waiter.query(api.requests.list, { hostSlug: 'alpha' });
    expect(reqs.map((r) => [r.tableNumber, r.label])).toEqual([[1, 'Water please']]);
    await waiter.mutation(api.requests.setStatus, { hostSlug: 'alpha', requestId: reqs[0].id, to: 'resolved' });
    expect((await waiter.query(api.requests.list, { hostSlug: 'alpha' })).length).toBe(0);

    await t.mutation(api.chat.sendGuest, { hostSlug: 'alpha', visitToken, text: 'Hello' });
    await waiter.mutation(api.chat.sendStaff, { hostSlug: 'alpha', tableNumber: 1, text: 'On my way' });
    const view = await guestOpen(t, { hostSlug: 'alpha', visitToken });
    expect(view.messages.map((m) => [m.sender, m.senderName, m.text])).toEqual([
      ['guest', 'You', 'Hello'],
      ['staff', 'W01', 'On my way'],
    ]);
  });

  it('the floor shows QR tokens to a manager but never to a waiter', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const m = await addStaff(t, a.restaurantId, 'M01', 'manager');
    const w = await addStaff(t, a.restaurantId, 'W01', 'waiter');
    const asManager = await as(t, m).query(api.tables.floor, { hostSlug: 'alpha' });
    const asWaiter = await as(t, w).query(api.tables.floor, { hostSlug: 'alpha' });
    expect(asManager[0].qrToken).toBe(a.qr);
    expect(asWaiter[0].qrToken).toBeUndefined();
  });

  it('a staff member cannot message a table nobody is seated at', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const w = await addStaff(t, a.restaurantId, 'W01', 'waiter');
    expect(await failure(as(t, w).mutation(api.chat.sendStaff, { hostSlug: 'alpha', tableNumber: 2, text: 'hi' }))).toBe('NOT_FOUND');
  });

  it('menu: public list shows sold-out dishes as sold out; only kitchen/manager can flip it', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const w = await addStaff(t, a.restaurantId, 'W01', 'waiter');
    const k = await addStaff(t, a.restaurantId, 'K01', 'kitchen');
    const list = await t.query(api.menu.list, { slug: 'alpha' });
    expect(list?.find((i) => i.name === 'Gone')?.soldOut).toBe(true);
    expect(await failure(as(t, w).mutation(api.menu.setSoldOut, { hostSlug: 'alpha', itemId: a.dal, soldOut: true }))).toBe('FORBIDDEN');
    await as(t, k).mutation(api.menu.setSoldOut, { hostSlug: 'alpha', itemId: a.dal, soldOut: true });
    expect((await t.query(api.menu.list, { slug: 'alpha' }))?.find((i) => i.name === 'Dal')?.soldOut).toBe(true);
    expect(await t.query(api.menu.list, { slug: 'nope' })).toBeNull();
  });
});
