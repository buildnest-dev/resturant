import { ConvexError, v } from 'convex/values';
import type { Doc, Id } from '../types';
import { mutation, query } from '../runtime/server';
import { badInput } from './lib/errors';
import { firstName, grantGuestToken, ensureOpenVisit, itemsFor } from './lib/orders';
import { limiter } from './lib/limits';
import { normalizeSlug } from './lib/pins';
import { requireGuest } from './lib/tenant';
import { findBill, presentBill, previewBill } from './lib/bills';

const QR_INVALID = () => new ConvexError({ code: 'QR_INVALID' });

/**
 * A guest scans the table QR: no sign-in, no personal details. We find the table by its random
 * token, join (or start) the table's visit and hand back a visit token for this phone.
 * A wrong token, wrong address and a restaurant that is not live all answer the same.
 */
export const open = mutation({
  args: { hostSlug: v.string(), qrToken: v.string() },
  handler: async (ctx, a) => {
    const slug = normalizeSlug(a.hostSlug);
    const byTable = await limiter.limit(ctx, 'visitOpenPerTable', { key: a.qrToken.slice(0, 64) });
    const byRestaurant = await limiter.limit(ctx, 'visitOpenPerRestaurant', { key: slug });
    if (!byTable.ok || !byRestaurant.ok) throw QR_INVALID();

    if (a.qrToken.length < 16 || a.qrToken.length > 64) throw QR_INVALID();
    const table = await ctx.db
      .query('tables')
      .withIndex('by_qrToken', (q) => q.eq('qrToken', a.qrToken))
      .unique();
    if (!table || !table.active) throw QR_INVALID();
    const restaurant = await ctx.db.get(table.restaurantId);
    if (!restaurant || restaurant.status !== 'live' || restaurant.slug !== slug) throw QR_INVALID();

    // With "seat first" on, only a waiter opens the table; the guest can only read the menu.
    const seatFirst = restaurant.settings.requireSeatedBeforeGuestOrder;
    let visit = table.currentVisitId ? await ctx.db.get(table.currentVisitId) : null;
    if (!visit || visit.closedAt !== undefined) {
      if (seatFirst) throw new ConvexError({ code: 'WAIT_FOR_WAITER' });
      visit = await ensureOpenVisit(ctx, table, 'guest');
    }
    const visitToken = await grantGuestToken(ctx, visit);
    return { visitToken, tableNumber: table.number };
  },
});

/** What the guest's saved copy of the bill needs: the restaurant's printed details and the money. */
function receiptOf(r: Doc<'restaurants'>, tableNumber: number, b: Awaited<ReturnType<typeof presentBill>> | Awaited<ReturnType<typeof previewBill>>, paidAt?: number) {
  return {
    name: r.legalName || r.name, address: r.address, gstin: r.gstin, tableNumber, invoiceNo: b.invoiceNo, paidAt, lines: b.lines,
    subtotalPaise: b.subtotalPaise, discountPaise: b.discountPaise, serviceChargePaise: b.serviceChargePaise, cgstPaise: b.cgstPaise,
    sgstPaise: b.sgstPaise, roundOffPaise: b.roundOffPaise, totalPaise: b.totalPaise, splitCount: b.splitCount, sharesPaise: b.sharesPaise,
  };
}

