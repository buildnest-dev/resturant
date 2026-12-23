import { getAuthSessionId, getAuthUserId } from '../../runtime/auth';
import type { Doc, Id } from '../../../convex/_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../../runtime/server';
import { forbidden, notSignedIn } from './errors';
import { sha256Hex } from './secrets';
import type { StaffRole } from './pins';

type Ctx = QueryCtx | MutationCtx;

const HOUR = 3_600_000;
/** Owner sessions last 12 h; PIN staff sessions are one shift, 14 h at most (plan section 5). */
const SESSION_CAP_MS: Record<StaffRole, number> = {
  owner: 12 * HOUR,
  manager: 14 * HOUR,
  cashier: 14 * HOUR,
  kitchen: 14 * HOUR,
  waiter: 14 * HOUR,
};

export interface StaffContext {
  staff: Doc<'staff'>;
  restaurant: Doc<'restaurants'>;
  restaurantId: Id<'restaurants'>;
}

/**
 * The only way a staff function learns its restaurant: from the signed-in staff record.
 * `hostSlug` (the address the browser is on) is an extra check, never a selector.
 * No session, deactivated, wrong address and suspended restaurant all answer the same.
 */
export async function requireStaff(ctx: Ctx, roles: readonly StaffRole[], hostSlug: string): Promise<StaffContext> {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw notSignedIn();
  const staff = await ctx.db
    .query('staff')
    .withIndex('by_userId', (q) => q.eq('userId', userId))
    .first();
  if (!staff || !staff.active) throw notSignedIn();
  const restaurant = await ctx.db.get(staff.restaurantId);
  if (!restaurant || restaurant.status === 'suspended') throw notSignedIn();
  if (restaurant.slug !== hostSlug.trim().toLowerCase()) throw notSignedIn();

  const sessionId = await getAuthSessionId(ctx);
  const session = sessionId ? await ctx.db.get(sessionId) : null;
  if (!session || Date.now() - session._creationTime > SESSION_CAP_MS[staff.role]) throw notSignedIn();

  if (!roles.includes(staff.role)) throw forbidden();
  return { staff, restaurant, restaurantId: restaurant._id };
}

export interface GuestContext {
  restaurantId: Id<'restaurants'>;
  tableId: Id<'tables'>;
  visitId: Id<'visits'>;
  visit: Doc<'visits'>;
  restaurant: Doc<'restaurants'>;
}

/** Guest identity is a visit token only. A closed visit, unknown token or non-live restaurant is refused. */
export async function requireGuest(ctx: Ctx, visitToken: string, hostSlug: string, opts?: { allowClosed?: boolean }): Promise<GuestContext> {
  if (typeof visitToken !== 'string' || visitToken.length < 20 || visitToken.length > 200) throw notSignedIn();
  const hash = await sha256Hex(visitToken);
  const grant = await ctx.db
    .query('guestTokens')
    .withIndex('by_tokenHash', (q) => q.eq('tokenHash', hash))
    .unique();
  if (!grant) throw notSignedIn();
  const visit = await ctx.db.get(grant.visitId);
  if (!visit || (visit.closedAt !== undefined && !opts?.allowClosed)) throw notSignedIn();
  const restaurant = await ctx.db.get(visit.restaurantId);
  if (!restaurant || restaurant.status !== 'live') throw notSignedIn();
  if (restaurant.slug !== hostSlug.trim().toLowerCase()) throw notSignedIn();
  return { restaurantId: restaurant._id, tableId: visit.tableId, visitId: visit._id, visit, restaurant };
}
