import { v } from 'convex/values';
import { mutation, query } from '../runtime/server';
import { notFound } from './lib/errors';
import { requireStaff } from './lib/tenant';

const ALL = ['owner', 'manager', 'cashier', 'kitchen', 'waiter'] as const;
const FRESH_MS = 30 * 60_000;

/** Alerts meant for my role that I have not dismissed. Live, so the bell updates by itself. */
export const mine = query({
  args: { hostSlug: v.string() },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, ALL, a.hostSlug);
    const rows = await ctx.db
      .query('alerts')
      .withIndex('by_restaurant_created', (q) => q.eq('restaurantId', restaurantId).gt('createdAt', Date.now() - FRESH_MS))
      .order('desc')
      .take(50);
    const out: { id: typeof rows[number]['_id']; kind: string; text: string; createdAt: number }[] = [];
    for (const al of rows) {
      if (!al.roles.includes(staff.role) || al.dismissedBy?.includes(staff._id)) continue;
      let text = 'Needs attention';
      if (al.kind === 'late_order' || al.kind === 'ready_waiting') {
        const order = await ctx.db.get(al.targetId as never) as { kotNumber: number; tableId?: never; customerLabel?: string } | null;
        const table = order?.tableId ? ((await ctx.db.get(order.tableId)) as { number: number } | null) : null;
        const where = table ? `Table ${table.number}` : (order?.customerLabel ?? 'a table');
        text = al.kind === 'late_order' ? `Order #${order?.kotNumber ?? ''} for ${where} is running late` : `Order #${order?.kotNumber ?? ''} for ${where} is ready and waiting ${order?.customerLabel ? 'for pickup' : 'to be served'}`;
      } else if (al.kind === 'request_open') {
        const req = await ctx.db.get(al.targetId as never) as { label: string; tableId: never } | null;
        const table = req ? ((await ctx.db.get(req.tableId)) as { number: number } | null) : null;
        text = `Table ${table?.number ?? ''} is still waiting: ${req?.label ?? 'request'}`;
      }
      out.push({ id: al._id, kind: al.kind, text, createdAt: al.createdAt });
    }
    return out;
  },
});

export const dismiss = mutation({
  args: { hostSlug: v.string(), alertId: v.id('alerts') },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, ALL, a.hostSlug);
    const al = await ctx.db.get(a.alertId);
    if (!al || al.restaurantId !== restaurantId) throw notFound();
    if (!al.dismissedBy?.includes(staff._id)) await ctx.db.patch(al._id, { dismissedBy: [...(al.dismissedBy ?? []), staff._id] });
  },
});
