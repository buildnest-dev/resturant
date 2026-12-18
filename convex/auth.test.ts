/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import rateLimiterTest from '@convex-dev/rate-limiter/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';
import { hashCode, hashSecret, sha256Hex } from './lib/secrets';
import { requireGuest, requireStaff } from './lib/tenant';

const modules = import.meta.glob('./**/*.*s');
const HOUR = 3_600_000;

function makeT() {
  const t = convexTest(schema, modules);
  rateLimiterTest.register(t);
  return t;
}
type T = ReturnType<typeof makeT>;

async function addRestaurant(t: T, slug: string, status: 'live' | 'provisioned' | 'suspended' = 'live') {
  return await t.run(async (ctx) =>
    ctx.db.insert('restaurants', {
      slug,
      name: slug.toUpperCase(),
      status,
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
        requireSeatedBeforeGuestOrder: false,
        automations: { autoAcceptSec: 15, autoStartSec: 10, autoApproveBillSec: 20, autoCloseTableSec: 25, lateAfterPrepFactor: 1.5, alerts: true },
      },
      createdAt: Date.now(),
    })
  );
}

/** A staff row with a user and, optionally, a PIN already chosen. */
async function addStaff(
  t: T,
  restaurantId: Id<'restaurants'>,
  staffId: string,
  role: 'owner' | 'manager' | 'cashier' | 'kitchen' | 'waiter',
  pin?: string
) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', { name: staffId });
    const id = await ctx.db.insert('staff', { restaurantId, userId, staffId, name: staffId, role, active: true, createdAt: Date.now() });
    await ctx.db.insert('staffCredentials', { staffDocId: id, failedTries: 0, pinHash: pin ? await hashSecret(pin) : undefined });
    return { id, userId };
  });
}

/** A signed-in caller: a real session row, then the identity convex-auth would put on the request. */
async function signedIn(t: T, userId: Id<'users'>) {
  const sessionId = await t.run(async (ctx) => ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 14 * HOUR }));
  return t.withIdentity({ subject: `${userId}|${sessionId}` });
}

const code = (e: unknown) => (e as { data?: { code?: string } }).data?.code;
async function failure(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return code(e) ?? String(e);
  }
  return 'NO_ERROR';
}

afterEach(() => vi.useRealTimers());

describe('requireStaff and roles', () => {
  it('refuses a caller with no session', async () => {
    const t = makeT();
    await addRestaurant(t, 'alpha');
    expect(await failure(t.query(api.staff.list, { hostSlug: 'alpha' }))).toBe('NOT_SIGNED_IN');
  });

  it('lets a manager list staff but not a waiter', async () => {
    const t = makeT();
    const r = await addRestaurant(t, 'alpha');
    const m = await addStaff(t, r, 'M01', 'manager');
    const w = await addStaff(t, r, 'W01', 'waiter');
    expect((await (await signedIn(t, m.userId)).query(api.staff.list, { hostSlug: 'alpha' })).length).toBe(2);
    expect(await failure((await signedIn(t, w.userId)).query(api.staff.list, { hostSlug: 'alpha' }))).toBe('FORBIDDEN');
  });

  it('treats the wrong address exactly like no session', async () => {
    const t = makeT();
    const a = await addRestaurant(t, 'alpha');
    await addRestaurant(t, 'beta');
    const m = await addStaff(t, a, 'M01', 'manager');
    const me = await signedIn(t, m.userId);
    expect(await failure(me.query(api.staff.list, { hostSlug: 'beta' }))).toBe('NOT_SIGNED_IN');
    expect(await failure(me.query(api.staff.list, { hostSlug: 'alpha' }))).toBe('NO_ERROR');
  });

  it('refuses a suspended restaurant and a deactivated person', async () => {
    const t = makeT();
    const r = await addRestaurant(t, 'alpha');
    const m = await addStaff(t, r, 'M01', 'manager');
    const me = await signedIn(t, m.userId);
    await t.run((ctx) => ctx.db.patch(r, { status: 'suspended' }));
    expect(await failure(me.query(api.staff.list, { hostSlug: 'alpha' }))).toBe('NOT_SIGNED_IN');
    await t.run((ctx) => ctx.db.patch(r, { status: 'live' }));
    await t.run((ctx) => ctx.db.patch(m.id, { active: false }));
    expect(await failure(me.query(api.staff.list, { hostSlug: 'alpha' }))).toBe('NOT_SIGNED_IN');
  });

  it('ends an owner session after 12 hours and a staff shift after 14', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t = makeT();
    const r = await addRestaurant(t, 'alpha');
    const o = await addStaff(t, r, 'O01', 'owner');
    const m = await addStaff(t, r, 'M01', 'manager');
    const owner = await signedIn(t, o.userId);
    const manager = await signedIn(t, m.userId);
    vi.setSystemTime(Date.now() + 13 * HOUR);
    expect(await failure(owner.query(api.staff.list, { hostSlug: 'alpha' }))).toBe('NOT_SIGNED_IN');
    expect(await failure(manager.query(api.staff.list, { hostSlug: 'alpha' }))).toBe('NO_ERROR');
    vi.setSystemTime(Date.now() + 2 * HOUR);
    expect(await failure(manager.query(api.staff.list, { hostSlug: 'alpha' }))).toBe('NOT_SIGNED_IN');
  });
});

