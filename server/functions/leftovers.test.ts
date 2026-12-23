// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createTestBackend } from '../testing';
import { api, internal } from '../runtime/api';

/** The demo restaurant, with one signed-in person per role. */
async function setup() {
  const t = createTestBackend();
  await t.mutation(internal.seed.demoKitchen, {});
  const who = await t.run(async (ctx) => {
    const rows = await ctx.db.query('staff').collect();
    const out: Record<string, string> = {};
    for (const s of rows) {
      const userId = s.userId!;
      const sessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 3_600_000 });
      out[s.role] = `${userId}|${sessionId}`;
    }
    return out;
  });
  const as = (role: string) => t.withIdentity({ subject: who[role] });
  const hostSlug = 'demo-kitchen';
  const menu = (await as('manager').query(api.menu.listAll, { hostSlug }))!;
  const dish = menu.find((i) => !i.soldOut)!.id;
  return { t, as, hostSlug, lines: [{ menuItemId: dish, qty: 2 }] };
}
const code = (p: Promise<unknown>) => p.then(() => 'NO_ERROR', (e) => (e as { data?: { code?: string } }).data?.code ?? String(e));

describe('closing a table', () => {
  it('takes a ready order off the screens even if nobody marked it served', async () => {
    const { as, hostSlug, lines } = await setup();
    await as('waiter').mutation(api.orders.placeStaff, { hostSlug, tableNumber: 1, lines });
    const orderId = (await as('kitchen').query(api.orders.kitchenQueue, { hostSlug }))[0].id;
    for (const to of ['accepted', 'preparing', 'ready'] as const) await as('kitchen').mutation(api.orders.setStatus, { hostSlug, orderId, to });
    await as('cashier').mutation(api.bills.approve, { hostSlug, tableNumber: 1 });
    const bill = (await as('cashier').query(api.bills.active, { hostSlug }))[0];
    await as('cashier').mutation(api.payments.record, { hostSlug, tableNumber: 1, method: 'cash', amountPaise: bill.totalPaise });
    await as('cashier').mutation(api.tables.close, { hostSlug, tableNumber: 1 });
    expect(await as('cashier').query(api.orders.live, { hostSlug })).toEqual([]);
    expect(await as('kitchen').query(api.orders.kitchenQueue, { hostSlug })).toEqual([]);
    const paid = await as('cashier').query(api.bills.paidToday, { hostSlug });
    expect(paid).toMatchObject([{ tableNumber: 1, totalPaise: bill.totalPaise }]);
  });
});

describe('delivery orders', () => {
  it('are typed in by the cashier, cooked by the kitchen and handed over, away from table bills', async () => {
    const { as, hostSlug, lines } = await setup();
    await as('cashier').mutation(api.orders.enterDelivery, { hostSlug, channel: 'zomato', reference: '#881', lines });
    const [order] = await as('cashier').query(api.orders.delivery, { hostSlug });
    expect(order).toMatchObject({ label: 'Zomato #881', channel: 'zomato', status: 'received' });
    expect(await as('cashier').query(api.orders.live, { hostSlug })).toEqual([]);
    expect(await as('cashier').query(api.bills.active, { hostSlug })).toEqual([]);
    expect(await code(as('cashier').mutation(api.orders.setStatus, { hostSlug, orderId: order.id, to: 'accepted' }))).toBe('FORBIDDEN');
    for (const to of ['accepted', 'preparing', 'ready'] as const) await as('kitchen').mutation(api.orders.setStatus, { hostSlug, orderId: order.id, to });
    await as('cashier').mutation(api.orders.setStatus, { hostSlug, orderId: order.id, to: 'served' });
    expect((await as('cashier').query(api.orders.delivery, { hostSlug }))[0].status).toBe('served');
  });

  it('cannot carry a phone number, and waiters cannot enter them', async () => {
    const { as, hostSlug, lines } = await setup();
    const args = { hostSlug, channel: 'direct' as const, reference: '9876543210', lines };
    expect(await code(as('cashier').mutation(api.orders.enterDelivery, args))).toBe('BAD_INPUT');
    expect(await code(as('waiter').mutation(api.orders.enterDelivery, { ...args, reference: '12' }))).toBe('FORBIDDEN');
  });
});

describe('kitchen screen pairing', () => {
  it('sees only the kitchen queue, works once, and stops when removed', async () => {
    const { t, as, hostSlug, lines } = await setup();
    const made = await as('manager').mutation(api.devices.createPairingCode, { hostSlug, label: 'Pass screen' });
    expect(await t.mutation(internal.devices.claim, { slug: hostSlug, code: 'WRONG000' })).toBeNull();
    const userId = await t.mutation(internal.devices.claim, { slug: hostSlug, code: made.code });
    expect(userId).not.toBeNull();
    expect(await t.mutation(internal.devices.claim, { slug: hostSlug, code: made.code })).toBeNull();
    const sessionId = await t.run((ctx) => ctx.db.insert('authSessions', { userId: userId!, expirationTime: Date.now() + 3_600_000 }));
    const screen = t.withIdentity({ subject: `${userId}|${sessionId}` });

    await as('waiter').mutation(api.orders.placeStaff, { hostSlug, tableNumber: 2, lines });
    const [order] = await screen.query(api.orders.kitchenQueue, { hostSlug });
    await screen.mutation(api.orders.setStatus, { hostSlug, orderId: order.id, to: 'accepted' });
    expect(await screen.query(api.staff.me, {})).toMatchObject({ device: true, role: 'kitchen' });
    expect(await code(screen.query(api.bills.active, { hostSlug }))).toBe('NOT_SIGNED_IN');
    expect(await code(screen.query(api.menu.listAll, { hostSlug }))).toBe('NOT_SIGNED_IN');

    const [device] = await as('manager').query(api.devices.list, { hostSlug });
    await as('manager').mutation(api.devices.revoke, { hostSlug, id: device.id });
    expect(await code(screen.query(api.orders.kitchenQueue, { hostSlug }))).toBe('NOT_SIGNED_IN');
  });
});
