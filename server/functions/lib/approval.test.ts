import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkApprovalCode, requestApproval, useApprovalDb } from './approval';
import { sha256Hex } from './secrets';

type Row = Record<string, unknown>;

/** Just enough of Firestore: one collection, one where(), transactions applied as they run. */
function fakeDb(rows = new Map<string, Row>()) {
  let n = 0;
  const ref = (id: string) => ({ id });
  const db = {
    collection: () => ({
      doc: () => ref(`new${++n}`),
      where: (field: string, _op: string, value: unknown) => ({ field, value }),
    }),
    runTransaction: <T>(fn: (tx: unknown) => Promise<T>) =>
      fn({
        get: async (q: { field: string; value: unknown }) => ({
          docs: [...rows].filter(([, r]) => r[q.field] === q.value).map(([id, r]) => ({ id, ref: ref(id), data: () => r })),
        }),
        set: (r: { id: string }, data: Row) => rows.set(r.id, data),
        update: (r: { id: string }, data: Row) => rows.set(r.id, { ...rows.get(r.id), ...data }),
      }),
  };
  return { db, rows };
}

const email = 'team@example.com';
const who = { email, name: 'Team', device: 'test' };
const approved = async (id: string, code: string, extra: Row = {}) => ({
  email, product: 'restaurant', status: 'approved', attempts: 0, createdAt: 1, expiresAt: Date.now() + 60_000,
  codeHash: await sha256Hex(`${id}:${code}`), ...extra,
});

describe('firestore approval', () => {
  beforeEach(() => { process.env.TEAM_APPROVAL_MODE = 'firestore'; });
  afterEach(() => { delete process.env.TEAM_APPROVAL_MODE; useApprovalDb(null); });

  it('matches the admin site hash', async () => {
    expect(await sha256Hex('req123:482913')).toBe('07f3038d83bea185157dc82278fd322191825d640d9b636f86a60ebc1bd58ec6');
  });

  it('a new request replaces our open ones and leaves School ones alone', async () => {
    const { db, rows } = fakeDb(new Map([
      ['mine', { email, product: 'restaurant', status: 'pending' }],
      ['school', { email, status: 'pending' }],
    ]));
    useApprovalDb(db);
    expect((await requestApproval(who)).ok).toBe(true);
    expect(rows.get('mine')?.status).toBe('superseded');
    expect(rows.get('school')?.status).toBe('pending');
    expect(rows.get('new1')).toMatchObject({ email, status: 'pending', product: 'restaurant' });
  });

  it('waits 5 minutes after a denial', async () => {
    useApprovalDb(fakeDb(new Map([['d', { email, product: 'restaurant', status: 'denied', decidedAt: Date.now() }]])).db);
    expect(await requestApproval(who)).toEqual({ ok: false, reason: 'WAIT' });
  });

  it('right code works once', async () => {
    const { db, rows } = fakeDb(new Map([['r1', await approved('r1', '482913')]]));
    useApprovalDb(db);
    expect((await checkApprovalCode('482913', email)).ok).toBe(true);
    expect(rows.get('r1')?.status).toBe('used');
    expect((await checkApprovalCode('482913', email)).ok).toBe(false);
  });

  it('5 wrong codes lock the request', async () => {
    const { db, rows } = fakeDb(new Map([['r1', await approved('r1', '482913')]]));
    useApprovalDb(db);
    for (let i = 0; i < 5; i++) await checkApprovalCode('000000', email);
    expect(rows.get('r1')?.status).toBe('locked');
    expect((await checkApprovalCode('482913', email)).ok).toBe(false);
  });

  it('refuses an expired code and a School approval', async () => {
    useApprovalDb(fakeDb(new Map([
      ['old', await approved('old', '111111', { expiresAt: Date.now() - 1 })],
      ['school', await approved('school', '222222', { product: undefined })],
    ])).db);
    expect((await checkApprovalCode('111111', email)).ok).toBe(false);
    expect((await checkApprovalCode('222222', email)).ok).toBe(false);
  });

  it('refuses everyone without a service account', async () => {
    delete process.env.FIREBASE_SERVICE_ACCOUNT;
    expect(await requestApproval(who)).toEqual({ ok: false, reason: 'NOT_CONFIGURED' });
    expect(await checkApprovalCode('482913', email)).toEqual({ ok: false, reason: 'NOT_CONFIGURED' });
  });
});