/** Everything this phone may see: its own table only. Live. */
export const guestView = query({
  args: { hostSlug: v.string(), visitToken: v.string() },
  handler: async (ctx, a) => {
    const { restaurantId, tableId, visitId, visit, restaurant } = await requireGuest(ctx, a.visitToken, a.hostSlug, { allowClosed: true });
    // A paid table the cashier has closed: nothing of the visit is shown any more, only a thank-you.
    if (visit.closedAt !== undefined) {
      const feedbackGiven = (await ctx.db.query('feedback').withIndex('by_visit', (q) => q.eq('visitId', visitId)).first()) !== null;
      const paidBill = await findBill(ctx, restaurantId, visitId);
      const table = await ctx.db.get(tableId);
      const receipt = paidBill?.status === 'paid' ? receiptOf(restaurant, table?.number ?? 0, await presentBill(ctx, paidBill), paidBill.paidAt) : undefined;
      return { closed: true as const, restaurantName: restaurant.name, feedbackGiven, receipt };
    }
    const table = (await ctx.db.get(tableId))!;
    const bill = await findBill(ctx, restaurantId, visitId);
    const billView = bill ? await presentBill(ctx, bill) : await previewBill(ctx, restaurant, visit);
    const orders = await ctx.db
      .query('orders')
      .withIndex('by_restaurant_visit', (q) => q.eq('restaurantId', restaurantId).eq('visitId', visitId))
      .collect();
    const orderViews: {
      id: Id<'orders'>; kotNumber: number; status: Doc<'orders'>['status']; createdAt: number; note: string | undefined;
      source: 'guest' | 'staff'; items: Awaited<ReturnType<typeof itemsFor>>;
    }[] = [];
    for (const o of orders) {
      orderViews.push({
        id: o._id,
        kotNumber: o.kotNumber,
        status: o.status,
        createdAt: o.createdAt,
        note: o.note,
        source: o.source === 'guest' ? ('guest' as const) : ('staff' as const),
        items: await itemsFor(ctx, o._id, restaurantId),
      });
    }
    const requests = await ctx.db
      .query('requests')
      .withIndex('by_restaurant_visit', (q) => q.eq('restaurantId', restaurantId).eq('visitId', visitId))
      .collect();
    const messages = await ctx.db
      .query('messages')
      .withIndex('by_restaurant_visit', (q) => q.eq('restaurantId', restaurantId).eq('visitId', visitId))
      .collect();
    const staffNames = new Map<string, string>();
    for (const m of messages) {
      if (m.staffDocId && !staffNames.has(m.staffDocId)) {
        const s = await ctx.db.get(m.staffDocId);
        staffNames.set(m.staffDocId, s ? firstName(s.name) : 'Staff'); // first name only
      }
    }
    return {
      closed: false as const,
      bill: billView,
      receipt: receiptOf(restaurant, table.number, billView, bill?.paidAt),
      upiId: restaurant.upiId,
      upiPayeeName: restaurant.upiPayeeName ?? restaurant.name,
      restaurantName: restaurant.name,
      gstPercent: restaurant.settings.gstPercent,
      tableNumber: table.number,
      seats: table.seats,
      canOrder: !(restaurant.settings.requireSeatedBeforeGuestOrder && table.status === 'free'),
      groupMode: visit.groupMode,
      diners: visit.diners,
      splitCount: visit.splitCount,
      orders: orderViews.sort((x, y) => x.createdAt - y.createdAt),
      requests: requests.map((r) => ({ id: r._id, label: r.label, status: r.status, createdAt: r.createdAt })),
      messages: messages
        .sort((x, y) => x.createdAt - y.createdAt)
        .map((m) => ({
          id: m._id,
          sender: m.sender,
          senderName: m.sender === 'staff' ? (staffNames.get(m.staffDocId ?? '') ?? 'Staff') : 'You',
          text: m.text,
          createdAt: m.createdAt,
        })),
    };
  },
});

export const setGroupMode = mutation({
  args: { hostSlug: v.string(), visitToken: v.string(), enabled: v.boolean() },
  handler: async (ctx, a) => {
    const { visitId } = await requireGuest(ctx, a.visitToken, a.hostSlug);
    await ctx.db.patch(visitId, { groupMode: a.enabled });
  },
});

/** Diners are nicknames only and are wiped when the table closes. */
export const addDiner = mutation({
  args: { hostSlug: v.string(), visitToken: v.string(), nickname: v.string() },
  handler: async (ctx, a) => {
    const { visit } = await requireGuest(ctx, a.visitToken, a.hostSlug);
    const name = a.nickname.trim().slice(0, 30);
    if (!name) throw badInput('Enter a nickname.');
    if (visit.diners.includes(name)) return;
    if (visit.diners.length >= 12) throw badInput('This table already has 12 diners.');
    await ctx.db.patch(visit._id, { diners: [...visit.diners, name] });
  },
});

