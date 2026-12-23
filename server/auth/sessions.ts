/** Sign-in sessions. The browser holds a random token; only its hash is stored. */
import { randomToken, sha256Hex } from '../functions/lib/secrets.ts';
import type { Db } from '../db/context.ts';

/** One shift. Shorter per-role limits are enforced where the staff record is read. */
export const SESSION_MS = 14 * 3_600_000;

export async function createSession(db: Db, userId: string, lastsMs = SESSION_MS): Promise<string> {
  const token = randomToken(43);
  await db.insert('authSessions', { userId, tokenHash: await sha256Hex(token), expiresAt: Date.now() + lastsMs });
  return token;
}

export async function findSession(db: Db, token: unknown): Promise<{ userId: string; sessionId: string } | null> {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
  const hash = await sha256Hex(token);
  const session = await db.query('authSessions').withIndex('by_tokenHash', (q) => q.eq('tokenHash', hash)).unique();
  if (!session || session.expiresAt <= Date.now()) return null;
  return { userId: session.userId, sessionId: session._id };
}

export async function endSession(db: Db, token: unknown): Promise<void> {
  const found = await findSession(db, token);
  if (found) await db.delete(found.sessionId);
}

/** Signs a person out everywhere, for a password or PIN reset and for deactivation. */
export async function endAllSessions(db: Db, userId: string): Promise<void> {
  const rows = await db.query('authSessions').withIndex('userId', (q) => q.eq('userId', userId)).collect();
  for (const row of rows) await db.delete(row._id);
}
