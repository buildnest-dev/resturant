import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import { writeAudit } from './lib/audit';
import { badInput, notFound } from './lib/errors';
import { closeVisit } from './lib/closeTable';
import { ensureOpenVisit } from './lib/orders';
import { randomToken } from './lib/secrets';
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
/** Cashier closes a table once it is paid (or nothing was billed). The visit ends and the table is free again. */
export const close = mutation({
  args: { hostSlug: v.string(), tableNumber: v.number() },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, ['owner', 'manager', 'cashier'], a.hostSlug);
    const table = await ctx.db
      .query('tables')
      .withIndex('by_restaurant_number', (q) => q.eq('restaurantId', restaurantId).eq('number', a.tableNumber))
      .unique();
    if (!table || !table.currentVisitId) throw notFound();
    const visit = await ctx.db.get(table.currentVisitId);
    if (!visit || visit.closedAt !== undefined) throw notFound();

    await closeVisit(ctx, table, visit);
    await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'table.closed', target: `T${table.number}` });
  },
});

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


// ---------- Table management (owner and manager) ----------
const MANAGE = ['owner', 'manager'] as const;

const tableAt = async (ctx: any, restaurantId: any, number: number) => {
  const t = await ctx.db
    .query('tables')
    .withIndex('by_restaurant_number', (q: any) => q.eq('restaurantId', restaurantId).eq('number', number))
    .unique();
  if (!t) throw notFound();
  return t;
};

export const add = mutation({
  args: { hostSlug: v.string(), seats: v.number(), label: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, MANAGE, a.hostSlug);
    if (!Number.isInteger(a.seats) || a.seats < 1 || a.seats > 30) throw badInput('Seats must be 1 to 30.');
    const all = await ctx.db.query('tables').withIndex('by_restaurant_number', (q) => q.eq('restaurantId', restaurantId)).collect();
    if (all.length >= 100) throw badInput('A restaurant can have up to 100 tables.');
    const number = Math.max(0, ...all.map((t) => t.number)) + 1;
    await ctx.db.insert('tables', {
      restaurantId, number, label: (a.label ?? '').trim().slice(0, 20) || `T${number}`, seats: a.seats,
      qrToken: randomToken(24), status: 'free', active: true,
    });
    await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'table.added', target: `T${number}` });
    return number;
  },
});

export const update = mutation({
  args: { hostSlug: v.string(), tableNumber: v.number(), seats: v.number(), label: v.optional(v.string()), active: v.boolean() },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, MANAGE, a.hostSlug);
    const t = await tableAt(ctx, restaurantId, a.tableNumber);
    if (!Number.isInteger(a.seats) || a.seats < 1 || a.seats > 30) throw badInput('Seats must be 1 to 30.');
    if (!a.active && t.currentVisitId) throw badInput('Close this table before switching it off.');
    await ctx.db.patch(t._id, { seats: a.seats, label: (a.label ?? '').trim().slice(0, 20) || t.label, active: a.active });
    await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'table.edited', target: `T${t.number}` });
  },
});

/** New QR token: the printed code on the table stops working, guests already seated are not affected. */
export const rotateQr = mutation({
  args: { hostSlug: v.string(), tableNumber: v.number() },
  handler: async (ctx, a) => {
    const { staff, restaurantId } = await requireStaff(ctx, MANAGE, a.hostSlug);
    const t = await tableAt(ctx, restaurantId, a.tableNumber);
    const qrToken = randomToken(24);
    await ctx.db.patch(t._id, { qrToken });
    await writeAudit(ctx, { restaurantId, actorStaffId: staff._id, action: 'table.qr_rotated', target: `T${t.number}` });
    return qrToken;
  },
});
