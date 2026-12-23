// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { beforeEach, describe, expect, test } from 'vitest';
import { hashSecret } from './functions/lib/secrets.ts';
import { findSession, endSession, SESSION_MS } from './auth/sessions.ts';
import { setPassword, signInWithPassword } from './auth/signIn.ts';
import { createBackend } from './runtime/backend';
import { memoryBlobs } from './runtime/storage';
import { embeddedDatabase, type Database } from './db/database.ts';
import { schemaSql } from './db/tables.ts';
import { limit, LIMITS } from './ratelimit.ts';

let database: Database;

beforeEach(async () => {
  const lite = new PGlite();
  for (const statement of schemaSql()) await lite.exec(statement);
  database = embeddedDatabase(lite);
});

describe('database', () => {
  test('insert, get, patch (undefined removes a field), delete', async () => {
    await database.write(async (db) => {
      const id = await db.insert('visits', { restaurantId: 'r1', tableId: 't1', splitCount: 1, closedAt: undefined });
      expect(await db.get(id)).toMatchObject({ _id: id, splitCount: 1 });
      await db.patch(id, { closedAt: 5 });
      expect((await db.get(id))!.closedAt).toBe(5);
      await db.patch(id, { closedAt: undefined });
      expect(await db.get(id)).not.toHaveProperty('closedAt');
      await db.delete(id);
      expect(await db.get(id)).toBeNull();
      expect(await db.get('nonsense')).toBeNull();
    });
  });

  test('eq(undefined) finds the open visit; ranges, order and take work', async () => {
    await database.write(async (db) => {
      await db.insert('visits', { restaurantId: 'r1', tableId: 't1', closedAt: 9 });
      const open = await db.insert('visits', { restaurantId: 'r1', tableId: 't1' });
      await db.insert('visits', { restaurantId: 'r2', tableId: 't1' });
      const found = await db
        .query('visits')
        .withIndex('by_restaurant_table_open', (q) => q.eq('restaurantId', 'r1').eq('tableId', 't1').eq('closedAt', undefined))
        .collect();
      expect(found.map((v) => v._id)).toEqual([open]);

      for (const createdAt of [30, 10, 20]) await db.insert('orders', { restaurantId: 'r1', createdAt });
      const range = await db
        .query('orders')
        .withIndex('by_restaurant_created', (q) => q.eq('restaurantId', 'r1').gte('createdAt', 10).lt('createdAt', 30))
        .order('desc')
        .collect();
      expect(range.map((o) => o.createdAt)).toEqual([20, 10]);
      expect((await db.query('orders').withIndex('by_restaurant_created').take(1)).map((o) => o.createdAt)).toEqual([10]);
    });
  });

  test('values are matched as data, never as SQL', async () => {
    await database.write(async (db) => {
      await db.insert('restaurants', { slug: 'a' });
      expect(await db.query('restaurants').withIndex('by_slug', (q) => q.eq('slug', "a' or 1=1 --")).unique()).toBeNull();
    });
  });

  test('a throw rolls back, a unique index holds, a read cannot write', async () => {
    await expect(
      database.write(async (db) => {
        await db.insert('restaurants', { slug: 'x' });
        throw new Error('stop');
      })
    ).rejects.toThrow('stop');
    expect(await database.read((db) => db.query('restaurants').collect())).toEqual([]);

    await database.write((db) => db.insert('restaurants', { slug: 'x' }));
    await expect(database.write((db) => db.insert('restaurants', { slug: 'x' }))).rejects.toThrow(/unique/);
    await expect(database.read((db) => db.insert('restaurants', { slug: 'y' }))).rejects.toThrow(/read-only/);
  });

  test('rate limit stops at the configured count', async () => {
    await database.write(async (_db, sql) => {
      for (let i = 0; i < LIMITS.teamApprovePerUser.rate; i++) expect((await limit(sql, 'teamApprovePerUser', 'u')).ok).toBe(true);
      expect((await limit(sql, 'teamApprovePerUser', 'u')).ok).toBe(false);
      expect((await limit(sql, 'teamApprovePerUser', 'other')).ok).toBe(true);
    });
  });
});

describe('sign-in', () => {
  async function seedWaiter() {
    return database.write(async (db) => {
      const restaurantId = await db.insert('restaurants', { slug: 'asha', status: 'live' });
      const userId = await db.insert('users', {});
      const staffDocId = await db.insert('staff', { restaurantId, staffId: 'W01', role: 'waiter', active: true, userId });
      await db.insert('staffCredentials', { staffDocId, pinHash: await hashSecret('2580'), failedTries: 0 });
      return { userId, staffDocId };
    });
  }
  const pin = (p: string, slug = 'asha') => createBackend({ database, blobs: memoryBlobs }).run('auth:staffPin', { slug, staffId: 'w01', pin: p });

  test('right PIN gives a session that ends on sign-out', async () => {
    const { userId } = await seedWaiter();
    const result = await pin('2580');
    expect(result.ok).toBe(true);
    const token = (result as { token: string }).token;
    expect(await database.read((db) => findSession(db, token))).toMatchObject({ userId });
    await database.write((db) => endSession(db, token));
    expect(await database.read((db) => findSession(db, token))).toBeNull();
  });

  test('wrong address fails; five wrong PINs lock the account', async () => {
    await seedWaiter();
    expect((await pin('2580', 'other')).ok).toBe(false);
    for (let i = 0; i < 5; i++) expect((await pin('1111')).ok).toBe(false);
    expect((await pin('2580')).ok).toBe(false); // locked
  });

  test('an expired session is refused', async () => {
    await seedWaiter();
    const { token } = (await pin('2580')) as { token: string };
    await database.write(async (db) => {
      const session = await db.query('authSessions').first();
      await db.patch(session!._id, { expiresAt: Date.now() - SESSION_MS });
    });
    expect(await database.read((db) => findSession(db, token))).toBeNull();
  });

  test('password sign-in, password change ends sessions, guessing is limited', async () => {
    const set = (password: string) => database.write((db) => setPassword(db, { email: 'O@Example.com', name: 'Owner', password }));
    const signIn = (password: string) => database.write((db, sql) => signInWithPassword(db, sql, { email: 'o@example.com', password }));
    await set('first-pass-123');
    const first = await signIn('first-pass-123');
    expect(first.ok).toBe(true);
    await set('second-pass-456');
    expect(await database.read((db) => findSession(db, (first as { token: string }).token))).toBeNull();
    expect((await signIn('first-pass-123')).ok).toBe(false);
    for (let i = 0; i < LIMITS.signInPerEmail.rate; i++) await signIn('wrong-pass-000');
    expect((await signIn('second-pass-456')).ok).toBe(false);
  });
});
