// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createTestBackend } from '../testing';
import { api } from '../runtime/api';
import type { Id } from '../types';
import { receiptRows } from '../../src/lib/saveBill';

const t = () => createTestBackend();
const failure = (p: Promise<unknown>) => p.then(() => 'NO_ERROR', (e) => e?.data?.code ?? e.message);
const slug = { hostSlug: 'asha' };

async function setup() {
  const b = t();
  const made = await b.run(async (ctx) => {
    const restaurantId = await ctx.db.insert('restaurants', {
      slug: 'asha', name: 'Asha', status: 'live', plan: 'test', graceDays: 7, address: 'x', timezone: 'Asia/Kolkata', createdAt: Date.now(),
      settings: {
        gstPercent: 5, pricesIncludeGst: false, serviceChargePercent: 0, roundOff: true, waiterPinDigits: 4, discountLimitPercent: 10,
        requireSeatedBeforeGuestOrder: false,
        automations: { autoAcceptSec: null, autoStartSec: null, autoApproveBillSec: null, autoCloseTableSec: null, lateAfterPrepFactor: 1.5, alerts: false },
      },
    });
    const categoryId = await ctx.db.insert('menuCategories', { restaurantId, name: 'Meals', sort: 1, active: true });
    const dish = await ctx.db.insert('menuItems', {
      restaurantId, categoryId, name: 'Aloo Paratha', description: '', pricePaise: 8000, veg: true, allergens: [], active: true, soldOut: false,
      bestseller: false, prepMinutes: 10, sort: 1, updatedAt: Date.now(),
    });
    await ctx.db.insert('tables', { restaurantId, number: 1, seats: 4, qrToken: 'asha-qr-token-abcdefghij', active: true, status: 'free' });
    const person = async (staffId: string, role: 'kitchen' | 'waiter') => {
      const userId = await ctx.db.insert('users', { name: staffId });
      await ctx.db.insert('staff', { restaurantId, userId, staffId, name: staffId, role, active: true, createdAt: Date.now() });
      const sessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 3_600_000 });
      return `${userId}|${sessionId}`;
    };
    return { restaurantId, dish, chef: await person('K01', 'kitchen'), waiter: await person('W01', 'waiter') };
  });
  return { b, dish: made.dish, chef: b.withIdentity({ subject: made.chef }), waiter: b.withIdentity({ subject: made.waiter }) };
}

describe('kitchen stock', () => {
  it('cooking takes ingredients out, and a finished one takes the dish off the menu until it is bought', async () => {
    const { b, dish, chef, waiter } = await setup();
    const potato = (await chef.mutation(api.stock.save, { ...slug, name: 'Potato', unit: 'kg', qty: 0.5, lowAt: 0.2, fullAt: 5 })) as Id<'stock'>;
    await chef.mutation(api.stock.setUse, { ...slug, stockId: potato, dishId: dish, qty: 0.2 });
    const order = async () => {
      const { visitToken } = await b.mutation(api.visits.open, { ...slug, qrToken: 'asha-qr-token-abcdefghij' });
      return b.mutation(api.orders.placeGuest, { ...slug, visitToken, lines: [{ menuItemId: dish, qty: 2 }] });
    };
    const first = await order();
    const get = async () => (await chef.query(api.stock.list, slug)).items[0];
    expect((await get()).qty).toBe(0.5); // ordering alone uses nothing
    const orderId = ((await chef.query(api.orders.kitchenQueue, slug))[0] as { id: Id<'orders'> }).id;
    void first;
    await chef.mutation(api.orders.setStatus, { ...slug, orderId, to: 'accepted' });
    await chef.mutation(api.orders.setStatus, { ...slug, orderId, to: 'preparing' });
    expect(await get()).toMatchObject({ qty: 0.1, status: 'low', toBuy: 4.9 });

    await chef.mutation(api.stock.mark, { ...slug, stockId: potato, to: 'finished' });
    expect(await get()).toMatchObject({ qty: 0, status: 'finished', toBuy: 5 });
    expect((await b.query(api.menu.list, { slug: 'asha' }))![0].soldOut).toBe(true);
    expect(await failure(waiter.mutation(api.orders.placeStaff, { ...slug, tableNumber: 1, lines: [{ menuItemId: dish, qty: 1 }] }))).toBe('ITEM_UNAVAILABLE');
    expect(await failure(chef.mutation(api.stock.mark, { ...slug, stockId: potato, to: 'ok' }))).toBe('BAD_INPUT');

    await chef.mutation(api.stock.bought, { ...slug, stockId: potato, qty: 5 });
    expect(await get()).toMatchObject({ qty: 5, status: 'ok' });
    expect((await b.query(api.menu.list, { slug: 'asha' }))![0].soldOut).toBe(false);
    expect(await failure(waiter.query(api.stock.list, slug))).toBe('FORBIDDEN');
  });

  it('an item nobody counts is marked and cleared by hand', async () => {
    const { chef } = await setup();
    const garlic = (await chef.mutation(api.stock.save, { ...slug, name: 'Garlic', unit: 'kg' })) as Id<'stock'>;
    expect(await failure(chef.mutation(api.stock.save, { ...slug, name: 'garlic', unit: 'kg' }))).toBe('BAD_INPUT');
    await chef.mutation(api.stock.mark, { ...slug, stockId: garlic, to: 'finished' });
    expect((await chef.query(api.stock.list, slug)).items[0].status).toBe('finished');
    await chef.mutation(api.stock.bought, { ...slug, stockId: garlic });
    expect((await chef.query(api.stock.list, slug)).items[0]).toMatchObject({ status: 'ok' });
    expect((await chef.query(api.stock.list, slug)).items[0].qty).toBeUndefined();
  });
});

describe('the guest copy of the bill', () => {
  const bill = {
    name: 'Asha', address: 'x', tableNumber: 1, lines: [{ name: 'Dal', qty: 2, unitPaise: 15000 }], subtotalPaise: 30000, discountPaise: 0,
    serviceChargePaise: 0, cgstPaise: 750, sgstPaise: 750, roundOffPaise: 0, totalPaise: 31500, splitCount: 2, sharesPaise: [15750, 15750],
  };
  it('says it is not an invoice until paid, then carries the invoice number', () => {
    const text = (r: typeof bill & { invoiceNo?: string }) => receiptRows(r, 0).map((x) => `${x.left} ${x.right ?? ''}`).join('\n');
    expect(text(bill)).toContain('not an invoice');
    expect(text(bill)).toContain('each up to ₹157.50');
    expect(text({ ...bill, invoiceNo: 'INV-1' })).toContain('Invoice INV-1');
    expect(text(bill)).toContain('Total ₹315.00');
  });
});
