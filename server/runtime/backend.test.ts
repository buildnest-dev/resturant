// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { embeddedDatabase, type Database } from '../db/database';
import { schemaSql, TABLES } from '../db/tables';
import { hashCode, hashSecret } from '../functions/lib/secrets';
import { createBackend } from './backend';
import { memoryBlobs } from './storage';

let lite: PGlite;
let database: Database;
let blobs: ReturnType<typeof memoryBlobs>;
let backend: ReturnType<typeof createBackend>;

beforeAll(async () => {
  lite = new PGlite();
  for (const statement of schemaSql()) await lite.exec(statement);
});
beforeEach(async () => {
  vi.useRealTimers();
  await lite.exec(`truncate ${[...Object.keys(TABLES), 'rateLimits'].map((t) => `"${t}"`).join(', ')}`);
  database = embeddedDatabase(lite);
  blobs = memoryBlobs();
  backend = createBackend({ database, blobs: () => blobs });
});

const codeOf = async (p: Promise<unknown>) => p.then(() => 'NO_ERROR', (e) => e?.data?.code ?? e.message);
const all = (table: string) => database.read((db) => db.query(table).collect());

async function seedRestaurant(autoAcceptSec: number | null = 15) {
  return database.write(async (db) => {
    const restaurantId = await db.insert('restaurants', {
      slug: 'asha', name: 'Asha', status: 'live', plan: 'test', graceDays: 7, address: 'x', timezone: 'Asia/Kolkata', createdAt: Date.now(),
      settings: {
        gstPercent: 5, pricesIncludeGst: false, serviceChargePercent: 0, roundOff: true, waiterPinDigits: 4, discountLimitPercent: 10,
        requireSeatedBeforeGuestOrder: false,
        automations: { autoAcceptSec, autoStartSec: null, autoApproveBillSec: null, autoCloseTableSec: null, lateAfterPrepFactor: 1.5, alerts: false },
      },
    });
    const categoryId = await db.insert('menuCategories', { restaurantId, name: 'Meals', sort: 1, active: true });
    const dish = await db.insert('menuItems', {
      restaurantId, categoryId, name: 'Dal', description: '', pricePaise: 15000, veg: true, allergens: [], active: true, soldOut: false,
      bestseller: false, prepMinutes: 10, sort: 1, updatedAt: Date.now(),
    });
    await db.insert('tables', { restaurantId, number: 1, seats: 4, qrToken: 'asha-qr-token-abcdefghij', active: true, status: 'free' });
    const userId = await db.insert('users', {});
    const staffDocId = await db.insert('staff', { restaurantId, userId, staffId: 'M01', name: 'Mira', role: 'manager', active: true, createdAt: Date.now() });
    await db.insert('staffCredentials', { staffDocId, failedTries: 0, pinHash: await hashSecret('482759') });
    return { restaurantId, dish };
  });
}
const managerToken = async () => (await backend.run('auth:staffPin', { slug: 'asha', staffId: 'M01', pin: '482759' })).token as string;

describe('what the network may call', () => {
  it('refuses internal, unknown and prototype names', async () => {
    for (const name of ['staffAuth:verifyPin', 'owners:invite', 'platformAuth:inviteTeam', 'seed:run', 'nope:nope', 'orders:toString', 'constructor:constructor', 'orders']) {
      expect(await codeOf(backend.run(name, {}))).toBe('NOT_FOUND');
    }
  });

  it('refuses extra fields, wrong types and ids from another table', async () => {
    const { restaurantId } = await seedRestaurant();
    const token = await managerToken();
    expect(await codeOf(backend.run('staff:me', { extra: 1 }, { token }))).toBe('BAD_INPUT');
    expect(await codeOf(backend.run('menu:list', { slug: 5 }))).toBe('BAD_INPUT');
    expect(await codeOf(backend.run('menu:setSoldOut', { hostSlug: 'asha', itemId: restaurantId, soldOut: true }, { token }))).toBe('BAD_INPUT');
  });

  it('a signed-out token stops working', async () => {
    await seedRestaurant();
    const token = await managerToken();
    expect(await backend.run('staff:me', {}, { token })).toMatchObject({ staffId: 'M01' });
    await backend.run('auth:signOut', {}, { token });
    expect(await backend.run('staff:me', {}, { token })).toBeNull();
    expect(await backend.run('staff:me', {}, { token: 'made-up-token-made-up-token' })).toBeNull();
  });
});

