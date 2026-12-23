/**
 * Staff PIN sign-in and owner/team password sign-in.
 * Every failure RETURNS {ok:false} so failed tries and rate limits are saved.
 * Call these inside `database.write`.
 */
import { normalizeSlug, normalizeStaffId, passwordProblem } from '../../convex/lib/pins.ts';
import { hashSecret, verifySecret } from '../../convex/lib/secrets.ts';
import type { Db, Sql } from '../db/context.ts';
import { limit } from '../ratelimit.ts';
import { createSession, endAllSessions } from './sessions.ts';

const MAX_TRIES = 5;
const LOCK_MS = 15 * 60_000;

export type SignInResult = { ok: true; token: string } | { ok: false };
const fail: SignInResult = { ok: false };

/** Wrong address, wrong Staff ID and wrong PIN all look the same. */
export async function signInWithPin(db: Db, sql: Sql, a: { slug: string; staffId: string; pin: string }): Promise<SignInResult> {
  const slug = normalizeSlug(a.slug);
  const staffId = normalizeStaffId(a.staffId);
  const byRestaurant = await limit(sql, 'signInPerRestaurant', slug);
  const byStaff = await limit(sql, 'signInPerStaff', `${slug}:${staffId}`);

  const restaurant = await db.query('restaurants').withIndex('by_slug', (q) => q.eq('slug', slug)).unique();
  const staff = restaurant
    ? await db
        .query('staff')
        .withIndex('by_restaurant_staffId', (q) => q.eq('restaurantId', restaurant._id).eq('staffId', staffId))
        .unique()
    : null;
  const cred = staff ? await db.query('staffCredentials').withIndex('by_staff', (q) => q.eq('staffDocId', staff._id)).unique() : null;

  // Always hash-compare, even for an unknown Staff ID.
  const pinOk = await verifySecret(a.pin, cred?.pinHash);
  if (!byRestaurant.ok || !byStaff.ok) return fail;
  if (!restaurant || restaurant.status === 'suspended') return fail;
  if (!staff || !staff.active || staff.role === 'owner' || !staff.userId || !cred) return fail;
  const now = Date.now();
  if (cred.lockedUntil && cred.lockedUntil > now) return fail;

  if (!pinOk) {
    const tries = cred.failedTries + 1;
    await db.patch(cred._id, tries >= MAX_TRIES ? { failedTries: 0, lockedUntil: now + LOCK_MS } : { failedTries: tries });
    return fail;
  }
  if (cred.failedTries !== 0 || cred.lockedUntil) await db.patch(cred._id, { failedTries: 0, lockedUntil: undefined });
  return { ok: true, token: await createSession(db, staff.userId) };
}

export async function signInWithPassword(db: Db, sql: Sql, a: { email: string; password: string }): Promise<SignInResult> {
  const email = a.email.trim().toLowerCase();
  const allowed = await limit(sql, 'signInPerEmail', email);
  const account = await findPasswordAccount(db, email);
  const ok = await verifySecret(a.password, account?.secretHash);
  if (!allowed.ok || !account || !ok) return fail;
  return { ok: true, token: await createSession(db, account.userId) };
}

function findPasswordAccount(db: Db, email: string) {
  return db
    .query('authAccounts')
    .withIndex('by_provider_account', (q) => q.eq('provider', 'password').eq('accountId', email))
    .unique();
}

/**
 * Creates the account or changes its password, and ends every open session of that person.
 * Only call after an invite or reset code has been checked: nobody can sign up by themselves.
 */
export async function setPassword(db: Db, a: { email: string; name: string; password: string }): Promise<string> {
  const problem = passwordProblem(a.password);
  if (problem) throw new Error(problem);
  const email = a.email.trim().toLowerCase();
  const secretHash = await hashSecret(a.password);
  const account = await findPasswordAccount(db, email);
  if (account) {
    await db.patch(account._id, { secretHash });
    await endAllSessions(db, account.userId);
    return account.userId;
  }
  const userId = await db.insert('users', { email, name: a.name });
  await db.insert('authAccounts', { provider: 'password', accountId: email, userId, secretHash });
  return userId;
}
