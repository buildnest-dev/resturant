/**
 * Sign-in and sign-out. Failures that must be counted (wrong PIN, wrong code) are RETURNED as
 * {ok:false}: a thrown error would roll back the failed-try counter with everything else.
 */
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
import { DEVICE_SESSION_MS } from './lib/tenant';

const RESET_MS = 60 * 60_000;
const SIGN_IN_FAILED = 'Wrong Staff ID, PIN or address.';

type Reply = { ok: true; token: string } | { ok: false; message: string };

/** The runner's own database handle: these functions share it with the session code. */
const raw = (ctx: unknown) => ctx as { db: Db; sql: Sql };

function checkPassword(password: string) {
  const problem = passwordProblem(password);
  if (problem) throw new ConvexError(problem);
}

export const staffPin = mutation({
  args: { slug: v.string(), staffId: v.string(), pin: v.string() },
  handler: async (ctx, a): Promise<Reply> => {
    const result = await ctx.runMutation(internal.staffAuth.verifyPin, a);
    if (!result.ok) return { ok: false as const, message: SIGN_IN_FAILED };
    return { ok: true as const, token: await createSession(raw(ctx).db, result.userId) };
  },
});

export const password = mutation({
  args: { email: v.string(), password: v.string() },
  handler: async (ctx, a): Promise<Reply> => {
    const result = await signInWithPassword(raw(ctx).db, raw(ctx).sql, a);
    return result.ok ? result : { ok: false as const, message: 'Wrong e-mail or password.' };
  },
});

/** Pairs a kitchen screen with the code a manager made. The code works once, for 10 minutes. */
export const kitchenDevice = mutation({
  args: { slug: v.string(), code: v.string() },
  handler: async (ctx, a): Promise<Reply> => {
    const userId = await ctx.runMutation(internal.devices.claim, a);
    if (!userId) return { ok: false as const, message: 'That code did not work. Ask your manager for a new one.' };
    return { ok: true as const, token: await createSession(raw(ctx).db, userId, DEVICE_SESSION_MS) };
  },
});

/** First password for a ZAQSA team member, from the invite link. */
export const teamSetup = mutation({
  args: { email: v.string(), code: v.string(), password: v.string() },
  handler: async (ctx, a): Promise<Reply> => {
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
  handler: async (ctx, a): Promise<Reply> => {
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
  handler: async (ctx, a): Promise<{ ok: true }> => {
    const email = a.email.trim().toLowerCase();
    const { db, sql } = raw(ctx);
    if (!(await limit(sql, 'resetPerEmail', email)).ok) return { ok: true as const };
    if (!(await findPasswordAccount(db, email))) return { ok: true as const };
    // The link goes to the person's own address, worked out here and never taken from the browser.
    const base = process.env.ZAQSA_BASE_DOMAIN ?? 'zaqsa.com';
    const owner = (await db.query('staff').withIndex('by_email', (q) => q.eq('email', email)).collect()).find((s) => s.role === 'owner' && s.active);
    const restaurant = owner ? await db.get(owner.restaurantId) : null;
    const member = restaurant ? null : await db.query('platformUsers').withIndex('by_email', (q) => q.eq('email', email)).unique();
    const host = restaurant ? `${restaurant.slug}.restaurant.${base}` : member?.active ? `team.restaurants.${base}` : null;
    if (!host) return { ok: true as const };
    const old = await db.query('authResetCodes').withIndex('by_email', (q) => q.eq('email', email)).collect();
    for (const row of old) await db.delete(row._id);
    const code = randomCode(8);
    await db.insert('authResetCodes', { email, codeHash: await hashCode(email, code), expiresAt: Date.now() + RESET_MS });
    await ctx.scheduler.runAfter(0, internal.email.send, {
      to: email,
      subject: 'Reset your ZAQSA password',
      html: `<p><a href="${escapeHtml(`https://${host}/reset-password?email=${encodeURIComponent(email)}&code=${code}`)}">Choose a new password</a>. The link works once, for 1 hour. If you did not ask for it, ignore this e-mail.</p>`,
    });
    return { ok: true as const };
  },
});

export const reset = mutation({
  args: { email: v.string(), code: v.string(), password: v.string() },
  handler: async (ctx, a): Promise<Reply> => {
    checkPassword(a.password);
    const email = a.email.trim().toLowerCase();
    const { db, sql } = raw(ctx);
    const failed = { ok: false as const, message: 'That link did not work. Ask for a new one.' };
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
