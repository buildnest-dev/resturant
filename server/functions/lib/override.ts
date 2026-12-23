import type { Doc, Id } from '../../../convex/_generated/dataModel';
import type { MutationCtx } from '../../runtime/server';
import { limiter } from './limits';
import { verifySecret } from './secrets';

/**
 * A manager or owner PIN typed at the cashier's screen, for a discount above the limit and similar.
 * Returns instead of throwing so wrong tries are still counted. 5 tries per 15 minutes per cashier.
 */
export async function checkOverridePin(
  ctx: MutationCtx,
  actor: Doc<'staff'>,
  pin: string | undefined
): Promise<{ ok: true; approver: Id<'staff'> } | { ok: false; reason: 'OVERRIDE_REQUIRED' | 'OVERRIDE_WRONG' | 'OVERRIDE_LOCKED' }> {
  if (!pin) return { ok: false, reason: 'OVERRIDE_REQUIRED' };
  const limited = await limiter.limit(ctx, 'overridePerStaff', { key: actor._id });
  if (!limited.ok) return { ok: false, reason: 'OVERRIDE_LOCKED' };
  const people = await ctx.db
    .query('staff')
    .withIndex('by_restaurant_staffId', (q) => q.eq('restaurantId', actor.restaurantId))
    .collect();
  let found: Id<'staff'> | null = null;
  // Always compare against every approver so the time taken does not reveal which one matched.
  for (const p of people) {
    if (!p.active || (p.role !== 'manager' && p.role !== 'owner') || p._id === actor._id) continue;
    const cred = await ctx.db
      .query('staffCredentials')
      .withIndex('by_staff', (q) => q.eq('staffDocId', p._id))
      .unique();
    if (cred?.pinHash && (await verifySecret(pin, cred.pinHash)) && !found) found = p._id;
  }
  return found ? { ok: true, approver: found } : { ok: false, reason: 'OVERRIDE_WRONG' };
}
