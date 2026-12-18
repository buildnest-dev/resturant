import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { writeAudit } from './lib/audit';
import { notFound } from './lib/errors';
import { ensureOpenVisit } from './lib/orders';
import { requireStaff } from './lib/tenant';

const ALL_STAFF = ['owner', 'manager', 'cashier', 'kitchen', 'waiter'] as const;

/** The floor: every table with what is happening at it. QR tokens only go to owner and manager. */
export const floor = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, ALL_STAFF, a.hostSlug);
    const canSeeQr = staff.role === 'owner' || staff.role === 'manager';
    const tables = await ctx.db
      .query('tables')
      .withIndex('by_restaurant_number', (q) => q.eq('restaurantId', restaurantId))
      .collect();
    const visits = new Map<string, { diners: string[]; groupMode: boolean; splitCount: number; openedAt: number }>();
    for (const t of tables) {
      if (!t.currentVisitId) continue;
      const vis = await ctx.db.get(t.currentVisitId);
      if (vis && vis.closedAt === undefined) {
        visits.set(t._id, { diners: vis.diners, groupMode: vis.groupMode, splitCount: vis.splitCount, openedAt: vis.openedAt });
      }
    }
    return tables
      .filter((t) => t.active)
      .map((t) => {
        const vis = visits.get(t._id);
        return {
          number: t.number,
          label: t.label,
          seats: t.seats,
          status: t.status,
          occupied: Boolean(vis),
          seatedAt: vis?.openedAt,
          diners: vis?.diners ?? [],
          groupMode: vis?.groupMode ?? false,
          splitCount: vis?.splitCount ?? 1,
          qrToken: canSeeQr ? t.qrToken : undefined,
        };
      });
  },
});

/** A waiter (or cashier, manager, owner) opens a table for guests. Nickname only, never a phone number. */
export const seat = mutation({
  args: { hostSlug: v.string(), tableNumber: v.number(), nickname: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, ['owner', 'manager', 'cashier', 'waiter'], a.hostSlug);
    const table = await ctx.db
      .query('tables')
      .withIndex('by_restaurant_number', (q) => q.eq('restaurantId', restaurantId).eq('number', a.tableNumber))
      .unique();
    if (!table || !table.active) throw notFound();
    const visit = await ensureOpenVisit(ctx, table, 'staff');
    const nick = (a.nickname ?? '').trim().slice(0, 30);
    if (nick && !visit.diners.includes(nick) && visit.diners.length < 12) {
      await ctx.db.patch(visit._id, { diners: [...visit.diners, nick] });
    }
    await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'table.seated', target: `T${table.number}` });
    return { tableNumber: table.number };
  },
});

