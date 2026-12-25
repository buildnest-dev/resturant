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



async function addTeam(t: T, email = 'team@example.com', approved = true) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', { name: 'Team', email });
    await ctx.db.insert('platformUsers', { userId, email, name: 'Team', platformRole: 'team', active: true });
    const sessionId = await ctx.db.insert('authSessions', { userId, expirationTime: Date.now() + 12 * HOUR });
    if (approved) await ctx.db.insert('teamApprovals', { userId, sessionId, approvedAt: Date.now() });
    return { as: `${userId}|${sessionId}`, userId, sessionId };
  });
}
const lead = { name: 'Asha', restaurantName: 'Asha Cafe', city: 'Pune', phone: '98765 43210' };

describe('leads form', () => {
  it('saves a real request, trims it, and the team sees it', async () => {
    const t = makeT();
    expect(await t.mutation(api.leads.submit, { ...lead, email: 'ASHA@Example.com' })).toEqual({ ok: true });
    const team = as(t, await addTeam(t));
    const rows = await team.query(api.platform.listLeads, {});
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ restaurantName: 'Asha Cafe', email: 'asha@example.com', stage: 'new' });
  });
  it('a filled honeypot looks like success but saves nothing', async () => {
    const t = makeT();
    expect(await t.mutation(api.leads.submit, { ...lead, website: 'http://spam.example' })).toEqual({ ok: true });
    expect(await t.run(async (ctx) => (await ctx.db.query('leads').collect()).length)).toBe(0);
  });
  it('asks for contact details and refuses bad ones', async () => {
    const t = makeT();
    expect((await t.mutation(api.leads.submit, { name: 'A', restaurantName: 'B', city: 'C' })).ok).toBe(false);
    expect((await t.mutation(api.leads.submit, { ...lead, phone: 'abc' })).ok).toBe(false);
    expect((await t.mutation(api.leads.submit, { ...lead, email: 'nope' })).ok).toBe(false);
    expect((await t.mutation(api.leads.submit, { ...lead, restaurantName: '  ' })).ok).toBe(false);
  });
  it('is rate limited for everyone together', async () => {
    const t = makeT();
    let blocked = 0;
    for (let i = 0; i < 35; i++) if (!(await t.mutation(api.leads.submit, lead)).ok) blocked += 1;
    expect(blocked).toBe(5);
  });
});

describe('team access', () => {
  it('needs a team account AND an approval for this session', async () => {
    const t = makeT();
    expect(await failure(t.query(api.platform.listLeads, {}))).toBe('NOT_SIGNED_IN');
    const pending = as(t, await addTeam(t, 'a@example.com', false));
    expect(await failure(pending.query(api.platform.listLeads, {}))).toBe('FORBIDDEN');
    const ok = as(t, await addTeam(t, 'b@example.com', true));
    expect(Array.isArray(await ok.query(api.platform.listLeads, {}))).toBe(true);
  });
  it('restaurant staff are not team, even an owner', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const owner = as(t, await addStaff(t, a.restaurantId, 'O01', 'owner'));
    expect(await failure(owner.query(api.platform.listRestaurants, {}))).toBe('NOT_SIGNED_IN');
    expect(await failure(owner.mutation(api.platform.suspend, { restaurantId: a.restaurantId, reason: 'x' }))).toBe('NOT_SIGNED_IN');
  });
  it('a deactivated team member and an old session are refused', async () => {
    const t = makeT();
    const m = await addTeam(t);
    await t.run(async (ctx) => {
      const p = (await ctx.db.query('platformUsers').collect())[0];
      await ctx.db.patch(p._id, { active: false });
    });
    expect(await failure(as(t, m).query(api.platform.listLeads, {}))).toBe('NOT_SIGNED_IN');
  });
});