describe('staff management', () => {
  it('gives each restaurant its own W01 and shows the setup code once', async () => {
    const t = makeT();
    const a = await addRestaurant(t, 'alpha');
    const b = await addRestaurant(t, 'beta');
    const ma = await signedIn(t, (await addStaff(t, a, 'M01', 'manager')).userId);
    const mb = await signedIn(t, (await addStaff(t, b, 'M01', 'manager')).userId);
    const wa = await ma.mutation(api.staff.add, { hostSlug: 'alpha', name: 'Ravi', role: 'waiter' });
    const wb = await mb.mutation(api.staff.add, { hostSlug: 'beta', name: 'Asha', role: 'waiter' });
    expect(wa.staffId).toBe('W01');
    expect(wb.staffId).toBe('W01');
    expect(wa.setupCode).toMatch(/^[A-Z2-9]{8}$/);
    const stored = await t.run((ctx) => ctx.db.query('staffCredentials').collect());
    expect(JSON.stringify(stored)).not.toContain(wa.setupCode); // only the hash is kept
    const second = await ma.mutation(api.staff.add, { hostSlug: 'alpha', name: 'Dev', role: 'waiter' });
    expect(second.staffId).toBe('W02');
  });

  it('stops a manager adding a manager, lets the owner do it', async () => {
    const t = makeT();
    const r = await addRestaurant(t, 'alpha');
    const m = await signedIn(t, (await addStaff(t, r, 'M01', 'manager')).userId);
    const o = await signedIn(t, (await addStaff(t, r, 'O01', 'owner')).userId);
    expect(await failure(m.mutation(api.staff.add, { hostSlug: 'alpha', name: 'X', role: 'manager' }))).toBe('FORBIDDEN');
    expect((await o.mutation(api.staff.add, { hostSlug: 'alpha', name: 'X', role: 'manager' })).staffId).toBe('M02');
  });

  it("answers 'not found' for another restaurant's staff, for every action", async () => {
    const t = makeT();
    const a = await addRestaurant(t, 'alpha');
    const b = await addRestaurant(t, 'beta');
    const m = await signedIn(t, (await addStaff(t, a, 'M01', 'manager')).userId);
    const theirs = await addStaff(t, b, 'W01', 'waiter');
    for (const fn of [api.staff.resetPin, api.staff.unlock, api.staff.deactivate]) {
      expect(await failure(m.mutation(fn, { hostSlug: 'alpha', id: theirs.id }))).toBe('NOT_FOUND');
    }
    const row = await t.run((ctx) => ctx.db.get(theirs.id));
    expect(row?.active).toBe(true);
  });

  it('deactivating signs the person out at once', async () => {
    const t = makeT();
    const r = await addRestaurant(t, 'alpha');
    const m = await signedIn(t, (await addStaff(t, r, 'M01', 'manager')).userId);
    const w = await addStaff(t, r, 'W01', 'waiter');
    const waiter = await signedIn(t, w.userId);
    await m.mutation(api.staff.deactivate, { hostSlug: 'alpha', id: w.id });
    expect(await failure(waiter.query(api.staff.me, {}).then((x) => (x === null ? Promise.reject({ data: { code: 'NOT_SIGNED_IN' } }) : x)))).toBe('NOT_SIGNED_IN');
    const sessions = await t.run((ctx) => ctx.db.query('authSessions').collect());
    expect(sessions.some((s) => s.userId === w.userId)).toBe(false);
  });

  it('writes an audit row for each change', async () => {
    const t = makeT();
    const r = await addRestaurant(t, 'alpha');
    const m = await signedIn(t, (await addStaff(t, r, 'M01', 'manager')).userId);
    await m.mutation(api.staff.add, { hostSlug: 'alpha', name: 'Ravi', role: 'waiter' });
    const log = await t.run((ctx) => ctx.db.query('auditLog').collect());
    expect(log.map((l) => l.action)).toContain('staff.added');
  });
});

