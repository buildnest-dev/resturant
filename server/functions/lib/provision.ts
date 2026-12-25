import type { Id } from '../../types';
import type { QueryCtx } from '../../runtime/server';

/** Settings a brand-new restaurant starts with. Everything automatic is off until the owner turns it on. */
export const NEW_RESTAURANT_SETTINGS = {
  gstPercent: 5,
  pricesIncludeGst: false,
  serviceChargePercent: 0,
  roundOff: true,
  waiterPinDigits: 4,
  discountLimitPercent: 10,
  requireSeatedBeforeGuestOrder: false,
  automations: {
    autoAcceptSec: null,
    autoStartSec: null,
    autoApproveBillSec: null,
    autoCloseTableSec: null,
    lateAfterPrepFactor: 1.5,
    alerts: true,
  },
};

export interface ChecklistItem { key: string; label: string; done: boolean }

/** What must be true before a restaurant can go live. Same list for the owner screen and the go-live check. */
export async function setupChecklist(ctx: Pick<QueryCtx, 'db'>, restaurantId: Id<'restaurants'>): Promise<ChecklistItem[]> {
  const r = await ctx.db.get(restaurantId);
  if (!r) return [];
  const items = await ctx.db.query('menuItems').withIndex('by_restaurant', (q) => q.eq('restaurantId', restaurantId)).take(1);
  const tables = await ctx.db.query('tables').withIndex('by_restaurant_number', (q) => q.eq('restaurantId', restaurantId)).take(1);
  const staff = await ctx.db.query('staff').withIndex('by_restaurant_staffId', (q) => q.eq('restaurantId', restaurantId)).collect();
  return [
    { key: 'owner', label: 'Owner has set a password', done: staff.some((s) => s.role === 'owner' && s.active && s.userId) },
    { key: 'profile', label: 'Address and GSTIN filled in', done: Boolean(r.address.trim() && r.gstin) },
    { key: 'gst', label: 'GST percent checked and saved in Settings', done: Boolean(r.settings.gstConfirmed || r.goLiveAt) },
    { key: 'upi', label: 'UPI ID added', done: Boolean(r.upiId) },
    { key: 'menu', label: 'At least one dish on the menu', done: items.length > 0 },
    { key: 'tables', label: 'At least one table', done: tables.length > 0 },
    { key: 'staff', label: 'At least one manager or cashier', done: staff.some((s) => s.active && (s.role === 'manager' || s.role === 'cashier')) },
  ];
}
