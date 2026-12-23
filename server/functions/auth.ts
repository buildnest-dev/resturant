/**
 * Sign-in and sign-out. Failures that must be counted (wrong PIN, wrong code) are RETURNED as
 * {ok:false}: a thrown error would roll back the failed-try counter with everything else.
 */
import { makeFunctionReference } from 'convex/server';
import { ConvexError, v } from 'convex/values';
import { findPasswordAccount, setPassword, signInWithPassword } from '../auth/signIn';
import { createSession } from '../auth/sessions';
import type { Db, Sql } from '../db/context';
import { limit } from '../ratelimit';
import { internal } from '../runtime/api';
import { getAuthSessionId } from '../runtime/auth';
import { mutation } from '../runtime/server';
import { escapeHtml } from './lib/brevo';
import { passwordProblem } from './lib/pins';
import { hashCode, randomCode } from './lib/secrets';

const RESET_MS = 15 * 60_000;
// Not in the old generated types, so named here.
const sendMail = makeFunctionReference<'action', { to: string; subject: string; html: string }>('email:send');
const SIGN_IN_FAILED = 'Wrong Staff ID, PIN or address.';

/** The runner's own database handle: these functions share it with the session code. */
const raw = (ctx: unknown) => ctx as { db: Db; sql: Sql };

function checkPassword(password: string) {
  const problem = passwordProblem(password);
  if (problem) throw new ConvexError(problem);
}

export const staffPin = mutation({
  args: { slug: v.string(), staffId: v.string(), pin: v.string() },
  handler: async (ctx, a) => {
    const result = await ctx.runMutation(internal.staffAuth.verifyPin, a);
    if (!result.ok) return { ok: false as const, message: SIGN_IN_FAILED };
    return { ok: true as const, token: await createSession(raw(ctx).db, result.userId) };
  },
});

export const password = mutation({
  args: { email: v.string(), password: v.string() },
  handler: async (ctx, a) => {
    const result = await signInWithPassword(raw(ctx).db, raw(ctx).sql, a);
    return result.ok ? result : { ok: false as const, message: 'Wrong e-mail or password.' };
  },
});

/** First password for a ZAQSA team member, from the invite link. */
export const teamSetup = mutation({
  args: { email: v.string(), code: v.string(), password: v.string() },
  handler: async (ctx, a) => {
    checkPassword(a.password);
    const email = a.email.trim().toLowerCase();
    const invite = await ctx.runMutation(internal.platformAuth.checkTeamInvite, { email, code: a.code });
    if (!invite) return { ok: false as const, message: 'That invite did not work. Ask for a new one.' };
    const { db } = raw(ctx);
    const userId = await setPassword(db, { email, name: invite.name, password: a.password });
    await ctx.runMutation(internal.platformAuth.finishTeamSetup, { memberId: invite.memberId, userId: userId as never });
    return { ok: true as const, token: await createSession(db, userId) };
  },
});

/** First password for a restaurant owner, from the invite link. */
export const ownerSetup = mutation({
  args: { slug: v.string(), email: v.string(), code: v.string(), password: v.string() },
  handler: async (ctx, a) => {
    checkPassword(a.password);
    const email = a.email.trim().toLowerCase();
    const invite = await ctx.runMutation(internal.staffAuth.checkOwnerInvite, { slug: a.slug, email, code: a.code });
    if (!invite) return { ok: false as const, message: 'That invite did not work. Ask ZAQSA for a new one.' };
    const { db } = raw(ctx);
    const userId = await setPassword(db, { email, name: invite.name, password: a.password });
    await ctx.runMutation(internal.staffAuth.finishOwnerSetup, { staffDocId: invite.staffDocId, userId: userId as never });
    return { ok: true as const, token: await createSession(db, userId) };
  },
});

/** Always answers ok, so this cannot be used to find out which e-mails have an account. */
export const requestReset = mutation({
  args: { email: v.string() },
  handler: async (ctx, a) => {
    const email = a.email.trim().toLowerCase();
    const { db, sql } = raw(ctx);
    if (!(await limit(sql, 'resetPerEmail', email)).ok) return { ok: true as const };
    if (!(await findPasswordAccount(db, email))) return { ok: true as const };
    const old = await db.query('authResetCodes').withIndex('by_email', (q) => q.eq('email', email)).collect();
    for (const row of old) await db.delete(row._id);
    const code = randomCode(8);
    await db.insert('authResetCodes', { email, codeHash: await hashCode(email, code), expiresAt: Date.now() + RESET_MS });
    await ctx.scheduler.runAfter(0, sendMail, {
      to: email,
      subject: 'Your ZAQSA password reset code',
      html: `<p>Your reset code is <b>${escapeHtml(code)}</b>. It works for 15 minutes. If you did not ask for it, ignore this e-mail.</p>`,
    });
    return { ok: true as const };
  },
});

export const reset = mutation({
  args: { email: v.string(), code: v.string(), password: v.string() },
  handler: async (ctx, a) => {
    checkPassword(a.password);
    const email = a.email.trim().toLowerCase();
    const { db, sql } = raw(ctx);
    const failed = { ok: false as const, message: 'That code did not work. Ask for a new one.' };
    if (!(await limit(sql, 'resetCheckPerEmail', email)).ok) return failed;
    const row = await db.query('authResetCodes').withIndex('by_email', (q) => q.eq('email', email)).first();
    if (!row || row.expiresAt < Date.now() || row.codeHash !== (await hashCode(email, a.code))) return failed;
    const account = await findPasswordAccount(db, email);
    if (!account) return failed;
    await db.delete(row._id);
    const userId = await setPassword(db, { email, name: '', password: a.password }); // ends every open session
    return { ok: true as const, token: await createSession(db, userId) };
  },
});

export const signOut = mutation({
  args: {},
  handler: async (ctx) => {
    const sessionId = await getAuthSessionId(ctx);
    if (sessionId) await raw(ctx).db.delete(sessionId);
  },
});
