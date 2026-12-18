import { convexAuth, createAccount, retrieveAccount, modifyAccountCredentials } from '@convex-dev/auth/server';
import { ConvexCredentials } from '@convex-dev/auth/providers/ConvexCredentials';
import { Email } from '@convex-dev/auth/providers/Email';
import { Password } from '@convex-dev/auth/providers/Password';
import { ConvexError } from 'convex/values';
import { internal } from './_generated/api';
import { sendEmail } from './lib/brevo';
import { passwordProblem } from './lib/pins';
import { randomCode } from './lib/secrets';

const HOUR = 3_600_000;
const str = (x: unknown) => (typeof x === 'string' ? x : '');
const SIGN_IN_FAILED = 'Wrong Staff ID, PIN or address.';

/** Password reset code by e-mail through Brevo (owner and team accounts). */
const BrevoResetCode = Email({
  id: 'brevo-reset',
  maxAge: 15 * 60,
  async generateVerificationToken() {
    return randomCode(8);
  },
  async sendVerificationRequest({ identifier, token }) {
    await sendEmail({
      to: identifier,
      subject: 'Your ZAQSA password reset code',
      html: `<p>Your reset code is <b>${token}</b>. It works for 15 minutes. If you did not ask for it, ignore this e-mail.</p>`,
    });
  },
});

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    // Owner and team sign-in. Nobody can sign UP here; accounts start from an invite (`owner-setup`).
    Password({
      profile() {
        throw new ConvexError('Sign-up is by invitation only.');
      },
      validatePasswordRequirements(password) {
        const problem = passwordProblem(password);
        if (problem) throw new ConvexError(problem);
      },
      reset: BrevoResetCode,
    }),

    // Manager, cashier, kitchen, waiter: { slug, staffId, pin }
    ConvexCredentials({
      id: 'staff-pin',
      authorize: async (credentials, ctx) => {
        const result = await ctx.runMutation(internal.staffAuth.verifyPin, {
          slug: str(credentials.slug),
          staffId: str(credentials.staffId),
          pin: str(credentials.pin),
        });
        if (!result.ok) throw new ConvexError(SIGN_IN_FAILED);
        return { userId: result.userId };
      },
    }),

    // ZAQSA team first-time password from the invite link: { email, code, password }
    ConvexCredentials({
      id: 'team-setup',
      authorize: async (credentials, ctx) => {
        const email = str(credentials.email).trim().toLowerCase();
        const password = str(credentials.password);
        const problem = passwordProblem(password);
        if (problem) throw new ConvexError(problem);
        const invite = await ctx.runMutation(internal.platformAuth.checkTeamInvite, { email, code: str(credentials.code) });
        if (!invite) throw new ConvexError('That invite did not work. Ask for a new one.');
        const existing = await retrieveAccount(ctx, { provider: 'password', account: { id: email } }).catch(() => null);
        let userId;
        if (existing) {
          await modifyAccountCredentials(ctx, { provider: 'password', account: { id: email, secret: password } });
          userId = existing.user._id;
        } else {
          const created = await createAccount(ctx, {
            provider: 'password',
            account: { id: email, secret: password },
            profile: { email, name: invite.name },
          });
          userId = created.user._id;
        }
        await ctx.runMutation(internal.platformAuth.finishTeamSetup, { memberId: invite.memberId, userId });
        return { userId };
      },
    }),

    // Owner first-time password from the invite link: { slug, email, code, password }
    ConvexCredentials({
      id: 'owner-setup',
      authorize: async (credentials, ctx) => {
        const email = str(credentials.email).trim().toLowerCase();
        const password = str(credentials.password);
        const problem = passwordProblem(password);
        if (problem) throw new ConvexError(problem);
        const invite = await ctx.runMutation(internal.staffAuth.checkOwnerInvite, {
          slug: str(credentials.slug),
          email,
          code: str(credentials.code),
        });
        if (!invite) throw new ConvexError('That invite did not work. Ask ZAQSA for a new one.');

        const existing = await retrieveAccount(ctx, { provider: 'password', account: { id: email } }).catch(() => null);
        let userId;
        if (existing) {
          await modifyAccountCredentials(ctx, { provider: 'password', account: { id: email, secret: password } });
          userId = existing.user._id;
        } else {
          const created = await createAccount(ctx, {
            provider: 'password',
            account: { id: email, secret: password },
            profile: { email, name: invite.name },
          });
          userId = created.user._id;
        }
        await ctx.runMutation(internal.staffAuth.finishOwnerSetup, { staffDocId: invite.staffDocId, userId });
        return { userId };
      },
    }),
  ],
  session: { totalDurationMs: 14 * HOUR, inactiveDurationMs: 14 * HOUR },
});
