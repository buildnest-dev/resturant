import { v } from 'convex/values';
import { internalAction } from '../runtime/server';
import { escapeHtml, sendEmail } from './lib/brevo';

export const sendTeamInvite = internalAction({
  args: { to: v.string(), name: v.string(), link: v.string() },
  handler: async (_ctx, a) => {
    const html =
      `<p>Hello ${escapeHtml(a.name)},</p>` +
      `<p>You have been added to the ZAQSA team. Open this link to choose your password. It works for 24 hours.</p>` +
      `<p><a href="${escapeHtml(a.link)}">Set up my account</a></p>`;
    return await sendEmail({ to: a.to, subject: 'Set up your ZAQSA team account', html });
  },
});

export const sendOwnerInvite = internalAction({
  args: { to: v.string(), name: v.string(), restaurantName: v.string(), link: v.string() },
  handler: async (_ctx, a) => {
    const html =
      `<p>Hello ${escapeHtml(a.name)},</p>` +
      `<p>${escapeHtml(a.restaurantName)} is ready on ZAQSA. Open this link to choose your password. It works for 24 hours.</p>` +
      `<p><a href="${escapeHtml(a.link)}">Set up my account</a></p>`;
    return await sendEmail({ to: a.to, subject: `Set up ${a.restaurantName} on ZAQSA`, html });
  },
});

export const send = internalAction({
  args: { to: v.string(), subject: v.string(), html: v.string() },
  handler: async (_ctx, a) => sendEmail(a),
});
