import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';

export async function writeAudit(
  ctx: MutationCtx,
  entry: {
    restaurantId: Id<'restaurants'>;
    actorStaffId?: Id<'staff'>;
    action: string;
    target: string;
    detail?: string;
    overrideBy?: Id<'staff'>;
  }
) {
  await ctx.db.insert('auditLog', { detail: '', ...entry, createdAt: Date.now() });
}
