import { getAuthSessionId, getAuthUserId } from '@convex-dev/auth/server';
import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { forbidden, notSignedIn } from './errors';

type Ctx = QueryCtx | MutationCtx;
const HOUR = 3_600_000;

/**
 * ZAQSA team only. Needs: a signed-in team account, active, and an approval for THIS session
 * (the approval code step from admin.zaqsa.com). Team functions never read orders or bills.
 */
export async function requireTeam(ctx: Ctx, opts?: { skipApproval?: boolean }): Promise<Doc<'platformUsers'>> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw notSignedIn();
  const member = await ctx.db
    .query('platformUsers')
    .filter((q) => q.eq(q.field('userId'), userId))
    .first();
  if (!member || !member.active) throw notSignedIn();
  const sessionId = await getAuthSessionId(ctx);
  const session = sessionId ? await ctx.db.get(sessionId) : null;
  if (!session || Date.now() - session._creationTime > 12 * HOUR) throw notSignedIn();
  if (!opts?.skipApproval) {
    const approval = await ctx.db
      .query('teamApprovals')
      .withIndex('by_session', (q) => q.eq('sessionId', session._id))
      .first();
    if (!approval) throw forbidden();
  }
  return member;
}