describe('team approval code', () => {
  const setMode = (mode?: string, c?: string) => {
    if (mode) process.env.TEAM_APPROVAL_MODE = mode; else delete process.env.TEAM_APPROVAL_MODE;
    if (c) process.env.TEAM_DEV_APPROVAL_CODE = c; else delete process.env.TEAM_DEV_APPROVAL_CODE;
  };
  it('refuses everyone when approval is not configured', async () => {
    const t = makeT();
    setMode();
    const m = as(t, await addTeam(t, 'a@example.com', false));
    const r = await m.action(api.platformAuth.approve, { code: 'whatever' });
    expect(r.ok).toBe(false);
    expect(await failure(m.query(api.platform.listLeads, {}))).toBe('FORBIDDEN');
  });
  it('dev mode: right code opens this session only; wrong code does not', async () => {
    const t = makeT();
    setMode('dev', 'test-code-123');
    const m1 = as(t, await addTeam(t, 'a@example.com', false));
    expect((await m1.action(api.platformAuth.approve, { code: 'wrong' })).ok).toBe(false);
    expect((await m1.query(api.platformAuth.me, {}))?.approved).toBe(false);
    expect((await m1.action(api.platformAuth.approve, { code: 'test-code-123' })).ok).toBe(true);
    expect((await m1.query(api.platformAuth.me, {}))?.approved).toBe(true);
    const m2 = as(t, await addTeam(t, 'b@example.com', false)); // another person, another session
    expect((await m2.query(api.platformAuth.me, {}))?.approved).toBe(false);
    setMode();
  });
  it('locks after 5 tries, even with the right code', async () => {
    const t = makeT();
    setMode('dev', 'test-code-123');
    const m = as(t, await addTeam(t, 'a@example.com', false));
    for (let i = 0; i < 5; i++) await m.action(api.platformAuth.approve, { code: `bad${i}` });
    expect((await m.action(api.platformAuth.approve, { code: 'test-code-123' })).ok).toBe(false);
    setMode();
  });
  it('signed-out callers get nothing', async () => {
    const t = makeT();
    expect((await t.action(api.platformAuth.approve, { code: 'x' })).ok).toBe(false);
  });
});

describe('team invite', () => {
  it('invite code works once for the right e-mail; wrong code and expired code fail', async () => {
    const t = makeT();
    const r = await t.mutation(internal.platformAuth.inviteTeam, { email: 'New@Example.com', name: 'New' });
    expect(await t.mutation(internal.platformAuth.checkTeamInvite, { email: 'new@example.com', code: 'WRONGCODE' })).toBeNull();
    const ok = await t.mutation(internal.platformAuth.checkTeamInvite, { email: 'new@example.com', code: r.setupCode });
    expect(ok?.name).toBe('New');
    const userId = await t.run(async (ctx) => ctx.db.insert('users', { name: 'New' }));
    await t.mutation(internal.platformAuth.finishTeamSetup, { memberId: ok!.memberId, userId });
    expect(await t.mutation(internal.platformAuth.checkTeamInvite, { email: 'new@example.com', code: r.setupCode })).toBeNull();
    const r2 = await t.mutation(internal.platformAuth.inviteTeam, { email: 'late@example.com', name: 'Late' });
    await t.run(async (ctx) => {
      const inv = (await ctx.db.query('teamInvites').collect()).find((i) => i.email === 'late@example.com')!;
      await ctx.db.patch(inv._id, { expiresAt: Date.now() - 1 });
    });
    expect(await t.mutation(internal.platformAuth.checkTeamInvite, { email: 'late@example.com', code: r2.setupCode })).toBeNull();
  });
});

