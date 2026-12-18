'use client';

/**
 * The live data layer: same `useRestaurant()` shape the screens already use, filled from Convex
 * instead of the browser's local storage. Money arrives as integer paise and leaves as rupees here,
 * so no screen changes. Billing and manager features arrive in phases 4 and 5; until then those
 * actions do nothing and say so.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import {
  RestaurantContext,
  type AddToCartOptions,
  type CartItem,
  type ChatMessage,
  type GuestRequest,
  type GuestTab,
  type MenuItem,
  type Order,
  type OrderItem,
  type OrderStatus,
  type RestaurantContextValue,
  type RoleView,
  type TableState,
} from '../store';
import { friendlyError } from './config';

type Mode = { kind: 'guest'; slug: string; visitToken: string } | { kind: 'staff'; slug: string; role: RoleView };

const rupees = (paise: number) => paise / 100;
const noop = () => {};

interface WireItem { menuItemId: string; name: string; pricePaise: number; quantity: number; veg: boolean; customization?: string; note?: string; addedBy?: string }
interface WireOrder { id: string; kotNumber: number; tableNumber?: number; status: OrderStatus; createdAt: number; note?: string; source: 'guest' | 'staff'; items: WireItem[] }

function toOrder(o: WireOrder, fallbackTable: number): Order {
  return {
    id: o.id,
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

  // ---- live reads (guest: its own table only; staff: what the role may see) ----
  const guestView = useQuery(api.visits.guestView, isGuest ? { hostSlug: slug, visitToken: mode.visitToken } : 'skip');
  const guestMenu = useQuery(api.menu.list, isGuest ? { slug } : 'skip');
  const staffMenu = useQuery(api.menu.listAll, !isGuest ? { hostSlug: slug } : 'skip');
  const floor = useQuery(api.tables.floor, !isGuest ? { hostSlug: slug } : 'skip');
  const staffRole = !isGuest ? mode.role : undefined;
  const sees = (roles: RoleView[]) => !isGuest && roles.includes(mode.role);
  const liveOrders = useQuery(api.orders.live, sees(['staff', 'cashier', 'manager']) ? { hostSlug: slug } : 'skip');
  const kitchen = useQuery(api.orders.kitchenQueue, sees(['chef', 'manager']) ? { hostSlug: slug } : 'skip');
  const staffRequests = useQuery(api.requests.list, sees(['staff', 'cashier', 'manager']) ? { hostSlug: slug } : 'skip');
  const staffChat = useQuery(api.chat.threads, sees(['staff', 'cashier', 'manager']) ? { hostSlug: slug } : 'skip');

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

  // ---- screen state that never leaves the phone ----
  const [roleView, setRoleView] = useState<RoleView>(isGuest ? 'guest' : (staffRole ?? 'staff'));
  const [guestTab, setGuestTab] = useState<GuestTab>('menu');
  const [carts, setCarts] = useState<Record<number, CartItem[]>>({});
  const [entryNotice, setEntryNotice] = useState<string | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activeDiners, setActiveDiners] = useState<Record<number, string>>({});

  const fail = useCallback((e: unknown) => setEntryNotice(friendlyError(e)), []);

  const activeTable = guestView?.tableNumber ?? 0;
  const gstRate = guestView?.gstPercent ?? 5;

  const menu = useMemo<MenuItem[]>(() => {
    const wire = (isGuest ? guestMenu : staffMenu) ?? [];
    return wire.map((i) => ({
      id: i.id, name: i.name, category: i.category as MenuItem['category'], price: rupees(i.pricePaise),
      description: i.description, veg: i.veg, allergens: i.allergens as MenuItem['allergens'],
      image: i.image, soldOut: i.soldOut, bestseller: i.bestseller, prepMinutes: i.prepMinutes,
    }));
  }, [isGuest, guestMenu, staffMenu]);

  const tables = useMemo<TableState[]>(() => {
    if (isGuest) {
      if (!guestView) return [];
      return [{
        number: guestView.tableNumber, seats: guestView.seats, occupied: true, billStatus: 'open', splitCount: guestView.splitCount,
        paidShares: [], qrToken: '', groupMode: guestView.groupMode, activeDiner: activeDiners[guestView.tableNumber] ?? guestView.diners[0] ?? '',
        diners: guestView.diners,
      }];
    }
    return (floor ?? []).map((t) => ({
      number: t.number, seats: t.seats, occupied: t.occupied, seatedAt: t.seatedAt, billStatus: 'open' as const,
      splitCount: t.splitCount, paidShares: [], qrToken: t.qrToken ?? '', groupMode: t.groupMode,
      activeDiner: activeDiners[t.number] ?? t.diners[0] ?? '', diners: t.diners,
    }));
  }, [isGuest, guestView, floor, activeDiners]);

  const orders = useMemo<Order[]>(() => {
    if (isGuest) return (guestView?.orders ?? []).map((o) => toOrder(o as WireOrder, activeTable));
    const merged = new Map<string, Order>();
    for (const o of [...(liveOrders ?? []), ...(kitchen ?? [])]) merged.set(o.id, toOrder(o as WireOrder, 0));
    return [...merged.values()].sort((a, b) => a.createdAt - b.createdAt);
  }, [isGuest, guestView, liveOrders, kitchen, activeTable]);

  const requests = useMemo<GuestRequest[]>(() => {
    if (isGuest) return (guestView?.requests ?? []).map((r) => ({ id: r.id, tableNumber: activeTable, label: r.label, status: r.status, createdAt: r.createdAt }));
    return (staffRequests ?? []).map((r) => ({ id: r.id, tableNumber: r.tableNumber, label: r.label, status: r.status, createdAt: r.createdAt }));
  }, [isGuest, guestView, staffRequests, activeTable]);

  const messages = useMemo<ChatMessage[]>(() => {
    if (isGuest) return (guestView?.messages ?? []).map((m) => ({ id: m.id, tableNumber: activeTable, sender: m.sender, senderName: m.senderName, text: m.text, createdAt: m.createdAt }));
    return (staffChat ?? []).map((m) => ({ id: m.id, tableNumber: m.tableNumber, sender: m.sender, senderName: m.senderName, text: m.text, createdAt: m.createdAt }));
  }, [isGuest, guestView, staffChat, activeTable]);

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
    if (isGuest) createRequest({ hostSlug: slug, visitToken: mode.visitToken, label }).catch(fail);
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
  }, [orders, gstRate]);

  const later = useCallback(() => setEntryNotice('This part goes live in the next update.'), []);

  const value = useMemo<RestaurantContextValue>(() => ({
    restaurantName: guestView?.restaurantName ?? '',
    activeTable, setActiveTable: noop, roleView, setRoleView, guestTab, setGuestTab,
    menu, tables, carts, orders, platformOrders: [], requests, tableRequests: [], activeAllocationRequestId: null,
    entryNotice, setEntryNotice, messages, feedbacks: [], loyaltyMembers: [], gstRate, setGstRate: noop,
    soundEnabled, setSoundEnabled, user: null, authReady: true, cloudConnected: true,
    signInCloud: async () => {}, signOutCloud: async () => {},
    addToCart, updateCartQty, updateCartItemNote, clearCart, placeOrder, setOrderStatus, setPlatformOrderStatus: noop,
    toggleSoldOut, addMenuItem: later, addRequest, resolveRequest, sendMessage,
    requestBill: later, approveBill: later, setSplitCount: later, payShare: later, markTablePaid: later, closeAndResetTable: later,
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
  }), [guestView, activeTable, roleView, guestTab, menu, tables, carts, orders, requests, entryNotice, messages, gstRate,
    soundEnabled, addToCart, updateCartQty, updateCartItemNote, clearCart, placeOrder, setOrderStatus, toggleSoldOut, later,
    addRequest, resolveRequest, sendMessage, seatTable, isGuest, toggleGroupMode, addDinerToTable, setActiveDiner, tableBill]);

  // Screens assume the table list and menu exist, so wait until both have arrived.
  const ready = isGuest ? guestView !== undefined && guestMenu !== undefined : floor !== undefined && staffMenu !== undefined;
  if (!ready) {
    return (
      <div className="min-h-screen bg-[#07292a] text-[#f5eedc] flex items-center justify-center">
        <p className="font-display text-2xl">Loading…</p>
      </div>
    );
  }
  return <RestaurantContext.Provider value={value}>{children}</RestaurantContext.Provider>;
}
