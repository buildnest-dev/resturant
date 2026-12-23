import { v } from 'convex/values';
import { getAuthSessionId, getAuthUserId } from '../runtime/auth';
import { internal } from '../runtime/api';
import { action, internalMutation, mutation, query } from '../runtime/server';
import { checkApprovalCode, requestApproval } from './lib/approval';
import { limiter } from './lib/limits';
import { hashCode, randomCode } from './lib/secrets';
import { requireTeam } from './lib/team';

const DAY = 86_400_000;

/**
 * Add (or re-invite) a ZAQSA team member. Internal: only run from the Convex dashboard or CLI.
 *   npx convex run platformAuth:inviteTeam '{"email":"person@example.com","name":"Person"}'
 */
export const inviteTeam = internalMutation({
  args: { email: v.string(), name: v.string() },
  handler: async (ctx, a) => {
    const email = a.email.trim().toLowerCase();
    let member = await ctx.db.query('platformUsers').withIndex('by_email', (q) => q.eq('email', email)).unique();
    if (!member) {
      const id = await ctx.db.insert('platformUsers', { email, name: a.name, platformRole: 'team', active: true });
      member = (await ctx.db.get(id))!;
    } else if (!member.active) await ctx.db.patch(member._id, { active: true });
    const code = randomCode(8);
    const old = await ctx.db.query('teamInvites').withIndex('by_email', (q) => q.eq('email', email)).collect();
    for (const o of old) await ctx.db.delete(o._id);
    await ctx.db.insert('teamInvites', { email, codeHash: await hashCode(email, code), expiresAt: Date.now() + DAY });
    const base = process.env.ZAQSA_BASE_DOMAIN ?? 'zaqsa.com';
    const link = `https://team.restaurants.${base}/setup-team?email=${encodeURIComponent(email)}&code=${code}`;
    await ctx.scheduler.runAfter(0, internal.email.sendTeamInvite, { to: email, name: a.name, link });
    return { setupCode: code, expiresInHours: 24 };
  },
});

/** Called by the `team-setup` sign-in. Returns null for every failure. */
export const checkTeamInvite = internalMutation({
  args: { email: v.string(), code: v.string() },
  handler: async (ctx, a) => {
    const email = a.email.trim().toLowerCase();
    const limited = await limiter.limit(ctx, 'teamSetupPerEmail', { key: email });
    if (!limited.ok) return null;
    const member = await ctx.db.query('platformUsers').withIndex('by_email', (q) => q.eq('email', email)).unique();
    const invite = await ctx.db.query('teamInvites').withIndex('by_email', (q) => q.eq('email', email)).first();
    if (!member || !member.active || !invite || invite.expiresAt < Date.now()) return null;
    if (invite.codeHash !== (await hashCode(email, a.code))) return null;
    return { memberId: member._id, name: member.name };
  },
});

export const finishTeamSetup = internalMutation({
  args: { memberId: v.id('platformUsers'), userId: v.id('users') },
  handler: async (ctx, a) => {
    const member = await ctx.db.get(a.memberId);
    if (!member) return;
    await ctx.db.patch(member._id, { userId: a.userId });
    const invites = await ctx.db.query('teamInvites').withIndex('by_email', (q) => q.eq('email', member.email)).collect();
    for (const i of invites) await ctx.db.delete(i._id);
  },
});

/** Who am I as a team member, and has this session been approved yet? */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    const member = await ctx.db.query('platformUsers').filter((q) => q.eq(q.field('userId'), userId)).first();
    if (!member || !member.active) return null;
    const sessionId = await getAuthSessionId(ctx);
    const approval = sessionId ? await ctx.db.query('teamApprovals').withIndex('by_session', (q) => q.eq('sessionId', sessionId)).first() : null;
    return { name: member.name, email: member.email, approved: Boolean(approval) };
  },
});

export const precheckRequest = internalMutation({
  args: { userId: v.id('users') },
  handler: async (ctx, a) => {
    const member = await ctx.db.query('platformUsers').filter((q) => q.eq(q.field('userId'), a.userId)).first();
    if (!member || !member.active) return null;
    const limited = await limiter.limit(ctx, 'teamRequestPerUser', { key: String(a.userId) });
    return limited.ok ? { email: member.email, name: member.name } : null;
  },
});

export const precheckApproval = internalMutation({
  args: { userId: v.id('users') },
  handler: async (ctx, a) => {
    const member = await ctx.db.query('platformUsers').filter((q) => q.eq(q.field('userId'), a.userId)).first();
    if (!member || !member.active) return { ok: false as const, email: '' };
    const limited = await limiter.limit(ctx, 'teamApprovePerUser', { key: String(a.userId) });
    return limited.ok ? { ok: true as const, email: member.email } : { ok: false as const, email: '' };
  },
});

export const recordApproval = internalMutation({
  args: { userId: v.id('users'), sessionId: v.id('authSessions') },
  handler: async (ctx, a) => {
    const existing = await ctx.db.query('teamApprovals').withIndex('by_session', (q) => q.eq('sessionId', a.sessionId)).first();
    if (!existing) await ctx.db.insert('teamApprovals', { userId: a.userId, sessionId: a.sessionId, approvedAt: Date.now() });
  },
});

/** Puts this sign-in in front of an admin on admin.zaqsa.com. */
export const request = action({
  args: { device: v.string() },
  handler: async (ctx, a): Promise<{ ok: boolean; message?: string }> => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return { ok: false, message: 'Sign in first.' };
    const who = await ctx.runMutation(internal.platformAuth.precheckRequest, { userId });
    if (!who) return { ok: false, message: 'That did not work. Wait a few minutes and try again.' };
    const result = await requestApproval({ ...who, device: a.device });
    if (result.ok) return { ok: true };
    return { ok: false, message: result.reason === 'WAIT' ? 'The last request was refused. Try again in 5 minutes.' : 'Approval is not set up on this server.' };
  },
});

/** Enter the approval code for this session. Wrong codes count toward a lockout; the answer never says which part failed. */
export const approve = action({
  args: { code: v.string() },
  handler: async (ctx, a): Promise<{ ok: boolean; message?: string }> => {
    const userId = await getAuthUserId(ctx);
    const sessionId = await getAuthSessionId(ctx);
    if (!userId || !sessionId) return { ok: false, message: 'Sign in first.' };
    const pre = await ctx.runMutation(internal.platformAuth.precheckApproval, { userId });
    if (!pre.ok) return { ok: false, message: 'That did not work. Wait a few minutes and try again.' };
    const result = await checkApprovalCode(a.code, pre.email);
    if (!result.ok) {
      return { ok: false, message: result.reason === 'NOT_CONFIGURED' ? 'Approval is not set up on this server.' : 'That code is not right.' };
    }
    await ctx.runMutation(internal.platformAuth.recordApproval, { userId, sessionId });
    return { ok: true };
  },
});

export const endApproval = mutation({
  args: {},
  handler: async (ctx) => {
    const member = await requireTeam(ctx, { skipApproval: true });
    void member;
    const sessionId = await getAuthSessionId(ctx);
    const rows = sessionId ? await ctx.db.query('teamApprovals').withIndex('by_session', (q) => q.eq('sessionId', sessionId)).collect() : [];
    for (const r of rows) await ctx.db.delete(r._id);
  },
});