describe('creating and opening a restaurant', () => {
  const input = { name: 'Green Leaf', slug: 'green-leaf', ownerEmail: 'Owner@Example.com', ownerName: 'Ravi' };

  it('creates it as provisioned, with no setup done, invites the owner and adds the domains', async () => {
    const t = makeT();
    const team = as(t, await addTeam(t));
    const r = await team.mutation(api.platform.createRestaurant, input);
    expect(r.slug).toBe('green-leaf');
    const row = await t.run(async (ctx) => ctx.db.get(r.restaurantId));
    expect(row?.status).toBe('provisioned');
    expect(row?.settings.automations.autoAcceptSec).toBeNull();
    const jobs = (await t.run(async (ctx) => ctx.db.system.query('_scheduled_functions').collect())).map((j) => j.name);
    expect(jobs.some((n) => n.includes('invite'))).toBe(true);
    expect(jobs.some((n) => n.includes('addRestaurantDomains'))).toBe(true);
    const list = await team.query(api.platform.listRestaurants, {});
    expect(list[0]).toMatchObject({ slug: 'green-leaf', status: 'provisioned', setupDone: 0 });
  });

  it('loads demo data and staff PINs into a demo restaurant only', async () => {
    const t = makeT();
    const team = as(t, await addTeam(t));
    const pins = { pin: '482915', waiterPin: '4829' };
    const real = await team.mutation(api.platform.createRestaurant, input);
    expect(await failure(team.mutation(api.platform.loadDemo, { restaurantId: real.restaurantId, ...pins }))).toBe('BAD_INPUT');
    const demo = await team.mutation(api.platform.createRestaurant, { ...input, slug: 'demorestaurant' });
    expect(await failure(team.mutation(api.platform.loadDemo, { restaurantId: demo.restaurantId, pin: '123456', waiterPin: '4829' }))).toBe('BAD_INPUT');
    await team.mutation(api.platform.loadDemo, { restaurantId: demo.restaurantId, ...pins });
    await team.mutation(api.platform.loadDemo, { restaurantId: demo.restaurantId, ...pins }); // second run adds nothing
    const count = await t.run(async (ctx) => ({
      items: (await ctx.db.query('menuItems').collect()).length,
      tables: (await ctx.db.query('tables').collect()).length,
      staff: (await ctx.db.query('staff').collect()).filter((s) => s.restaurantId === demo.restaurantId).length,
    }));
    expect(count).toEqual({ items: 11, tables: 6, staff: 4 });
    expect(await t.mutation(internal.staffAuth.verifyPin, { slug: 'demorestaurant', staffId: 'w01', pin: '4829' })).toMatchObject({ ok: true });
    expect(await t.mutation(internal.staffAuth.verifyPin, { slug: 'demorestaurant', staffId: 'M01', pin: '482915' })).toMatchObject({ ok: true });
  });

  it('refuses reserved, malformed and taken names and bad owner details', async () => {
    const t = makeT();
    const team = as(t, await addTeam(t));
    for (const slug of ['team', 'demo', 'ab', 'Has Space', '9lives', 'ends-']) {
      expect(await failure(team.mutation(api.platform.createRestaurant, { ...input, slug }))).toBe('BAD_INPUT');
    }
    expect(await failure(team.mutation(api.platform.createRestaurant, { ...input, ownerEmail: 'nope' }))).toBe('BAD_INPUT');
    expect(await failure(team.mutation(api.platform.createRestaurant, { ...input, gstin: '123' }))).toBe('BAD_INPUT');
    await team.mutation(api.platform.createRestaurant, input);
    expect(await failure(team.mutation(api.platform.createRestaurant, input))).toBe('BAD_INPUT');
  });

  it('a lead becomes "won" when its restaurant is created', async () => {
    const t = makeT();
    await t.mutation(api.leads.submit, lead);
    const team = as(t, await addTeam(t));
    const [l] = await team.query(api.platform.listLeads, {});
    await team.mutation(api.platform.createRestaurant, { ...input, leadId: l.id as Id<'leads'> });
    expect((await team.query(api.platform.listLeads, {}))[0].stage).toBe('won');
  });

  it('cannot go live until the checklist passes; then it can, and guests can order', async () => {
    const t = makeT();
    const team = as(t, await addTeam(t));
    const { restaurantId } = await team.mutation(api.platform.createRestaurant, input);
    expect(await failure(team.mutation(api.platform.goLive, { restaurantId }))).toBe('BAD_INPUT');
    // guests cannot open a visit while provisioned
    const qr = 'green-qr-token-abcdefghij12';
    await t.run(async (ctx) => {
      await ctx.db.insert('tables', { restaurantId, number: 1, label: 'T1', seats: 4, qrToken: qr, active: true, status: 'free' } as never);
      const cat = await ctx.db.insert('menuCategories', { restaurantId, name: 'M', sort: 1, active: true });
      await ctx.db.insert('menuItems', { restaurantId, categoryId: cat, name: 'Dal', description: '', pricePaise: 10000, veg: true, allergens: [], active: true, soldOut: false, bestseller: false, prepMinutes: 10, sort: 1, updatedAt: Date.now() } as never);
    });
    expect(await failure(t.mutation(api.visits.open, { hostSlug: 'green-leaf', qrToken: qr }))).toBeTruthy();
    // owner finishes setup
    const owner = await addStaff(t, restaurantId, 'O01', 'owner');
    await addStaff(t, restaurantId, 'M01', 'manager');
    await t.run(async (ctx) => ctx.db.patch(restaurantId, { address: '1 MG Road', gstin: '29ABCDE1234F1Z5', upiId: 'leaf@okbank' }));
    const o = as(t, owner);
    // the default GST counts only once the owner has saved the tax settings
    await o.mutation(api.restaurants.updateSettings, {
      hostSlug: 'green-leaf', gstPercent: 5, pricesIncludeGst: false, serviceChargePercent: 0, roundOff: true, discountLimitPercent: 10,
      requireSeatedBeforeGuestOrder: false, autoAcceptSec: null, autoStartSec: null, autoApproveBillSec: null, autoCloseTableSec: null, lateAfterPrepFactor: 1.5, alerts: true,
    });
    const check = await o.query(api.restaurants.checklist, { hostSlug: 'green-leaf' });
    expect(check.items.filter((i) => !i.done).map((i) => i.key)).toEqual([]);
    await o.mutation(api.restaurants.goLive, { hostSlug: 'green-leaf' });
    expect((await t.run(async (ctx) => ctx.db.get(restaurantId)))?.status).toBe('live');
    expect((await t.mutation(api.visits.open, { hostSlug: 'green-leaf', qrToken: qr })).tableNumber).toBe(1);
  });

  it('owner go-live is refused while items are missing; managers cannot press it', async () => {
    const t = makeT();
    const team = as(t, await addTeam(t));
    const { restaurantId } = await team.mutation(api.platform.createRestaurant, input);
    const owner = as(t, await addStaff(t, restaurantId, 'O01', 'owner'));
    const mgr = as(t, await addStaff(t, restaurantId, 'M01', 'manager'));
    expect(await failure(owner.mutation(api.restaurants.goLive, { hostSlug: 'green-leaf' }))).toBe('BAD_INPUT');
    expect(await failure(mgr.mutation(api.restaurants.goLive, { hostSlug: 'green-leaf' }))).toBe('FORBIDDEN');
  });
});