describe('setup code and PIN', () => {
  async function newWaiter(t: T) {
    const r = await addRestaurant(t, 'alpha');
    const m = await signedIn(t, (await addStaff(t, r, 'M01', 'manager')).userId);
    const w = await m.mutation(api.staff.add, { hostSlug: 'alpha', name: 'Ravi', role: 'waiter' });
    return { m, w, r };
  }

  it('sets a PIN once with the right code, and the code cannot be reused', async () => {
    const t = makeT();
    const { w } = await newWaiter(t);
    const ok = await t.mutation(api.staffAuth.completeSetup, { slug: 'alpha', staffId: 'w01', setupCode: w.setupCode.toLowerCase(), pin: '4827' });
    expect(ok.ok).toBe(true);
    const again = await t.mutation(api.staffAuth.completeSetup, { slug: 'alpha', staffId: 'W01', setupCode: w.setupCode, pin: '5938' });
    expect(again.ok).toBe(false);
    const cred = await t.run((ctx) => ctx.db.query('staffCredentials').collect());
    expect(JSON.stringify(cred)).not.toContain('4827');
  });

  it('refuses a wrong code, an expired code and weak or wrong-length PINs', async () => {
    const t = makeT();
    const { w } = await newWaiter(t);
    expect((await t.mutation(api.staffAuth.completeSetup, { slug: 'alpha', staffId: 'W01', setupCode: 'AAAAAAAA', pin: '4827' })).ok).toBe(false);
    for (const pin of ['1234', '0000', '4321', '48271', '48a7']) {
      expect((await t.mutation(api.staffAuth.completeSetup, { slug: 'alpha', staffId: 'W01', setupCode: w.setupCode, pin })).ok).toBe(false);
    }
    await t.run(async (ctx) => {
      const c = (await ctx.db.query('staffCredentials').collect()).find((x) => x.setupCodeHash)!;
      await ctx.db.patch(c._id, { setupCodeExpires: Date.now() - 1 });
    });
    expect((await t.mutation(api.staffAuth.completeSetup, { slug: 'alpha', staffId: 'W01', setupCode: w.setupCode, pin: '4827' })).ok).toBe(false);
  });

  it('needs 6 digits for a cashier', async () => {
    const t = makeT();
    const r = await addRestaurant(t, 'alpha');
    const o = await signedIn(t, (await addStaff(t, r, 'O01', 'owner')).userId);
    const c = await o.mutation(api.staff.add, { hostSlug: 'alpha', name: 'Meera', role: 'cashier' });
    expect((await t.mutation(api.staffAuth.completeSetup, { slug: 'alpha', staffId: 'C01', setupCode: c.setupCode, pin: '4827' })).ok).toBe(false);
    expect((await t.mutation(api.staffAuth.completeSetup, { slug: 'alpha', staffId: 'C01', setupCode: c.setupCode, pin: '482759' })).ok).toBe(true);
  });

  it('a reset code invalidates the old PIN', async () => {
    const t = makeT();
    const { m, w } = await newWaiter(t);
    await t.mutation(api.staffAuth.completeSetup, { slug: 'alpha', staffId: 'W01', setupCode: w.setupCode, pin: '4827' });
    expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'W01', pin: '4827' })).ok).toBe(true);
    const reset = await m.mutation(api.staff.resetPin, { hostSlug: 'alpha', id: w.id });
    expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'W01', pin: '4827' })).ok).toBe(false);
    expect((await t.mutation(api.staffAuth.completeSetup, { slug: 'alpha', staffId: 'W01', setupCode: reset.setupCode, pin: '7391' })).ok).toBe(true);
    expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'W01', pin: '7391' })).ok).toBe(true);
  });
});

