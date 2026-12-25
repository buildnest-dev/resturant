'use client';

/**
 * The live data layer: same `useRestaurant()` shape the screens already use, filled from Convex
 * instead of the browser's local storage. Money arrives as integer paise and leaves as rupees here,
 * so no screen changes. Billing and manager features arrive in phases 4 and 5; until then those
 * actions do nothing and say so.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery } from '../api/react';
import { api } from '../../../server/runtime/api';
import type { Id } from '../../../server/types';
import {
  RestaurantContext,
  type AddToCartOptions,
  type CartItem,
  type ChatMessage,
  type GuestRequest,
  type GuestTab,
  type LiveBill,
  type PayMethod,
  type MenuItem,
  type Order,
  type OrderItem,
  type OrderStatus,
  type PlatformOrder,
  type RestaurantContextValue,
  type RoleView,
  type TableState,
} from '../store';
import { friendlyError } from './config';
import { ClosedScreen } from './ClosedScreen';

type Mode = { kind: 'guest'; slug: string; visitToken: string; onNewVisit: () => void } | { kind: 'staff'; slug: string; role: RoleView; device?: boolean };

const rupees = (paise: number) => paise / 100;
const noop = () => {};

interface WireItem { menuItemId: string; name: string; pricePaise: number; quantity: number; veg: boolean; customization?: string; note?: string; addedBy?: string }
interface WireOrder { id: string; kotNumber: number; tableNumber?: number; status: OrderStatus; createdAt: number; note?: string; source: 'guest' | 'staff'; label?: string; channel?: string; items: WireItem[] }

function toOrder(o: WireOrder, fallbackTable: number): Order {
  return {
    id: o.id,
    label: o.label,
    kotNumber: o.kotNumber,
    tableNumber: o.tableNumber ?? fallbackTable,
    status: o.status,
    createdAt: o.createdAt,
    note: o.note,
    source: o.source,
    items: o.items.map((i): OrderItem => ({
      menuItemId: i.menuItemId, name: i.name, price: rupees(i.pricePaise), quantity: i.quantity, veg: i.veg,
      customization: i.customization, note: i.note, addedBy: i.addedBy,
    })),
  };
}

export function LiveRestaurantProvider({ mode, children }: { mode: Mode; children: React.ReactNode }) {
  const isGuest = mode.kind === 'guest';
  const slug = mode.slug;
  const device = mode.kind === 'staff' && Boolean(mode.device); // a paired kitchen screen

  // ---- live reads (guest: its own table only; staff: what the role may see) ----
  const guestView = useQuery(api.visits.guestView, isGuest ? { hostSlug: slug, visitToken: mode.visitToken } : 'skip');
  const guestMenu = useQuery(api.menu.list, isGuest || device ? { slug } : 'skip');
  const staffMenu = useQuery(api.menu.listAll, !isGuest && !device ? { hostSlug: slug } : 'skip');
  const floor = useQuery(api.tables.floor, !isGuest && !device ? { hostSlug: slug } : 'skip');
  const staffRole = !isGuest ? mode.role : undefined;
  const sees = (roles: RoleView[]) => !isGuest && roles.includes(mode.role);
  const liveOrders = useQuery(api.orders.live, sees(['staff', 'cashier', 'manager']) ? { hostSlug: slug } : 'skip');
  const kitchen = useQuery(api.orders.kitchenQueue, sees(['chef', 'manager']) ? { hostSlug: slug } : 'skip');
  const staffRequests = useQuery(api.requests.list, sees(['staff', 'cashier', 'manager']) ? { hostSlug: slug } : 'skip');
  const staffBills = useQuery(api.bills.active, sees(['staff', 'cashier', 'manager']) ? { hostSlug: slug } : 'skip');
  const staffChat = useQuery(api.chat.threads, sees(['staff', 'cashier', 'manager']) ? { hostSlug: slug } : 'skip');

  const deliveries = useQuery(api.orders.delivery, sees(['cashier']) ? { hostSlug: slug } : 'skip');

  // ---- writes ----
  const placeGuest = useMutation(api.orders.placeGuest);
  const placeStaff = useMutation(api.orders.placeStaff);
  const setStatus = useMutation(api.orders.setStatus);
  const createRequest = useMutation(api.requests.create);
  const setRequestStatus = useMutation(api.requests.setStatus);
  const sendGuest = useMutation(api.chat.sendGuest);
  const sendStaff = useMutation(api.chat.sendStaff);
  const seat = useMutation(api.tables.seat);
  const setSoldOut = useMutation(api.menu.setSoldOut);
  const addDiner = useMutation(api.visits.addDiner);
  const setGroupMode = useMutation(api.visits.setGroupMode);
  const requestBillM = useMutation(api.bills.request);
  const approveM = useMutation(api.bills.approve);
  const setSplitGuestM = useMutation(api.bills.setSplitGuest);
  const setSplitStaffM = useMutation(api.bills.setSplit);
  const discountM = useMutation(api.bills.applyDiscount);
  const payM = useMutation(api.payments.record);
  const closeM = useMutation(api.tables.close);
  const feedbackM = useMutation(api.feedback.submit);

  // ---- screen state that never leaves the phone ----
  const [roleView, setRoleView] = useState<RoleView>(isGuest ? 'guest' : (staffRole ?? 'staff'));
  const [guestTab, setGuestTab] = useState<GuestTab>('menu');
  const [carts, setCarts] = useState<Record<number, CartItem[]>>({});
  const [entryNotice, setEntryNotice] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activeDiners, setActiveDiners] = useState<Record<number, string>>({});

  const fail = useCallback((e: unknown) => setEntryNotice(friendlyError(e)), []);

  const openView = guestView && !guestView.closed ? guestView : undefined;
  const activeTable = openView?.tableNumber ?? 0;
  const gstRate = openView?.gstPercent ?? 5;

  // ---- bills, rupees for the screens ----
  const toLive = (b: NonNullable<typeof openView>['bill'], upi?: { id?: string; name?: string }): LiveBill => ({
    id: (b as { id?: string | null }).id ?? undefined, status: b.status, invoiceNo: b.invoiceNo, subtotal: rupees(b.subtotalPaise), discount: rupees(b.discountPaise),
    serviceCharge: rupees(b.serviceChargePaise), gst: rupees(b.cgstPaise + b.sgstPaise), roundOff: rupees(b.roundOffPaise),
    total: rupees(b.totalPaise), splitCount: b.splitCount, shares: b.sharesPaise.map(rupees), paidShares: b.paidShares,
    remaining: rupees(b.remainingPaise), upiId: upi?.id, upiPayeeName: upi?.name,
  });
  const bills = useMemo(() => {
    const map = new Map<number, { live: LiveBill; lines: { name: string; qty: number; unitPaise: number }[] }>();
    if (openView) map.set(openView.tableNumber, { live: toLive(openView.bill, { id: openView.upiId, name: openView.upiPayeeName }), lines: openView.bill.lines });
    for (const b of staffBills ?? []) map.set(b.tableNumber, { live: toLive(b as never), lines: b.lines });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openView, staffBills]);
  const uiBillStatus = (n: number): TableState['billStatus'] => {
    const s = bills.get(n)?.live.status;
    return s === 'requested' ? 'bill_requested' : s === 'approved' ? 'bill_approved' : s === 'paid' ? 'paid' : 'open';
  };

  const menu = useMemo<MenuItem[]>(() => {
    const wire = (isGuest || device ? guestMenu : staffMenu) ?? [];
    return wire.map((i) => ({
      id: i.id, name: i.name, category: i.category as MenuItem['category'], price: rupees(i.pricePaise),
      description: i.description, veg: i.veg, allergens: i.allergens as MenuItem['allergens'],
      image: i.image, soldOut: i.soldOut, bestseller: i.bestseller, prepMinutes: i.prepMinutes,
    }));
  }, [isGuest, device, guestMenu, staffMenu]);

  const tables = useMemo<TableState[]>(() => {
    if (isGuest) {
      if (!openView) return [];
      return [{
        number: openView.tableNumber, seats: openView.seats, occupied: true, billStatus: uiBillStatus(openView.tableNumber), splitCount: openView.bill.splitCount,
        paidShares: openView.bill.paidShares, qrToken: '', groupMode: openView.groupMode, activeDiner: activeDiners[openView.tableNumber] ?? openView.diners[0] ?? '',
        diners: openView.diners,
      }];
    }
    return (floor ?? []).map((t) => ({
      number: t.number, seats: t.seats, occupied: t.occupied, seatedAt: t.seatedAt, billStatus: uiBillStatus(t.number),
      splitCount: bills.get(t.number)?.live.splitCount ?? t.splitCount, paidShares: bills.get(t.number)?.live.paidShares ?? [], qrToken: t.qrToken ?? '', groupMode: t.groupMode,
      activeDiner: activeDiners[t.number] ?? t.diners[0] ?? '', diners: t.diners,
    }));
  }, [isGuest, openView, floor, activeDiners, bills]);

  const orders = useMemo<Order[]>(() => {
    if (isGuest) return (openView?.orders ?? []).map((o) => toOrder(o as WireOrder, activeTable));
    const merged = new Map<string, Order>();
    for (const o of [...(liveOrders ?? []), ...(kitchen ?? [])]) merged.set(o.id, toOrder(o as WireOrder, 0));
    return [...merged.values()].sort((a, b) => a.createdAt - b.createdAt);
  }, [isGuest, openView, liveOrders, kitchen, activeTable]);

  const platformOrders = useMemo<PlatformOrder[]>(
    () => (deliveries ?? []).map((o) => ({
      id: o.id,
      platform: o.channel === 'zomato' ? 'Zomato' : o.channel === 'swiggy' ? 'Swiggy' : 'Direct',
      customerName: o.label ?? '',
      items: toOrder(o as WireOrder, 0).items,
      status: o.status,
      createdAt: o.createdAt,
    })),
    [deliveries]
  );

  const requests = useMemo<GuestRequest[]>(() => {
    if (isGuest) return (openView?.requests ?? []).map((r) => ({ id: r.id, tableNumber: activeTable, label: r.label, status: r.status, createdAt: r.createdAt }));
    return (staffRequests ?? []).map((r) => ({ id: r.id, tableNumber: r.tableNumber, label: r.label, status: r.status, createdAt: r.createdAt }));
  }, [isGuest, openView, staffRequests, activeTable]);

  const messages = useMemo<ChatMessage[]>(() => {
    if (isGuest) return (openView?.messages ?? []).map((m) => ({ id: m.id, tableNumber: activeTable, sender: m.sender, senderName: m.senderName, text: m.text, createdAt: m.createdAt }));
    return (staffChat ?? []).map((m) => ({ id: m.id, tableNumber: m.tableNumber, sender: m.sender, senderName: m.senderName, text: m.text, createdAt: m.createdAt }));
  }, [isGuest, openView, staffChat, activeTable]);

  // ---- cart (this phone only) ----
  const addToCart = useCallback((tableNumber: number, menuItemId: string, opts?: AddToCartOptions) => {
    const item = menu.find((m) => m.id === menuItemId);
    if (!item || item.soldOut) return;
    const table = tables.find((t) => t.number === tableNumber);
    const addedBy = table?.groupMode ? (activeDiners[tableNumber] ?? table.activeDiner) || undefined : undefined;
    const customization = opts?.customization?.trim() || undefined;
    const unitPrice = opts?.unitPrice ?? item.price;
    const cartKey = `${menuItemId}::${customization ?? 'standard'}::${unitPrice}`;
    setCarts((prev) => {
      const current = prev[tableNumber] ?? [];
      const existing = current.find((c) => c.cartKey === cartKey);
      const next = existing
        ? current.map((c) => (c.cartKey === cartKey ? { ...c, quantity: c.quantity + 1, note: opts?.note ?? c.note } : c))
        : [...current, { cartKey, menuItemId, quantity: 1, unitPrice, customization, note: opts?.note, addedBy }];
      return { ...prev, [tableNumber]: next };
    });
  }, [menu, tables, activeDiners]);

  const updateCartQty = useCallback((tableNumber: number, key: string, delta: number) => {
    setCarts((prev) => {
      const current = prev[tableNumber] ?? [];
      const next = current
        .map((c) => (c.cartKey === key || c.menuItemId === key ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0);
      return { ...prev, [tableNumber]: next };
    });
  }, []);

  const updateCartItemNote = useCallback((tableNumber: number, key: string, note: string) => {
    setCarts((prev) => ({ ...prev, [tableNumber]: (prev[tableNumber] ?? []).map((c) => (c.cartKey === key ? { ...c, note } : c)) }));
  }, []);

  const clearCart = useCallback((tableNumber: number) => setCarts((prev) => ({ ...prev, [tableNumber]: [] })), []);

  const placeOrder = useCallback((tableNumber: number, note?: string, source: 'guest' | 'staff' = 'guest'): Order | null => {
    const cart = carts[tableNumber] ?? [];
    if (cart.length === 0) return null;
    // Only dish ids, counts and wording go up. The server sets every price.
    const lines = cart.map((c) => ({
      menuItemId: c.menuItemId as Id<'menuItems'>,
      qty: c.quantity,
      options: c.customization ? [c.customization] : undefined,
      note: c.note,
      diner: c.addedBy,
    }));
    const send = isGuest
      ? placeGuest({ hostSlug: slug, visitToken: mode.visitToken, lines, note })
      : placeStaff({ hostSlug: slug, tableNumber, lines, note });
    send.then(() => setCarts((prev) => ({ ...prev, [tableNumber]: [] }))).catch(fail);
    const items: OrderItem[] = cart.map((c) => {
      const m = menu.find((x) => x.id === c.menuItemId);
      return { menuItemId: c.menuItemId, name: m?.name ?? '', price: c.unitPrice, quantity: c.quantity, veg: m?.veg ?? true, customization: c.customization, note: c.note, addedBy: c.addedBy };
    });
    return { id: 'pending', tableNumber, items, status: 'received', createdAt: Date.now(), note, source };
  }, [carts, isGuest, mode, slug, placeGuest, placeStaff, menu, fail]);

  const setOrderStatus = useCallback((orderId: string, status: OrderStatus) => {
    if (status === 'received') return;
    setStatus({ hostSlug: slug, orderId: orderId as Id<'orders'>, to: status }).catch(fail);
  }, [slug, setStatus, fail]);

  const toggleSoldOut = useCallback((menuItemId: string) => {
    const item = menu.find((m) => m.id === menuItemId);
    if (item) setSoldOut({ hostSlug: slug, itemId: menuItemId as Id<'menuItems'>, soldOut: !item.soldOut }).catch(fail);
  }, [menu, slug, setSoldOut, fail]);

  const addRequest = useCallback((_table: number, label: string) => {
    if (isGuest) return createRequest({ hostSlug: slug, visitToken: mode.visitToken, label }).then(() => true, (e) => { fail(e); return false; });
  }, [isGuest, mode, slug, createRequest, fail]);

  const resolveRequest = useCallback((requestId: string, to: 'assigned' | 'resolved') => {
    setRequestStatus({ hostSlug: slug, requestId: requestId as Id<'requests'>, to }).catch(fail);
  }, [slug, setRequestStatus, fail]);

  const sendMessage = useCallback((tableNumber: number, sender: 'guest' | 'staff', text: string) => {
    if (isGuest) sendGuest({ hostSlug: slug, visitToken: mode.visitToken, text }).catch(fail);
    else if (sender === 'staff') sendStaff({ hostSlug: slug, tableNumber, text }).catch(fail);
  }, [isGuest, mode, slug, sendGuest, sendStaff, fail]);

  const seatTable = useCallback((tableNumber: number, opts?: { guestName?: string }) => {
    if (!isGuest) seat({ hostSlug: slug, tableNumber, nickname: opts?.guestName }).catch(fail);
  }, [isGuest, slug, seat, fail]);

  const toggleGroupMode = useCallback((_t: number, enabled: boolean) => {
    if (isGuest) setGroupMode({ hostSlug: slug, visitToken: mode.visitToken, enabled }).catch(fail);
  }, [isGuest, mode, slug, setGroupMode, fail]);

  const addDinerToTable = useCallback((tableNumber: number, name: string) => {
    if (isGuest) addDiner({ hostSlug: slug, visitToken: mode.visitToken, nickname: name }).catch(fail);
    setActiveDiners((p) => ({ ...p, [tableNumber]: name.trim().slice(0, 30) }));
  }, [isGuest, mode, slug, addDiner, fail]);

  const setActiveDiner = useCallback((tableNumber: number, name: string) => setActiveDiners((p) => ({ ...p, [tableNumber]: name })), []);

  const tableBill = useCallback((tableNumber: number) => {
    const server = bills.get(tableNumber);
    if (server) {
      const l = server.live;
      return {
        subtotal: l.subtotal, gst: l.gst, total: l.total,
        items: server.lines.map((x): OrderItem => ({ menuItemId: x.name, name: x.name, price: rupees(x.unitPaise), quantity: x.qty, veg: true })),
      };
    }
    const merged = new Map<string, OrderItem>();
    for (const o of orders.filter((x) => x.tableNumber === tableNumber && x.status !== 'declined')) {
      for (const i of o.items) {
        const key = `${i.menuItemId}::${i.customization ?? ''}::${i.price}`;
        const prev = merged.get(key);
        if (prev) prev.quantity += i.quantity;
        else merged.set(key, { ...i });
      }
    }
    const items = [...merged.values()];
    const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
    const gst = Math.round((subtotal * gstRate) / 100);
    return { subtotal, gst, total: subtotal + gst, items };
  }, [orders, gstRate, bills]);

  const requestBill = useCallback(() => {
    if (isGuest) return requestBillM({ hostSlug: slug, visitToken: mode.visitToken }).then(() => true, (e) => { fail(e); return false; });
  }, [isGuest, mode, slug, requestBillM, fail]);

  // Remembered here so it survives switching tabs; tied to the visit so the next one starts clean.
  const [choice, setChoice] = useState<{ visit: string; label: string } | null>(null);
  const visit = isGuest ? mode.visitToken : '';
  const payChoice = choice && choice.visit === visit ? choice.label : null;
  const setPayChoice = useCallback((label: string | null) => setChoice(label === null ? null : { visit, label }), [visit]);
  const approveBill = useCallback((n: number) => { approveM({ hostSlug: slug, tableNumber: n }).catch(fail); }, [slug, approveM, fail]);
  const setSplitCount = useCallback((n: number, count: number) => {
    if (isGuest) setSplitGuestM({ hostSlug: slug, visitToken: mode.visitToken, count }).catch(fail);
    else setSplitStaffM({ hostSlug: slug, tableNumber: n, count }).catch(fail);
  }, [isGuest, mode, slug, setSplitGuestM, setSplitStaffM, fail]);
  const closeTable = useCallback((n: number) => { closeM({ hostSlug: slug, tableNumber: n }).catch(fail); }, [slug, closeM, fail]);
  const recordPayment = useCallback(async (n: number, method: PayMethod, share?: number, reference?: string) => {
    const b = bills.get(n)?.live;
    if (!b) return null;
    const amountPaise = share !== undefined ? Math.round(b.shares[share] * 100) : Math.round(b.remaining * 100);
    try {
      const r = await payM({ hostSlug: slug, tableNumber: n, method, amountPaise, share, reference });
      return r.paid ? (r.invoiceNo ?? null) : null;
    } catch (e) { fail(e); return null; }
  }, [bills, slug, payM, fail]);
  const applyDiscount = useCallback(async (n: number, discountRupees: number, overridePin?: string) => {
    try {
      const r = await discountM({ hostSlug: slug, tableNumber: n, discountPaise: Math.round(discountRupees * 100), overridePin });
      return r.ok ? { ok: true } : { ok: false, reason: r.reason };
    } catch (e) { fail(e); return { ok: false, reason: 'ERROR' }; }
  }, [slug, discountM, fail]);
  const submitLiveFeedback = useCallback((rating: number, comment: string) => {
    if (isGuest) feedbackM({ hostSlug: slug, visitToken: mode.visitToken, rating, comment }).catch(fail);
  }, [isGuest, mode, slug, feedbackM, fail]);

  const later = useCallback(() => setEntryNotice('This part goes live in the next update.'), []);

  const value = useMemo<RestaurantContextValue>(() => ({
    restaurantName: openView?.restaurantName ?? '',
    activeTable, setActiveTable: noop, roleView, setRoleView, guestTab, setGuestTab,
    menu, tables, carts, orders, platformOrders, requests, tableRequests: [], activeAllocationRequestId: null,
    entryNotice, setEntryNotice, messages, feedbacks: [], loyaltyMembers: [], gstRate, setGstRate: noop,
    soundEnabled, setSoundEnabled, user: null, authReady: true, cloudConnected: true,
    signInCloud: async () => {}, signOutCloud: async () => {},
    addToCart, updateCartQty, updateCartItemNote, clearCart, placeOrder, setOrderStatus, setPlatformOrderStatus: setOrderStatus,
    toggleSoldOut, addMenuItem: later, addRequest, payChoice, setPayChoice, resolveRequest, sendMessage,
    requestBill, approveBill, setSplitCount, payShare: noop, markTablePaid: noop, closeAndResetTable: closeTable,
    live: true, liveSlug: slug, receipt: openView?.receipt, kitchenScreen: device, liveBillFor: (n: number) => bills.get(n)?.live ?? null, recordPayment, applyDiscount, submitLiveFeedback,
    rotateQrToken: later,
    allocateBestTable: () => ({ ok: false, reason: 'Ask a waiter to seat you.' }),
    seatTable, joinSeatedTable: noop,
    requestTableAllocation: () => ({ id: '', guestName: '', partySize: 0, status: 'cancelled', createdAt: 0 }),
    allocateRequestToTable: noop, cancelTableRequest: noop, openAllocatedRequest: noop,
    openTableByQrInput: () => ({ ok: false, error: 'Scan the QR code on your table.' }),
    leaveTable: noop, resetDemoData: noop,
    qrCustomerSession: isGuest, lanOrigin: '', staffPins: { staff: '', chef: '', cashier: '', manager: '' }, updateStaffPin: noop,
    toggleGroupMode, addDinerToTable, setActiveDiner,
    saveFeedback: noop,
    joinLoyalty: () => ({ id: '', phone: '', name: '', points: 0, visits: 0, favorites: [], updatedAt: 0 }),
    tableBill,
  }), [platformOrders, device, openView, bills, requestBill, approveBill, setSplitCount, closeTable, recordPayment, applyDiscount, submitLiveFeedback, activeTable, roleView, guestTab, menu, tables, carts, orders, requests, entryNotice, messages, gstRate,
    soundEnabled, addToCart, updateCartQty, updateCartItemNote, clearCart, placeOrder, setOrderStatus, toggleSoldOut, later,
    addRequest, payChoice, setPayChoice, resolveRequest, sendMessage, seatTable, isGuest, toggleGroupMode, addDinerToTable, setActiveDiner, tableBill]);

  // Screens assume the table list and menu exist, so wait until both have arrived.
  const ready = isGuest ? guestView !== undefined && guestMenu !== undefined : device ? guestMenu !== undefined : floor !== undefined && staffMenu !== undefined;
  if (isGuest && guestView?.closed) {
    return <ClosedScreen restaurantName={guestView.restaurantName} feedbackGiven={guestView.feedbackGiven} receipt={guestView.receipt} onSubmit={(r, c) => feedbackM({ hostSlug: slug, visitToken: mode.visitToken, rating: r, comment: c }).catch(fail)} onNewVisit={mode.onNewVisit} />;
  }
  if (!ready) {
    return (
      <div className="min-h-screen bg-[#4b1d52] text-[#f4eef5] flex items-center justify-center">
        <p className="font-display text-2xl">Loading…</p>
      </div>
    );
  }
  return <RestaurantContext.Provider value={value}>{children}</RestaurantContext.Provider>;
}
