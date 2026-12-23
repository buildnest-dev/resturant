/** Who is calling. The runner resolves the session token and puts both ids on `ctx.auth`. */
import type { Id } from '../../convex/_generated/dataModel';

export interface Identity {
  userId: string;
  sessionId: string;
}

const identityOf = (ctx: object) => (ctx as { auth?: { identity: Identity | null } }).auth?.identity ?? null;

export async function getAuthUserId(ctx: object): Promise<Id<'users'> | null> {
  return (identityOf(ctx)?.userId ?? null) as Id<'users'> | null;
}
export async function getAuthSessionId(ctx: object): Promise<Id<'authSessions'> | null> {
  return (identityOf(ctx)?.sessionId ?? null) as Id<'authSessions'> | null;
}