describe('PIN sign-in', () => {
  it('signs in with the right restaurant, Staff ID and PIN only', async () => {
    const t = makeT();
    const a = await addRestaurant(t, 'alpha');
    const b = await addRestaurant(t, 'beta');
    await addStaff(t, a, 'W01', 'waiter', '4827');
    await addStaff(t, b, 'W01', 'waiter', '7391');
    expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'W01', pin: '4827' })).ok).toBe(true);
    expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'beta', staffId: 'W01', pin: '4827' })).ok).toBe(false); // alpha's PIN at beta
    expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'nowhere', staffId: 'W01', pin: '4827' })).ok).toBe(false);
    expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'W99', pin: '4827' })).ok).toBe(false);
  });

  it('locks a Staff ID for 15 minutes after 5 wrong tries, and manager can unlock', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t = makeT();
    const r = await addRestaurant(t, 'alpha');
    await addStaff(t, r, 'W01', 'waiter', '4827');
    const m = await signedIn(t, (await addStaff(t, r, 'M01', 'manager')).userId);
    for (let i = 0; i < 5; i++) expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'W01', pin: '1111' })).ok).toBe(false);
    expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'W01', pin: '4827' })).ok).toBe(false); // locked, even with the right PIN
    const w = await t.run(async (ctx) => (await ctx.db.query('staff').collect()).find((s) => s.staffId === 'W01')!);
    await m.mutation(api.staff.unlock, { hostSlug: 'alpha', id: w._id });
    expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'W01', pin: '4827' })).ok).toBe(true);
  });

  it('the lock ends by itself after 15 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t = makeT();
    const r = await addRestaurant(t, 'alpha');
    await addStaff(t, r, 'W01', 'waiter', '4827');
    for (let i = 0; i < 5; i++) await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'W01', pin: '1111' });
    vi.setSystemTime(Date.now() + 16 * 60_000);
    expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'W01', pin: '4827' })).ok).toBe(true);
  });

  it('refuses deactivated staff, owners (they use a password) and suspended restaurants', async () => {
    const t = makeT();
    const r = await addRestaurant(t, 'alpha');
    const w = await addStaff(t, r, 'W01', 'waiter', '4827');
    await addStaff(t, r, 'O01', 'owner', '482759');
    expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'O01', pin: '482759' })).ok).toBe(false);
    await t.run((ctx) => ctx.db.patch(w.id, { active: false }));
    expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'W01', pin: '4827' })).ok).toBe(false);
    await t.run((ctx) => ctx.db.patch(w.id, { active: true }));
    await t.run((ctx) => ctx.db.patch(r, { status: 'suspended' }));
    expect((await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'W01', pin: '4827' })).ok).toBe(false);
  });

  it('rate-limits a flood on one Staff ID', async () => {
    const t = makeT();
    const r = await addRestaurant(t, 'alpha');
    await addStaff(t, r, 'W01', 'waiter', '4827');
    await t.run(async (ctx) => {
      const c = (await ctx.db.query('staffCredentials').collect())[0];
      await ctx.db.patch(c._id, { lockedUntil: undefined });
    });
    let last = true;
    for (let i = 0; i < 12; i++) {
      // wrong tries lock after 5; clear the lock so only the rate limit can stop us
      await t.run(async (ctx) => {
        const c = (await ctx.db.query('staffCredentials').collect())[0];
        await ctx.db.patch(c._id, { lockedUntil: undefined, failedTries: 0 });
      });
      last = (await t.mutation(internal.staffAuth.verifyPin, { slug: 'alpha', staffId: 'W01', pin: '4827' })).ok;
    }
    expect(last).toBe(false); // the 11th and 12th try in 15 minutes are refused even with the right PIN
  });
});