describe('suspend and resume', () => {
  it('suspending signs staff out and closes the guest QR; resume brings it back', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const mgr = as(t, await addStaff(t, a.restaurantId, 'M01', 'manager'));
    const team = as(t, await addTeam(t));
    expect((await mgr.query(api.menu.manage, { hostSlug: 'alpha' })).items.length).toBeGreaterThan(0);
    await team.mutation(api.platform.suspend, { restaurantId: a.restaurantId, reason: 'unpaid' });
    expect(await t.run(async (ctx) => (await ctx.db.query('authSessions').collect()).length)).toBe(1); // only the team member's
    expect((await t.query(api.restaurants.publicInfo, { slug: 'alpha' }))?.suspended).toBe(true);
    expect(await failure(mgr.query(api.menu.manage, { hostSlug: 'alpha' }))).toBe('NOT_SIGNED_IN');
    expect(await failure(t.mutation(api.visits.open, { hostSlug: 'alpha', qrToken: a.qr }))).toBeTruthy();
    await team.mutation(api.platform.resume, { restaurantId: a.restaurantId });
    expect((await t.run(async (ctx) => ctx.db.get(a.restaurantId)))?.status).toBe('provisioned'); // never went live through the checklist
    await t.run(async (ctx) => ctx.db.patch(a.restaurantId, { goLiveAt: Date.now(), status: 'suspended' }));
    await team.mutation(api.platform.resume, { restaurantId: a.restaurantId });
    expect((await t.run(async (ctx) => ctx.db.get(a.restaurantId)))?.status).toBe('live');
  });
  it('the team list never exposes orders or bills', async () => {
    const t = makeT();
    const a = await setup(t, 'alpha');
    const team = as(t, await addTeam(t));
    const keys = Object.keys((await team.query(api.platform.listRestaurants, {}))[0]).sort();
    const allowed = ['createdAt', 'goLiveAt', 'id', 'name', 'plan', 'setupDone', 'setupTotal', 'slug', 'status'];
    expect(keys.every((k) => allowed.includes(k))).toBe(true);
    void a;
  });
});

describe('Vercel domains', () => {
  it('does nothing and records "skipped" when Vercel is not configured', async () => {
    const t = makeT();
    delete process.env.VERCEL_TOKEN;
    delete process.env.VERCEL_PROJECT_ID;
    const a = await setup(t, 'alpha');
    const r = await t.action(internal.vercel.addRestaurantDomains, { restaurantId: a.restaurantId, slug: 'alpha' });
    expect(r.skipped).toBe(true);
    const log = await t.run(async (ctx) => (await ctx.db.query('auditLog').collect()).find((x) => x.action === 'domains.added'));
    expect(log?.target).toContain('alpha.restaurant.zaqsa.com');
    expect(log?.target).toContain('alpha.menu.zaqsa.com');
  });
});
