/**
 * Owner and team passwords. Every failure RETURNS {ok:false} so failed tries are saved.
 * Call these inside `database.write`.
 */
import { passwordProblem } from '../functions/lib/pins.ts';
import { hashSecret, verifySecret } from '../functions/lib/secrets.ts';
import type { Db, Sql } from '../db/context.ts';
import { limit } from '../ratelimit.ts';
import { createSession, endAllSessions } from './sessions.ts';

export type SignInResult = { ok: true; token: string } | { ok: false };

export async function signInWithPassword(db: Db, sql: Sql, a: { email: string; password: string }): Promise<SignInResult> {
  const email = a.email.trim().toLowerCase();
  const allowed = await limit(sql, 'signInPerEmail', email);
  const account = await findPasswordAccount(db, email);
  const ok = await verifySecret(a.password, account?.secretHash);
  if (!allowed.ok || !account || !ok) return { ok: false };
  return { ok: true, token: await createSession(db, account.userId) };
}

export function findPasswordAccount(db: Db, email: string) {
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
