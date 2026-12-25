import { ConvexError } from 'convex/values';
import { internal } from '../../runtime/api';
import type { Doc, Id } from '../../types';
import type { MutationCtx, QueryCtx } from '../../runtime/server';
import { badInput, notFound } from './errors';
import { istDate } from './ist';
import { finishedStock, needsFinished } from './stock';
import { randomToken, sha256Hex } from './secrets';

export const MAX_LINES = 30;
export const MAX_QTY = 20;
export const ACTIVE_STATUSES = ['received', 'accepted', 'preparing', 'ready'] as const;

export interface OrderLineInput {
  menuItemId: Id<'menuItems'>;
  qty: number;
  options?: string[];
  note?: string;
  diner?: string;
}

const clean = (s: string | undefined, max: number) => (s ?? '').trim().slice(0, max);

/** Next KOT (kitchen order ticket) number for the restaurant today. Runs inside the order's transaction. */
export async function nextKot(ctx: MutationCtx, restaurantId: Id<'restaurants'>): Promise<number> {
  const date = istDate();
  const row = await ctx.db
    .query('kotCounters')
    .withIndex('by_restaurant_date', (q) => q.eq('restaurantId', restaurantId).eq('date', date))
    .unique();
  if (!row) {
    await ctx.db.insert('kotCounters', { restaurantId, date, next: 2 });
    return 1;
  }
  await ctx.db.patch(row._id, { next: row.next + 1 });
  return row.next;
}

/**
 * Validates lines and prices them from the menu. Prices NEVER come from the browser.
 * An id from another restaurant answers "not found", the same as a missing id.
 */
export async function priceLines(ctx: MutationCtx, restaurantId: Id<'restaurants'>, lines: OrderLineInput[]) {
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > MAX_LINES) throw badInput('An order needs 1 to 30 dishes.');
  const priced: Omit<Doc<'orderItems'>, '_id' | '_creationTime' | 'orderId'>[] = [];
  let subtotal = 0;
  const finished = await finishedStock(ctx, restaurantId);
  for (const line of lines) {
    if (!Number.isInteger(line.qty) || line.qty < 1 || line.qty > MAX_QTY) throw badInput('Quantity must be 1 to 20.');
    const item = await ctx.db.get(line.menuItemId);
    if (!item || item.restaurantId !== restaurantId) throw notFound();
    if (!item.active || item.soldOut || needsFinished(item, finished)) throw new ConvexError({ code: 'ITEM_UNAVAILABLE', message: `${item.name} is not available right now.` });
    const options = (line.options ?? []).slice(0, 5).map((o) => clean(o, 60)).filter(Boolean);
    subtotal += item.pricePaise * line.qty;
    priced.push({
      restaurantId,
      menuItemId: item._id,
      nameSnapshot: item.name,
      unitPaise: item.pricePaise,
      qty: line.qty,
      veg: item.veg,
      options,
      note: clean(line.note, 200) || undefined,
      diner: clean(line.diner, 30) || undefined,
    });
  }
  return { priced, subtotal };
}

/** Once the cashier has approved the bill its numbers are frozen, so nothing more can be added to this visit. */
export async function assertBillOpen(ctx: MutationCtx, restaurantId: Id<'restaurants'>, visitId: Id<'visits'>) {
  const bills = await ctx.db
    .query('bills')
    .withIndex('by_restaurant_visit', (q) => q.eq('restaurantId', restaurantId).eq('visitId', visitId))
    .collect();
  if (bills.some((b) => b.status === 'approved' || b.status === 'paid')) {
    throw new ConvexError({ code: 'BILL_LOCKED', message: 'The bill is already approved. Ask the cashier to reopen it.' });
  }
}