describe('invites and password reset', () => {
  it('team member sets a password from the invite, then signs in', async () => {
    const invite = await backend.run('platformAuth:inviteTeam', { email: 'T@Example.com', name: 'Tee' }, {}, { internal: true });
    const args = { email: 't@example.com', password: 'team-pass-123' };
    expect((await backend.run('auth:teamSetup', { ...args, code: 'WRONGCODE' })).ok).toBe(false);
    const done = await backend.run('auth:teamSetup', { ...args, code: invite.setupCode });
    expect(done.ok).toBe(true);
    expect(await backend.run('platformAuth:me', {}, { token: done.token })).toMatchObject({ email: 't@example.com', approved: false });
    expect((await backend.run('auth:teamSetup', { ...args, code: invite.setupCode })).ok).toBe(false); // used up
    expect((await backend.run('auth:password', args)).ok).toBe(true);
  });

  it('owner sets a password from the invite', async () => {
    await seedRestaurant();
    const invite = await backend.run('owners:invite', { slug: 'asha', email: 'o@example.com', name: 'Owner' }, {}, { internal: true });
    const done = await backend.run('auth:ownerSetup', { slug: 'asha', email: 'o@example.com', code: invite.setupCode, password: 'owner-pass-123' });
    expect(done.ok).toBe(true);
    expect(await backend.run('staff:me', {}, { token: done.token })).toMatchObject({ role: 'owner', restaurantSlug: 'asha' });
  });

  it('an owner gets a reset link for their own address, and every send is logged', async () => {
    await seedRestaurant();
    const invite = await backend.run('owners:invite', { slug: 'asha', email: 'o@example.com', name: 'Owner' }, {}, { internal: true });
    await backend.run('auth:ownerSetup', { slug: 'asha', email: 'o@example.com', code: invite.setupCode, password: 'owner-pass-123' });
    const sent: string[] = [];
    vi.stubEnv('BREVO_API_KEY', 'k');
    vi.stubEnv('BREVO_SENDER_EMAIL', 'from@example.com');
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body).htmlContent);
      return new Response('', { status: 500 });
    });
    try {
      expect(await backend.run('auth:requestReset', { email: 'o@example.com' })).toEqual({ ok: true });
      await backend.runDueJobs(); // the provider refuses: logged, not thrown
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
    expect(sent.some((html) => html.includes('https://asha.restaurant.zaqsa.com/reset-password?email=o%40example.com'))).toBe(true);
    const log = await all('outbox');
    expect(log.some((r: any) => r.subject === 'Reset your ZAQSA password' && r.status === 'failed')).toBe(true);
    expect(JSON.stringify(log)).not.toContain('code=');
  });

  it('reset answers the same for unknown e-mails; the right code changes the password once', async () => {
    const invite = await backend.run('platformAuth:inviteTeam', { email: 't@example.com', name: 'Tee' }, {}, { internal: true });
    const first = await backend.run('auth:teamSetup', { email: 't@example.com', code: invite.setupCode, password: 'team-pass-123' });
    expect(await backend.run('auth:requestReset', { email: 'nobody@example.com' })).toEqual({ ok: true });
    expect(await all('authResetCodes')).toHaveLength(0);
    expect(await backend.run('auth:requestReset', { email: 't@example.com' })).toEqual({ ok: true });
    // The code only goes out by e-mail, so the test plants one it knows.
    await database.write(async (db) => {
      const row = (await db.query('authResetCodes').first())!;
      await db.patch(row._id, { codeHash: await hashCode('t@example.com', 'ABCD2345') });
    });
    const next = { email: 't@example.com', password: 'fresh-pass-456' };
    expect((await backend.run('auth:reset', { ...next, code: 'ZZZZ9999' })).ok).toBe(false);
    expect((await backend.run('auth:reset', { ...next, code: 'abcd2345' })).ok).toBe(true);
    expect((await backend.run('auth:reset', { ...next, code: 'ABCD2345' })).ok).toBe(false);
    expect((await backend.run('auth:password', { email: 't@example.com', password: 'team-pass-123' })).ok).toBe(false);
    expect(await backend.run('platformAuth:me', {}, { token: first.token })).toBeNull(); // old session ended
  });
});

describe('timers', () => {
  it('runs a due job once, and only when it is due', async () => {
    const { dish } = await seedRestaurant(15);
    const { visitToken } = await backend.run('visits:open', { hostSlug: 'asha', qrToken: 'asha-qr-token-abcdefghij' });
    await backend.run('orders:placeGuest', { hostSlug: 'asha', visitToken, lines: [{ menuItemId: dish, qty: 1 }] });
    expect(await backend.runDueJobs()).toBe(0);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 16_000);
    expect(await backend.runDueJobs()).toBe(1);
    expect((await all('orders'))[0].status).toBe('accepted');
    expect(await backend.runDueJobs()).toBe(0);
    expect(await all('jobs')).toHaveLength(0);
  });
});

describe('dish photos', () => {
  it('a ticket uploads once; replacing a photo removes the old file', async () => {
    const { dish } = await seedRestaurant();
    const token = await managerToken();
    const bytes = new Uint8Array(100);
    const send = async () => {
      const url = await backend.run('menu:generateUploadUrl', { hostSlug: 'asha' }, { token });
      const ticket = new URL(url, 'http://x').searchParams.get('ticket')!;
      const storageId = await backend.upload(ticket, bytes, 'image/png');
      expect(await codeOf(backend.upload(ticket, bytes, 'image/png'))).toBe('FORBIDDEN');
      expect((await backend.run('menu:setImage', { hostSlug: 'asha', itemId: dish, storageId }, { token })).ok).toBe(true);
    };
    await send();
    const firstKey = [...blobs.objects.keys()][0];
    await send();
    await backend.runDueJobs();
    expect(blobs.objects.size).toBe(1);
    expect(blobs.objects.has(firstKey)).toBe(false);
    const menu = await backend.run('menu:list', { slug: 'asha' });
    expect(menu[0].image).toBe(`memory://${[...blobs.objects.keys()][0]}`);
  });
});