describe('owner invite', () => {
  it('checks the e-mail and code, and rejects a wrong code', async () => {
    const t = makeT();
    await addRestaurant(t, 'alpha');
    const invite = await t.mutation(internal.owners.invite, { slug: 'alpha', email: 'Owner@Example.com', name: 'Owner' });
    expect(invite.staffId).toBe('O01');
    expect(await t.mutation(internal.staffAuth.checkOwnerInvite, { slug: 'alpha', email: 'owner@example.com', code: 'AAAAAAAA' })).toBeNull();
    expect(await t.mutation(internal.staffAuth.checkOwnerInvite, { slug: 'beta', email: 'owner@example.com', code: invite.setupCode })).toBeNull();
    const ok = await t.mutation(internal.staffAuth.checkOwnerInvite, { slug: 'alpha', email: 'owner@example.com', code: invite.setupCode });
    expect(ok?.name).toBe('Owner');
  });

  it("does not accept one restaurant's invite at another restaurant", async () => {
    const t = makeT();
    await addRestaurant(t, 'alpha');
    await addRestaurant(t, 'beta');
    const invite = await t.mutation(internal.owners.invite, { slug: 'alpha', email: 'owner@example.com', name: 'Owner' });
    expect(await t.mutation(internal.staffAuth.checkOwnerInvite, { slug: 'beta', email: 'owner@example.com', code: invite.setupCode })).toBeNull();
  });
});

describe('requireGuest', () => {
  async function openVisit(t: T, restaurantId: Id<'restaurants'>, token: string, closed = false) {
    return await t.run(async (ctx) => {
      const tableId = await ctx.db.insert('tables', { restaurantId, number: 1, seats: 4, qrToken: 'q'.repeat(24), status: 'seated', active: true });
      const visitId = await ctx.db.insert('visits', {
        restaurantId,
        tableId,
        openedAt: Date.now(),
        closedAt: closed ? Date.now() : undefined,
        openedBy: 'guest',
        groupMode: false,
        diners: [],
        splitCount: 1,
      });
      await ctx.db.insert('guestTokens', { restaurantId, visitId, tokenHash: await sha256Hex(token), createdAt: Date.now() });
      return visitId;
    });
  }
  const TOKEN = 'a'.repeat(32);

  it('accepts an open visit and returns its restaurant from the record', async () => {
    const t = makeT();
    const r = await addRestaurant(t, 'alpha');
    await openVisit(t, r, TOKEN);
    const g = await t.run((ctx) => requireGuest(ctx as never, TOKEN, 'alpha'));
    expect(g.restaurantId).toBe(r);
  });

  it('refuses an unknown token, a closed visit, a wrong address and a non-live restaurant', async () => {
    const t = makeT();
    const r = await addRestaurant(t, 'alpha');
    await openVisit(t, r, TOKEN);
    const run = (token: string, slug: string) => t.run((ctx) => requireGuest(ctx as never, token, slug));
    expect(await failure(run('b'.repeat(32), 'alpha'))).toBe('NOT_SIGNED_IN');
    expect(await failure(run('short', 'alpha'))).toBe('NOT_SIGNED_IN');
    expect(await failure(run(TOKEN, 'beta'))).toBe('NOT_SIGNED_IN');
    await t.run((ctx) => ctx.db.patch(r, { status: 'provisioned' }));
    expect(await failure(run(TOKEN, 'alpha'))).toBe('NOT_SIGNED_IN');
    await t.run((ctx) => ctx.db.patch(r, { status: 'live' }));
    const visit = await t.run(async (ctx) => (await ctx.db.query('visits').first())!);
    await t.run((ctx) => ctx.db.patch(visit._id, { closedAt: Date.now() }));
    expect(await failure(run(TOKEN, 'alpha'))).toBe('NOT_SIGNED_IN');
  });
});

describe('secrets', () => {
  it('hashes differently each time and verifies', async () => {
    const a = await hashSecret('4827');
    const b = await hashSecret('4827');
    expect(a).not.toBe(b);
    expect(a).not.toContain('4827');
    const { verifySecret } = await import('./lib/secrets');
    expect(await verifySecret('4827', a)).toBe(true);
    expect(await verifySecret('4828', a)).toBe(false);
    expect(await verifySecret('4827', undefined)).toBe(false);
    expect(await hashCode('x', 'abc')).toBe(await hashCode('x', ' ABC '));
  });
});

// keep the compiler honest about the helper being used
void requireStaff;
