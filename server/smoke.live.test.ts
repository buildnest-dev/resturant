// @vitest-environment node
/**
 * End-to-end on the real Neon dev branch and bucket, through a running server.
 * Skipped unless SMOKE_URL is set:  npm run build && npm start, then  npm run smoke
 */
import { afterAll, describe, expect, it } from 'vitest';
import { postgresDatabase } from './db/database';
import { hashSecret, randomToken } from './functions/lib/secrets';

const base = process.env.SMOKE_URL;

describe.skipIf(!base)('smoke: running server on Neon', () => {
  if (process.env.NEON_BRANCH === 'production') throw new Error('Never run the smoke test on production.');
  const database = base ? postgresDatabase(process.env.DATABASE_URL!) : null!;
  const slug = `smoke-${Date.now()}`;
  const made: string[] = [];

  afterAll(async () => {
    await database.write(async (_db, sql) => {
      for (const table of new Set(made.map((id) => id.slice(0, id.lastIndexOf('_'))))) {
        await sql.query(`delete from "${table}" where id = any($1)`, [made]);
      }
      const rid = JSON.stringify(made[0]);
      for (const table of ['orders', 'orderItems', 'visits', 'guestTokens', 'kotCounters', 'auditLog']) {
        await sql.query(`delete from "${table}" where doc->'restaurantId' = $1::text::jsonb`, [rid]);
      }
      await sql.query(`delete from "authSessions" where doc->'userId' = $1::text::jsonb`, [JSON.stringify(made[1])]);
      await sql.query(`delete from jobs`);
    });
    await database.end();
  });

  const rpc = async (name: string, args: object, token?: string) => {
    const res = await fetch(`${base}/api/rpc`, { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify({ name, args }) });
    return { status: res.status, ...(await res.json()) };
  };

  it('signs in, orders, auto-accepts on time and serves an uploaded photo', async () => {
    let dish = '';
    await database.write(async (db) => {
      made.length = 0;
      const keep = async (table: string, row: Record<string, unknown>) => {
        const id = await db.insert(table, row);
        made.push(id);
        return id;
      };
      const restaurantId = await keep('restaurants', {
        slug, name: 'Smoke', status: 'live', plan: 'test', graceDays: 7, address: 'x', timezone: 'Asia/Kolkata', createdAt: Date.now(),
        settings: {
          gstPercent: 5, pricesIncludeGst: false, serviceChargePercent: 0, roundOff: true, waiterPinDigits: 4, discountLimitPercent: 10,
          requireSeatedBeforeGuestOrder: false,
          automations: { autoAcceptSec: 3, autoStartSec: null, autoApproveBillSec: null, autoCloseTableSec: null, lateAfterPrepFactor: 1.5, alerts: false },
        },
      });
      const userId = await keep('users', {});
      const categoryId = await keep('menuCategories', { restaurantId, name: 'Meals', sort: 1, active: true });
      dish = await keep('menuItems', {
        restaurantId, categoryId, name: 'Dal', description: '', pricePaise: 15000, veg: true, allergens: [], active: true, soldOut: false,
        bestseller: false, prepMinutes: 10, sort: 1, updatedAt: Date.now(),
      });
      await keep('tables', { restaurantId, number: 1, seats: 4, qrToken: `${slug}-${randomToken(8)}`, active: true, status: 'free' });
      const staffDocId = await keep('staff', { restaurantId, userId, staffId: 'M01', name: 'Mira', role: 'manager', active: true, createdAt: Date.now() });
      await keep('staffCredentials', { staffDocId, failedTries: 0, pinHash: await hashSecret('482759') });
    });
    const table = await database.read((db) => db.get(made[4]));

    const signIn = await rpc('auth:staffPin', { slug, staffId: 'M01', pin: '482759' });
    expect(signIn.value.ok).toBe(true);
    const token = signIn.value.token as string;
    expect((await rpc('staffAuth:verifyPin', { slug, staffId: 'M01', pin: '482759' })).error.code).toBe('NOT_FOUND');

    const open = await rpc('visits:open', { hostSlug: slug, qrToken: table!.qrToken });
    const order = await rpc('orders:placeGuest', { hostSlug: slug, visitToken: open.value.visitToken, lines: [{ menuItemId: dish, qty: 2 }] });
    expect(order.value.subtotalPaise).toBe(30000);
    await new Promise((r) => setTimeout(r, 3500));
    const live = await rpc('orders:live', { hostSlug: slug }, token);
    expect(live.value[0].status).toBe('accepted');

    const ticket = await rpc('menu:generateUploadUrl', { hostSlug: slug }, token);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpH+QAAAABJRU5ErkJggg==', 'base64');
    const up = await (await fetch(`${base}${ticket.value}`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: png })).json();
    expect(up.storageId).toBeTruthy();
    made.push(up.storageId);
    const file = await database.read((db) => db.get(up.storageId));
    expect((await rpc('menu:setImage', { hostSlug: slug, itemId: dish, storageId: up.storageId }, token)).value.ok).toBe(true);
    const image = (await rpc('menu:list', { slug })).value[0].image as string;
    const shown = await fetch(image); // no credentials: what a guest's phone does
    expect(shown.status).toBe(200);
    expect(shown.headers.get('content-type')).toBe('image/png');

    const { neonBlobs } = await import('./runtime/storage');
    await neonBlobs().delete(file!.key);
  }, 60_000);
});
