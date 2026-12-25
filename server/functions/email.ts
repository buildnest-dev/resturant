import { v } from 'convex/values';
import { internal } from '../runtime/api';
import { internalAction, internalMutation, type ActionCtx } from '../runtime/server';
import { escapeHtml, sendEmail } from './lib/brevo';

/** Log first, then send. Never throws: a failed send must not break the step that asked for it. */
async function deliver(ctx: ActionCtx, mail: { to: string; subject: string; html: string }): Promise<boolean> {
  const id = await ctx.runMutation(internal.email.logQueued, { to: mail.to, subject: mail.subject });
  let status = 'failed';
  let error: string | undefined;
  try {
    status = (await sendEmail(mail)) ? 'sent' : 'skipped';
  } catch (e) {
    error = (e instanceof Error ? e.message : String(e)).slice(0, 200);
    console.error('e-mail failed:', error);
  }
  await ctx.runMutation(internal.email.logResult, { id, status, error });
  return status === 'sent';
}

export const logQueued = internalMutation({
  args: { to: v.string(), subject: v.string() },
  handler: async (ctx, a) => ctx.db.insert('outbox', { to: a.to, subject: a.subject, status: 'queued', createdAt: Date.now() }),
});

export const logResult = internalMutation({
  args: { id: v.id('outbox'), status: v.string(), error: v.optional(v.string()) },
  handler: async (ctx, a) => ctx.db.patch(a.id, { status: a.status, error: a.error }),
});

export const sendTeamInvite = internalAction({
  args: { to: v.string(), name: v.string(), link: v.string() },
  handler: async (ctx, a): Promise<boolean> => {
    const html =
      `<p>Hello ${escapeHtml(a.name)},</p>` +
      `<p>You have been added to the ZAQSA team. Open this link to choose your password. It works for 24 hours.</p>` +
      `<p><a href="${escapeHtml(a.link)}">Set up my account</a></p>`;
    return await deliver(ctx, { to: a.to, subject: 'Set up your ZAQSA team account', html });
  },
});

export const sendOwnerInvite = internalAction({
  args: { to: v.string(), name: v.string(), restaurantName: v.string(), link: v.string() },
  handler: async (ctx, a): Promise<boolean> => {
    const html =
      `<p>Hello ${escapeHtml(a.name)},</p>` +
      `<p>${escapeHtml(a.restaurantName)} is ready on ZAQSA. Open this link to choose your password. It works for 24 hours.</p>` +
      `<p><a href="${escapeHtml(a.link)}">Set up my account</a></p>`;
    return await deliver(ctx, { to: a.to, subject: `Set up ${a.restaurantName} on ZAQSA`, html });
  },
});

export const send = internalAction({
  args: { to: v.string(), subject: v.string(), html: v.string() },
  handler: async (ctx, a): Promise<boolean> => deliver(ctx, a),
});