export async function createOrder(
  ctx: MutationCtx,
  args: {
    restaurantId: Id<'restaurants'>;
    /** Dine-in orders have a table and a visit. Delivery orders have neither. */
    table?: Doc<'tables'>;
    visitId?: Id<'visits'>;
    channel?: Doc<'orders'>['channel'];
    customerLabel?: string;
    source: 'guest' | 'waiter' | 'cashier';
    placedBy?: Id<'staff'>;
    lines: OrderLineInput[];
    note?: string;
  }
) {
  if (args.visitId) await assertBillOpen(ctx, args.restaurantId, args.visitId);
  const { priced, subtotal } = await priceLines(ctx, args.restaurantId, args.lines);
  const now = Date.now();
  const kotNumber = await nextKot(ctx, args.restaurantId);
  const orderId = await ctx.db.insert('orders', {
    restaurantId: args.restaurantId,
    tableId: args.table?._id,
    visitId: args.visitId,
    channel: args.channel ?? 'dine_in',
    customerLabel: args.customerLabel,
    source: args.source,
    placedBy: args.placedBy,
    status: 'received',
    statusTimes: { received: now },
    note: clean(args.note, 200) || undefined,
    kotNumber,
    subtotalPaise: subtotal,
    createdAt: now,
  });
  for (const row of priced) await ctx.db.insert('orderItems', { ...row, orderId });

  // Server timers: auto-accept (if on) and the "running late" check. Each re-reads the order when it fires.
  const restaurant = await ctx.db.get(args.restaurantId);
  if (restaurant) {
    const auto = restaurant.settings.automations;
    if (auto.autoAcceptSec !== null) await ctx.scheduler.runAfter(auto.autoAcceptSec * 1000, internal.automations.autoAccept, { orderId });
    if (auto.alerts) {
      let prep = 10;
      for (const row of priced) {
        const item = await ctx.db.get(row.menuItemId);
        if (item) prep = Math.max(prep, item.prepMinutes);
      }
      await ctx.scheduler.runAfter(prep * auto.lateAfterPrepFactor * 60_000, internal.automations.lateCheck, { orderId });
    }
  }
  if (args.table && (args.table.status === 'free' || args.table.status === 'seated')) await ctx.db.patch(args.table._id, { status: 'ordering' });
  return { orderId, kotNumber, subtotalPaise: subtotal };
}

/** Finds the table's open visit or opens one (staff seating a table, or a staff order for a free table). */
export async function ensureOpenVisit(
  ctx: MutationCtx,
  table: Doc<'tables'>,
  openedBy: 'guest' | 'staff'
): Promise<Doc<'visits'>> {
  if (table.currentVisitId) {
    const open = await ctx.db.get(table.currentVisitId);
    if (open && open.closedAt === undefined) return open;
  }
  const visitId = await ctx.db.insert('visits', {
    restaurantId: table.restaurantId,
    tableId: table._id,
    openedAt: Date.now(),
    openedBy,
    groupMode: false,
    diners: [],
    splitCount: 1,
  });
  await ctx.db.patch(table._id, { currentVisitId: visitId, status: table.status === 'free' ? 'seated' : table.status });
  return (await ctx.db.get(visitId))!;
}

/** A new random token for this visit. Only its hash is stored; the browser keeps the token itself. */
export async function grantGuestToken(ctx: MutationCtx, visit: Doc<'visits'>): Promise<string> {
  const existing = await ctx.db
    .query('guestTokens')
    .withIndex('by_visit', (q) => q.eq('visitId', visit._id))
    .collect();
  // A table holds at most 20 phones. A new scan replaces the oldest one, so a table is never locked out.
  if (existing.length >= 20) {
    const oldest = existing.reduce((a, b) => (a.createdAt <= b.createdAt ? a : b));
    await ctx.db.delete(oldest._id);
  }
  const token = randomToken(32);
  await ctx.db.insert('guestTokens', {
    restaurantId: visit.restaurantId,
    visitId: visit._id,
    tokenHash: await sha256Hex(token),
    createdAt: Date.now(),
  });
  return token;
}

export async function itemsFor(ctx: QueryCtx, orderId: Id<'orders'>, restaurantId: Id<'restaurants'>) {
  const rows = await ctx.db
    .query('orderItems')
    .withIndex('by_restaurant_order', (q) => q.eq('restaurantId', restaurantId).eq('orderId', orderId))
    .collect();
  return rows
    .filter((r) => !r.voided)
    .map((r) => ({
      menuItemId: r.menuItemId,
      name: r.nameSnapshot,
      pricePaise: r.unitPaise,
      quantity: r.qty,
      veg: r.veg,
      customization: r.options.length ? r.options.join(', ') : undefined,
      note: r.note,
      addedBy: r.diner,
    }));
}

export const firstName = (full: string) => full.trim().split(/\s+/)[0] ?? '';
