import React, { createContext, useContext, useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './firebase';

export type Category = 'Drinks' | 'Meals' | 'Desserts';
export type Allergen = 'Nuts' | 'Dairy' | 'Gluten';
export type OrderStatus = 'received' | 'accepted' | 'preparing' | 'ready' | 'served' | 'declined';
export type BillStatus = 'open' | 'bill_requested' | 'bill_approved' | 'paid';
export type RoleView = 'guest' | 'staff' | 'chef' | 'cashier' | 'manager' | 'landing';
export type StaffRole = 'staff' | 'chef' | 'cashier' | 'manager';
export type GuestTab = 'menu' | 'cart' | 'track' | 'chat' | 'bill' | 'thanks';

export const DEFAULT_STAFF_PINS: Record<StaffRole, string> = {
  staff: '1111',
  chef: '2222',
  cashier: '3333',
  manager: '4444',
};

export interface MenuItem {
  id: string;
  name: string;
  category: Category;
  price: number; // in INR rupees
  description: string;
  veg: boolean;
  allergens: Allergen[];
  image?: string;
  soldOut?: boolean;
  bestseller?: boolean;
  prepMinutes: number;
}

export interface CartItem {
  cartKey: string;
  menuItemId: string;
  quantity: number;
  unitPrice: number;
  customization?: string;
  note?: string;
  addedBy?: string;
}

export interface OrderItem {
  menuItemId: string;
  name: string;
  price: number;
  quantity: number;
  veg: boolean;
  customization?: string;
  note?: string;
  addedBy?: string;
}

export interface Order {
  /** Delivery orders: "Zomato #881". Dine-in orders show their table instead. */
  label?: string;
  id: string;
  tableNumber: number;
  items: OrderItem[];
  status: OrderStatus;
  createdAt: number;
  note?: string;
  source: 'guest' | 'staff';
  /** Kitchen ticket number (live restaurants). Shown to people instead of the internal id. */
  kotNumber?: number;
}

export interface PlatformOrder {
  id: string;
  platform: 'Zomato' | 'Swiggy' | 'Direct';
  customerName: string;
  items: OrderItem[];
  status: OrderStatus;
  createdAt: number;
}

export interface GuestRequest {
  id: string;
  tableNumber: number;
  label: string;
  status: 'open' | 'assigned' | 'resolved';
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  tableNumber: number;
  sender: 'guest' | 'staff';
  senderName: string;
  text: string;
  createdAt: number;
}

export interface TableState {
  number: number;
  seats: number;
  occupied: boolean;
  guestName?: string;
  partySize?: number;
  seatedAt?: number;
  billStatus: BillStatus;
  splitCount: number;
  paidShares: number[];
  qrToken: string;
  groupMode: boolean;
  activeDiner: string;
  diners: string[];
}

export interface TableAllocationRequest {
  id: string;
  guestName: string;
  partySize: number;
  phone?: string;
  note?: string;
  status: 'waiting' | 'allocated' | 'cancelled';
  allocatedTable?: number;
  createdAt: number;
}

export interface FeedbackEntry {
  id: string;
  tableNumber: number;
  rating: number;
  comment: string;
  guestName: string;
  createdAt: number;
}

export interface LoyaltyMember {
  id: string;
  phone: string;
  name: string;
  points: number;
  visits: number;
  favorites: string[];
  updatedAt: number;
}

export const INITIAL_MENU: MenuItem[] = [
  {
    id: 'mint-mojito',
    name: 'Fresh Mint Mojito',
    category: 'Drinks',
    price: 140,
    description: 'Lime, mint and soda over ice.',
    veg: true,
    allergens: [],
    bestseller: true,
    image: '/src/assets/images/dish_mint_mojito_1796466937492.jpg',
    prepMinutes: 4,
  },
  {
    id: 'cold-coffee',
    name: 'Cold Coffee with Ice Cream',
    category: 'Drinks',
    price: 140,
    description: 'Chilled coffee topped with a scoop of ice cream.',
    veg: true,
    allergens: ['Dairy'],
    image: '/src/assets/images/dish_cold_coffee_1796466940319.jpg',
    prepMinutes: 5,
  },
  {
    id: 'masala-chai',
    name: 'Masala Chai',
    category: 'Drinks',
    price: 60,
    description: 'Milk tea simmered with whole spices.',
    veg: true,
    allergens: ['Dairy'],
    image: '/src/assets/images/dish_masala_chai_1796467297806.jpg',
    prepMinutes: 6,
  },
  {
    id: 'paneer-butter-masala',
    name: 'Paneer Butter Masala',
    category: 'Meals',
    price: 260,
    description: 'Soft paneer in a buttery tomato gravy.',
    veg: true,
    allergens: ['Dairy', 'Nuts'],
    bestseller: true,
    image: '/src/assets/images/dish_paneer_butter_masala_1796466937927.jpg',
    prepMinutes: 14,
  },
  {
    id: 'chicken-biryani',
    name: 'Chicken Biryani',
    category: 'Meals',
    price: 320,
    description: 'Long grain rice and chicken cooked on a low flame.',
    veg: false,
    allergens: ['Dairy'],
    bestseller: true,
    image: '/src/assets/images/dish_chicken_biryani_1796466938055.jpg',
    prepMinutes: 18,
  },
  {
    id: 'veg-sandwich',
    name: 'Veg Sandwich',
    category: 'Meals',
    price: 120,
    description: 'Grilled bread with fresh vegetables.',
    veg: true,
    allergens: ['Gluten', 'Dairy'],
    image: '/src/assets/images/dish_veg_sandwich_1796467298346.jpg',
    prepMinutes: 8,
  },
  {
    id: 'margherita-pizza',
    name: 'Margherita Pizza',
    category: 'Meals',
    price: 280,
    description: 'Tomato, mozzarella and basil.',
    veg: true,
    allergens: ['Gluten', 'Dairy'],
    image: '/src/assets/images/dish_margherita_pizza_1796466938899.jpg',
    prepMinutes: 15,
  },
  {
    id: 'butter-naan',
    name: 'Butter Naan',
    category: 'Meals',
    price: 50,
    description: 'Tandoor bread brushed with butter.',
    veg: true,
    allergens: ['Gluten', 'Dairy'],
    image: '/src/assets/images/dish_butter_naan_1796467298304.jpg',
    prepMinutes: 6,
  },
  {
    id: 'gulab-jamun',
    name: 'Gulab Jamun',
    category: 'Desserts',
    price: 110,
    description: 'Warm jamuns in cardamom syrup.',
    veg: true,
    allergens: ['Dairy', 'Gluten'],
    image: '/src/assets/images/dish_gulab_jamun_1796467298155.jpg',
    soldOut: true,
    prepMinutes: 5,
  },
  {
    id: 'chocolate-brownie',
    name: 'Chocolate Brownie',
    category: 'Desserts',
    price: 150,
    description: 'Dense chocolate brownie.',
    veg: true,
    allergens: ['Gluten', 'Dairy', 'Nuts'],
    bestseller: true,
    image: '/src/assets/images/dish_chocolate_brownie_1796466939012.jpg',
    prepMinutes: 7,
  },
  {
    id: 'vanilla-ice-cream',
    name: 'Vanilla Ice Cream',
    category: 'Desserts',
    price: 100,
    description: 'Two scoops of vanilla.',
    veg: true,
    allergens: ['Dairy'],
    image: '/src/assets/images/dish_vanilla_ice_cream_1796467298950.jpg',
    prepMinutes: 3,
  },
];

const INITIAL_TABLES: TableState[] = [
  { number: 1, seats: 4, occupied: true, guestName: 'Aanya', partySize: 3, seatedAt: Date.now() - 22 * 60 * 1000, billStatus: 'open', splitCount: 1, paidShares: [], qrToken: 'T1-8492', groupMode: false, activeDiner: 'Aanya', diners: ['Aanya'] },
  { number: 2, seats: 2, occupied: true, guestName: 'Rohan', partySize: 2, seatedAt: Date.now() - 18 * 60 * 1000, billStatus: 'open', splitCount: 1, paidShares: [], qrToken: 'T2-3104', groupMode: false, activeDiner: 'Rohan', diners: ['Rohan'] },
  { number: 3, seats: 6, occupied: false, billStatus: 'open', splitCount: 1, paidShares: [], qrToken: 'T3-5921', groupMode: false, activeDiner: 'Guest', diners: ['Guest'] },
  { number: 4, seats: 4, occupied: true, guestName: 'Vikram', partySize: 4, seatedAt: Date.now() - 32 * 60 * 1000, billStatus: 'bill_requested', splitCount: 2, paidShares: [], qrToken: 'T4-1187', groupMode: false, activeDiner: 'Vikram', diners: ['Vikram'] },
  { number: 5, seats: 4, occupied: false, billStatus: 'open', splitCount: 1, paidShares: [], qrToken: 'T5-6420', groupMode: false, activeDiner: 'Guest', diners: ['Guest'] },
  { number: 6, seats: 8, occupied: false, billStatus: 'open', splitCount: 1, paidShares: [], qrToken: 'T6-9073', groupMode: false, activeDiner: 'Guest', diners: ['Guest'] },
];

const INITIAL_ORDERS: Order[] = [
  {
    id: 'ORD-204',
    tableNumber: 2,
    status: 'preparing',
    createdAt: Date.now() - 16 * 60 * 1000,
    source: 'guest',
    items: [
      { menuItemId: 'margherita-pizza', name: 'Margherita Pizza', price: 280, quantity: 1, veg: true },
      { menuItemId: 'cold-coffee', name: 'Cold Coffee with Ice Cream', price: 140, quantity: 2, veg: true },
    ],
  },
  {
    id: 'ORD-203',
    tableNumber: 4,
    status: 'served',
    createdAt: Date.now() - 28 * 60 * 1000,
    source: 'staff',
    items: [
      { menuItemId: 'paneer-butter-masala', name: 'Paneer Butter Masala', price: 260, quantity: 1, veg: true },
      { menuItemId: 'butter-naan', name: 'Butter Naan', price: 50, quantity: 3, veg: true },
    ],
  },
];

const INITIAL_PLATFORM_ORDERS: PlatformOrder[] = [
  {
    id: 'ZOM-881',
    platform: 'Zomato',
    customerName: 'Aarav Mehta',
    status: 'preparing',
    createdAt: Date.now() - 6 * 60 * 1000,
    items: [
      { menuItemId: 'chicken-biryani', name: 'Chicken Biryani', price: 320, quantity: 2, veg: false },
      { menuItemId: 'mint-mojito', name: 'Fresh Mint Mojito', price: 140, quantity: 1, veg: true },
    ],
  },
];

const INITIAL_REQUESTS: GuestRequest[] = [
  { id: 'REQ-1', tableNumber: 2, label: 'Extra Cutlery', status: 'open', createdAt: Date.now() - 3 * 60 * 1000 },
];

const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'MSG-1',
    tableNumber: 1,
    sender: 'staff',
    senderName: 'The Grand Hotel Host',
    text: 'Welcome to Table 1. Let us know here if you need extra plates, chilled water, or spice adjustments.',
    createdAt: Date.now() - 4 * 60 * 1000,
  },
];

const INITIAL_LOYALTY: LoyaltyMember[] = [
  {
    id: 'LOY-9876543210',
    phone: '+91 98765 43210',
    name: 'Riya Sharma',
    points: 240,
    visits: 4,
    favorites: ['Paneer Butter Masala', 'Fresh Mint Mojito'],
    updatedAt: Date.now() - 86400000,
  },
];

export function fmt(rupees: number): string {
  // Whole rupees show plain; a bill with paise (a discount, GST halves) shows both digits so lines add up.
  if (Number.isInteger(rupees)) return `₹${rupees.toLocaleString('en-IN')}`;
  return `₹${rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function orderTotal(items: { price: number; quantity: number }[]): number {
  return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

const STORAGE_KEY = 'zaqsa-restaurant-state-v1';
const REQUEST_SESSION_KEY = 'zaqsa-active-table-request-v1';
const QR_CUSTOMER_SESSION_KEY = 'zaqsa-qr-customer-v1';
const SYNC_CHANNEL = 'zaqsa-restaurant-sync';

/** The same-Wi-Fi dev sync exists only in development; in production it answers 'off' without a request. */
const devSyncFetch = (input: string, init?: RequestInit): Promise<Response> =>
  process.env.NODE_ENV === 'production' ? Promise.resolve(new Response(null, { status: 404 })) : fetch(input, init);

export function getDefaultQrBaseOrigin(): string {
  if (typeof window === 'undefined') return 'https://zaqsa.hotel';
  const host = window.location.hostname;
  const envLan = process.env.NEXT_PUBLIC_DEV_LAN_ORIGIN;
  if (
    (host === 'localhost' || host === '127.0.0.1') &&
    typeof envLan === 'string' &&
    envLan.length > 0
  ) {
    return envLan;
  }
  return window.location.origin;
}

interface PersistedRestaurantState {
  menu: MenuItem[];
  tables: TableState[];
  carts: Record<number, CartItem[]>;
  orders: Order[];
  platformOrders: PlatformOrder[];
  requests: GuestRequest[];
  tableRequests: TableAllocationRequest[];
  messages: ChatMessage[];
  feedbacks: FeedbackEntry[];
  loyaltyMembers: LoyaltyMember[];
  gstRate: number;
  staffPins: Record<StaffRole, string>;
}

function loadPersistedState(): Partial<PersistedRestaurantState> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedRestaurantState>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function loadSavedRequestId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(REQUEST_SESSION_KEY);
  } catch {
    return null;
  }
}

function loadSavedQrCustomerSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(QR_CUSTOMER_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function saveQrCustomerSession(val: boolean) {
  if (typeof window === 'undefined') return;
  try {
    if (val) window.sessionStorage.setItem(QR_CUSTOMER_SESSION_KEY, '1');
    else window.sessionStorage.removeItem(QR_CUSTOMER_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

function saveRequestIdSession(id: string | null) {
  if (typeof window === 'undefined') return;
  try {
    if (id) window.sessionStorage.setItem(REQUEST_SESSION_KEY, id);
    else window.sessionStorage.removeItem(REQUEST_SESSION_KEY);
  } catch {
    // ignore storage quota errors
  }
}

function syncTableUrl(tableNumber: number | null, token?: string, keepCheckin = false) {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('role');
    if (tableNumber !== null) {
      url.searchParams.delete('checkin');
      url.searchParams.set('table', String(tableNumber));
      if (token) url.searchParams.set('token', token);
      else url.searchParams.delete('token');
    } else {
      url.searchParams.delete('table');
      url.searchParams.delete('token');
      if (keepCheckin) url.searchParams.set('checkin', '1');
      else url.searchParams.delete('checkin');
      if (/^\/(t\/\d+|staff|chef|cashier|manager|admin)\/?$/i.test(url.pathname)) {
        url.pathname = '/';
      }
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore history errors
  }
}

interface InitialRoute {
  tableNumber: number;
  roleView: RoleView;
  expiredNotice: string | null;
  seatOnOpen: boolean;
  qrCustomerSession: boolean;
}

function getInitialRouteFromUrl(currentTables: TableState[]): InitialRoute {
  if (typeof window === 'undefined') {
    return {
      tableNumber: 1,
      roleView: 'manager',
      expiredNotice: null,
      seatOnOpen: false,
      qrCustomerSession: false,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const roleParam = params.get('role') as RoleView | null;
  const validRoles: RoleView[] = ['guest', 'staff', 'chef', 'cashier', 'manager', 'landing'];

  const tParam = Number(params.get('table'));
  const tokenParam = params.get('token');
  const checkinParam = params.get('checkin');
  const pathMatch = window.location.pathname.match(/\/t\/(\d+)/);
  const pathTable = pathMatch ? Number(pathMatch[1]) : NaN;
  const requestedTable =
    tParam >= 1 && tParam <= 6 ? tParam : pathTable >= 1 && pathTable <= 6 ? pathTable : null;

  if (requestedTable !== null) {
    saveQrCustomerSession(true);
    const matchedTable = currentTables.find((t) => t.number === requestedTable);
    if (tokenParam && matchedTable && matchedTable.qrToken !== tokenParam) {
      return {
        tableNumber: requestedTable,
        roleView: 'landing',
        expiredNotice: `That QR code for Table ${requestedTable} has expired. Please scan the current QR on your table or select an available table below.`,
        seatOnOpen: false,
        qrCustomerSession: true,
      };
    }
    return {
      tableNumber: requestedTable,
      roleView: 'guest',
      expiredNotice: null,
      seatOnOpen: true,
      qrCustomerSession: true,
    };
  }

  if (checkinParam === '1' || checkinParam === 'true') {
    saveQrCustomerSession(true);
    return {
      tableNumber: 1,
      roleView: 'landing',
      expiredNotice: null,
      seatOnOpen: false,
      qrCustomerSession: true,
    };
  }

  if (loadSavedQrCustomerSession()) {
    return {
      tableNumber: 1,
      roleView: 'landing',
      expiredNotice: null,
      seatOnOpen: false,
      qrCustomerSession: true,
    };
  }

  const cleanPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (cleanPath === '/staff') {
    return { tableNumber: 1, roleView: 'staff', expiredNotice: null, seatOnOpen: false, qrCustomerSession: false };
  }
  if (cleanPath === '/chef' || cleanPath === '/kitchen') {
    return { tableNumber: 1, roleView: 'chef', expiredNotice: null, seatOnOpen: false, qrCustomerSession: false };
  }
  if (cleanPath === '/cashier') {
    return { tableNumber: 1, roleView: 'cashier', expiredNotice: null, seatOnOpen: false, qrCustomerSession: false };
  }
  if (cleanPath === '/manager' || cleanPath === '/admin') {
    return { tableNumber: 1, roleView: 'manager', expiredNotice: null, seatOnOpen: false, qrCustomerSession: false };
  }

  if (roleParam && validRoles.includes(roleParam)) {
    return {
      tableNumber: 1,
      roleView: roleParam,
      expiredNotice: null,
      seatOnOpen: false,
      qrCustomerSession: false,
    };
  }

  return {
    tableNumber: 1,
    roleView: 'manager',
    expiredNotice: null,
    seatOnOpen: false,
    qrCustomerSession: false,
  };
}

export interface AddToCartOptions {
  unitPrice?: number;
  customization?: string;
  note?: string;
}

/** What a live restaurant's server says about one table's bill. Rupees, already converted from paise. */
export interface LiveBill {
  /** Set once the server has made the bill; needed for the receipt. */
  id?: string;
  status: 'open' | 'requested' | 'approved' | 'paid' | 'void';
  invoiceNo?: string;
  subtotal: number;
  discount: number;
  serviceCharge: number;
  gst: number;
  roundOff: number;
  total: number;
  splitCount: number;
  shares: number[];
  paidShares: number[];
  remaining: number;
  upiId?: string;
  upiPayeeName?: string;
}

export type PayMethod = 'cash' | 'upi' | 'card' | 'other';

export interface RestaurantContextValue {
  /** True when this screen runs on the live backend (not the local demo). */
  live?: boolean;
  /** True on a paired kitchen screen, which may only work the kitchen queue. */
  kitchenScreen?: boolean;
  /** The restaurant's address word on a live screen. */
  liveSlug?: string;
  /** The guest's bill, for saving to their phone. */
  receipt?: import('./saveBill').Receipt;
  liveBillFor?: (tableNumber: number) => LiveBill | null;
  recordPayment?: (tableNumber: number, method: PayMethod, share?: number, reference?: string) => Promise<string | null>;
  applyDiscount?: (tableNumber: number, discountRupees: number, overridePin?: string) => Promise<{ ok: boolean; reason?: string }>;
  /** Guest only: true when the cashier has closed the table. */
  submitLiveFeedback?: (rating: number, comment: string) => void;
  restaurantName: string;
  activeTable: number;
  setActiveTable: (table: number) => void;
  roleView: RoleView;
  setRoleView: (role: RoleView) => void;
  guestTab: GuestTab;
  setGuestTab: (tab: GuestTab) => void;
  menu: MenuItem[];
  tables: TableState[];
  carts: Record<number, CartItem[]>;
  orders: Order[];
  platformOrders: PlatformOrder[];
  requests: GuestRequest[];
  tableRequests: TableAllocationRequest[];
  activeAllocationRequestId: string | null;
  entryNotice: string | null;
  setEntryNotice: (msg: string | null) => void;
  messages: ChatMessage[];
  feedbacks: FeedbackEntry[];
  loyaltyMembers: LoyaltyMember[];
  gstRate: number;
  setGstRate: (rate: number) => void;
  soundEnabled: boolean;
  setSoundEnabled: (v: boolean) => void;
  user: User | null;
  authReady: boolean;
  cloudConnected: boolean;
  signInCloud: () => Promise<void>;
  signOutCloud: () => Promise<void>;
  addToCart: (tableNumber: number, menuItemId: string, opts?: AddToCartOptions) => void;
  updateCartQty: (tableNumber: number, cartKeyOrMenuId: string, delta: number) => void;
  updateCartItemNote: (tableNumber: number, cartKey: string, note: string) => void;
  clearCart: (tableNumber: number) => void;
  placeOrder: (tableNumber: number, note?: string, source?: 'guest' | 'staff') => Order | null;
  setOrderStatus: (orderId: string, status: OrderStatus) => void;
  setPlatformOrderStatus: (orderId: string, status: OrderStatus) => void;
  toggleSoldOut: (menuItemId: string) => void;
  addMenuItem: (item: Omit<MenuItem, 'id'>) => void;
  /** Live mode resolves to whether the server took it. */
  addRequest: (tableNumber: number, label: string) => void | Promise<boolean>;
  payChoice?: string | null;
  setPayChoice?: (label: string | null) => void;
  resolveRequest: (requestId: string, nextStatus: 'assigned' | 'resolved') => void;
  sendMessage: (tableNumber: number, sender: 'guest' | 'staff', text: string) => void;
  requestBill: (tableNumber: number) => void | Promise<boolean>;
  approveBill: (tableNumber: number) => void;
  setSplitCount: (tableNumber: number, count: number) => void;
  payShare: (tableNumber: number, shareIndex: number) => void;
  markTablePaid: (tableNumber: number) => void;
  closeAndResetTable: (tableNumber: number) => void;
  rotateQrToken: (tableNumber: number) => void;
  allocateBestTable: (
    partySize: number,
    guestName?: string
  ) => { ok: true; table: TableState } | { ok: false; reason: string };
  seatTable: (
    tableNumber: number,
    opts?: { guestName?: string; partySize?: number; enterGuest?: boolean }
  ) => void;
  joinSeatedTable: (tableNumber: number, dinerName: string) => void;
  requestTableAllocation: (
    guestName: string,
    partySize: number,
    opts?: { phone?: string; note?: string }
  ) => TableAllocationRequest;
  allocateRequestToTable: (requestId: string, tableNumber: number) => void;
  cancelTableRequest: (requestId: string) => void;
  openAllocatedRequest: (requestId: string) => void;
  openTableByQrInput: (input: string) => { ok: boolean; error?: string };
  leaveTable: () => void;
  resetDemoData: () => void;
  qrCustomerSession: boolean;
  lanOrigin: string;
  staffPins: Record<StaffRole, string>;
  updateStaffPin: (role: StaffRole, pin: string) => void;
  toggleGroupMode: (tableNumber: number, enabled: boolean) => void;
  addDinerToTable: (tableNumber: number, name: string) => void;
  setActiveDiner: (tableNumber: number, name: string) => void;
  saveFeedback: (tableNumber: number, rating: number, comment: string, guestName: string) => void;
  joinLoyalty: (phone: string, name: string, pointsEarned: number, favorites: string[]) => LoyaltyMember;
  tableBill: (tableNumber: number) => { subtotal: number; gst: number; total: number; items: OrderItem[] };
}

export const RestaurantContext = createContext<RestaurantContextValue | null>(null);

export const RestaurantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialRef = useRef<{
    persisted: Partial<PersistedRestaurantState> | null;
    route: InitialRoute;
  } | null>(null);
  if (initialRef.current === null) {
    const persisted = loadPersistedState();
    const baseTables = persisted?.tables?.length ? persisted.tables : INITIAL_TABLES;
    const route = getInitialRouteFromUrl(baseTables);
    const hydratedTables =
      route.seatOnOpen
        ? baseTables.map((t) =>
            t.number === route.tableNumber && !t.occupied
              ? {
                  ...t,
                  occupied: true,
                  guestName: t.guestName || 'QR Guest',
                  partySize: t.partySize || 1,
                  seatedAt: Date.now(),
                  activeDiner: t.activeDiner && t.activeDiner !== 'Guest' ? t.activeDiner : 'You',
                  diners: t.diners?.length ? t.diners : ['You'],
                }
              : t
          )
        : baseTables;
    initialRef.current = {
      persisted: persisted ? { ...persisted, tables: hydratedTables } : { tables: hydratedTables },
      route,
    };
  }

  const initPersisted = initialRef.current.persisted;
  const initRoute = initialRef.current.route;

  const [activeTable, setActiveTable] = useState<number>(initRoute.tableNumber);
  const [roleView, setRoleViewRaw] = useState<RoleView>(initRoute.roleView);
  const qrCustomerSession = initRoute.qrCustomerSession;
  const setRoleView = useCallback(
    (next: RoleView) => {
      if (qrCustomerSession && next !== 'guest' && next !== 'landing') {
        return;
      }
      setRoleViewRaw(next);
    },
    [qrCustomerSession]
  );
  const [guestTab, setGuestTab] = useState<GuestTab>('menu');
  const [menu, setMenu] = useState<MenuItem[]>(initPersisted?.menu ?? INITIAL_MENU);
  const [tables, setTables] = useState<TableState[]>(initPersisted?.tables ?? INITIAL_TABLES);
  const [carts, setCarts] = useState<Record<number, CartItem[]>>(initPersisted?.carts ?? {});
  const [orders, setOrders] = useState<Order[]>(initPersisted?.orders ?? INITIAL_ORDERS);
  const [platformOrders, setPlatformOrders] = useState<PlatformOrder[]>(
    initPersisted?.platformOrders ?? INITIAL_PLATFORM_ORDERS
  );
  const [requests, setRequests] = useState<GuestRequest[]>(
    initPersisted?.requests ?? INITIAL_REQUESTS
  );
  const [tableRequests, setTableRequests] = useState<TableAllocationRequest[]>(
    initPersisted?.tableRequests ?? []
  );
  const [activeAllocationRequestId, setActiveAllocationRequestId] = useState<string | null>(
    loadSavedRequestId
  );
  const [entryNotice, setEntryNotice] = useState<string | null>(initRoute.expiredNotice);
  const [messages, setMessages] = useState<ChatMessage[]>(
    initPersisted?.messages ?? INITIAL_MESSAGES
  );
  const [feedbacks, setFeedbacks] = useState<FeedbackEntry[]>(initPersisted?.feedbacks ?? []);
  const [loyaltyMembers, setLoyaltyMembers] = useState<LoyaltyMember[]>(
    initPersisted?.loyaltyMembers ?? INITIAL_LOYALTY
  );
  const [gstRate, setGstRate] = useState<number>(initPersisted?.gstRate ?? 5);
  const [staffPins, setStaffPins] = useState<Record<StaffRole, string>>(
    initPersisted?.staffPins ?? DEFAULT_STAFF_PINS
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cloudConnected, setCloudConnected] = useState<boolean>(false);
  const [lanOrigin, setLanOrigin] = useState<string>(getDefaultQrBaseOrigin);
  const seededMenuRef = useRef<boolean>(false);
  const isApplyingSyncRef = useRef<boolean>(false);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const clientIdRef = useRef<string>(
    typeof Math !== 'undefined' ? `c-${Math.random().toString(36).slice(2, 10)}` : 'c-ssr'
  );
  const syncVersionRef = useRef<number>(0);
  const hasBootstrappedSyncRef = useRef<boolean>(false);

  const applySnapshot = useCallback((next: Partial<PersistedRestaurantState>) => {
    isApplyingSyncRef.current = true;
    if (Array.isArray(next.menu)) setMenu(next.menu);
    if (Array.isArray(next.tables)) setTables(next.tables);
    if (next.carts && typeof next.carts === 'object') setCarts(next.carts);
    if (Array.isArray(next.orders)) setOrders(next.orders);
    if (Array.isArray(next.platformOrders)) setPlatformOrders(next.platformOrders);
    if (Array.isArray(next.requests)) setRequests(next.requests);
    if (Array.isArray(next.tableRequests)) setTableRequests(next.tableRequests);
    if (Array.isArray(next.messages)) setMessages(next.messages);
    if (Array.isArray(next.feedbacks)) setFeedbacks(next.feedbacks);
    if (Array.isArray(next.loyaltyMembers)) setLoyaltyMembers(next.loyaltyMembers);
    if (typeof next.gstRate === 'number') setGstRate(next.gstRate);
    if (next.staffPins && typeof next.staffPins === 'object') setStaffPins(next.staffPins);
  }, []);

  // Persist & broadcast local state across tabs + Vite LAN dev server for live Phone <-> Manager sync
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isApplyingSyncRef.current) {
      isApplyingSyncRef.current = false;
      return;
    }
    const payload: PersistedRestaurantState = {
      menu,
      tables,
      carts,
      orders,
      platformOrders,
      requests,
      tableRequests,
      messages,
      feedbacks,
      loyaltyMembers,
      gstRate,
      staffPins,
    };
    try {
      const serialized = JSON.stringify(payload);
      window.localStorage.setItem(STORAGE_KEY, serialized);
      channelRef.current?.postMessage(payload);
    } catch {
      // ignore storage errors
    }

    if (!hasBootstrappedSyncRef.current) return;
    const timer = window.setTimeout(() => {
      devSyncFetch('/api/zaqsa-state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: clientIdRef.current, data: payload }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((json: { version?: number } | null) => {
          if (json?.version && json.version > syncVersionRef.current) {
            syncVersionRef.current = json.version;
          }
        })
        .catch(() => {});
    }, 120);
    return () => window.clearTimeout(timer);
  }, [
    menu,
    tables,
    carts,
    orders,
    platformOrders,
    requests,
    tableRequests,
    messages,
    feedbacks,
    loyaltyMembers,
    gstRate,
    staffPins,
  ]);

  // Listen for updates from other browser tabs AND poll LAN dev server sync
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let bc: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      bc = new BroadcastChannel(SYNC_CHANNEL);
      channelRef.current = bc;
      bc.onmessage = (ev: MessageEvent<Partial<PersistedRestaurantState>>) => {
        if (ev.data && typeof ev.data === 'object') applySnapshot(ev.data);
      };
    }

    const onStorage = (ev: StorageEvent) => {
      if (ev.key === STORAGE_KEY && ev.newValue) {
        try {
          applySnapshot(JSON.parse(ev.newValue) as Partial<PersistedRestaurantState>);
        } catch {
          // ignore malformed payload
        }
      }
    };
    window.addEventListener('storage', onStorage);

    // Initial pull from dev sync server so phone QR scan inherits Manager's live tables/menu/tokens
    devSyncFetch('/api/zaqsa-state')
      .then((r) => (r.ok ? r.json() : null))
      .then((res: { version?: number; clientId?: string; lanOrigin?: string; data?: Partial<PersistedRestaurantState> | null } | null) => {
        hasBootstrappedSyncRef.current = true;
        if (!res) return;
        if (res.lanOrigin) setLanOrigin(res.lanOrigin);
        if (res.version) syncVersionRef.current = res.version;
        if (res.data) {
          const nextData = { ...res.data };
          if (initRoute.seatOnOpen && Array.isArray(nextData.tables)) {
            nextData.tables = nextData.tables.map((t) =>
              t.number === initRoute.tableNumber && !t.occupied
                ? {
                    ...t,
                    occupied: true,
                    guestName: t.guestName || 'QR Guest',
                    partySize: t.partySize || 1,
                    seatedAt: Date.now(),
                  }
                : t
            );
          }
          applySnapshot(nextData);
        } else if (!qrCustomerSession) {
          devSyncFetch('/api/zaqsa-state', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              clientId: clientIdRef.current,
              data: {
                menu,
                tables,
                carts,
                orders,
                platformOrders,
                requests,
                tableRequests,
                messages,
                feedbacks,
                loyaltyMembers,
                gstRate,
                staffPins,
              },
            }),
          }).catch(() => {});
        }
      })
      .catch(() => {
        hasBootstrappedSyncRef.current = true;
      });

    const pollId = window.setInterval(() => {
      devSyncFetch('/api/zaqsa-state')
        .then((r) => (r.ok ? r.json() : null))
        .then((res: { version?: number; clientId?: string; data?: Partial<PersistedRestaurantState> | null } | null) => {
          if (
            res &&
            typeof res.version === 'number' &&
            res.version > syncVersionRef.current &&
            res.clientId !== clientIdRef.current &&
            res.data
          ) {
            syncVersionRef.current = res.version;
            applySnapshot(res.data);
          }
        })
        .catch(() => {});
    }, 1500);

    return () => {
      window.clearInterval(pollId);
      window.removeEventListener('storage', onStorage);
      bc?.close();
      channelRef.current = null;
    };
  }, [applySnapshot]);

  // Startup connection validation & Auth observer
  useEffect(() => {
    testConnection().then((ok) => setCloudConnected(ok));
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Firestore real-time sync when signed in with verified account
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;

    const isAdmin = user.email === ADMIN_EMAIL;

    const menuQ = query(collection(db, 'menuItems'), where('price', '>=', 0), limit(50));
    const unsubMenu = onSnapshot(
      menuQ,
      (snap) => {
        if (snap.empty && isAdmin && !seededMenuRef.current) {
          seededMenuRef.current = true;
          INITIAL_MENU.forEach((m) => {
            setDoc(doc(db, 'menuItems', m.id), {
              name: m.name,
              category: m.category,
              price: m.price,
              description: m.description,
              veg: m.veg,
              soldOut: Boolean(m.soldOut),
              bestseller: Boolean(m.bestseller),
              prepMinutes: m.prepMinutes,
              image: m.image ?? '',
              ownerId: user.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }).catch((err) => handleFirestoreError(err, OperationType.WRITE, `menuItems/${m.id}`));
          });
          return;
        }
        if (!snap.empty) {
          setMenu((prev) => {
            const byId = new Map(prev.map((p) => [p.id, p]));
            const synced: MenuItem[] = snap.docs.map((d) => {
              const data = d.data();
              const existing = byId.get(d.id);
              return {
                id: d.id,
                name: String(data.name ?? existing?.name ?? ''),
                category: (data.category as Category) ?? existing?.category ?? 'Meals',
                price: Number(data.price ?? existing?.price ?? 0),
                description: String(data.description ?? existing?.description ?? ''),
                veg: Boolean(data.veg ?? existing?.veg ?? true),
                soldOut: Boolean(data.soldOut ?? false),
                bestseller: Boolean(data.bestseller ?? existing?.bestseller ?? false),
                prepMinutes: Number(data.prepMinutes ?? existing?.prepMinutes ?? 10),
                image: String(data.image ?? existing?.image ?? ''),
                allergens: existing?.allergens ?? [],
              };
            });
            return synced;
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'menuItems')
    );

    const ordersQ = isAdmin
      ? query(collection(db, 'orders'), limit(50))
      : query(collection(db, 'orders'), where('ownerId', '==', user.uid), limit(50));

    const unsubOrders = onSnapshot(
      ordersQ,
      (snap) => {
        if (snap.empty) return;
        const remoteOrders: Order[] = snap.docs.map((d) => {
          const data = d.data();
          let parsedItems: OrderItem[] = [];
          try {
            const raw = JSON.parse(String(data.itemSummary ?? '[]'));
            if (Array.isArray(raw)) parsedItems = raw;
          } catch {
            parsedItems = [];
          }
          const createdMs =
            data.createdAt && typeof data.createdAt.toMillis === 'function'
              ? data.createdAt.toMillis()
              : Date.now();
          return {
            id: d.id,
            tableNumber: Number(data.tableNumber ?? 1),
            status: (data.status as OrderStatus) ?? 'received',
            items: parsedItems,
            createdAt: createdMs,
            note: data.note ? String(data.note) : undefined,
            source: (data.source as 'guest' | 'staff') ?? 'guest',
          };
        });
        setOrders((prev) => {
          const remoteIds = new Set(remoteOrders.map((r) => r.id));
          const localOnly = prev.filter((p) => !remoteIds.has(p.id));
          return [...remoteOrders, ...localOnly].sort((a, b) => b.createdAt - a.createdAt);
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const reqQ = isAdmin
      ? query(collection(db, 'requests'), limit(50))
      : query(collection(db, 'requests'), where('ownerId', '==', user.uid), limit(50));

    const unsubReqs = onSnapshot(
      reqQ,
      (snap) => {
        if (snap.empty) return;
        const remoteReqs: GuestRequest[] = snap.docs.map((d) => {
          const data = d.data();
          const createdMs =
            data.createdAt && typeof data.createdAt.toMillis === 'function'
              ? data.createdAt.toMillis()
              : Date.now();
          return {
            id: d.id,
            tableNumber: Number(data.tableNumber ?? 1),
            label: String(data.label ?? ''),
            status: (data.status as 'open' | 'assigned' | 'resolved') ?? 'open',
            createdAt: createdMs,
          };
        });
        setRequests((prev) => {
          const remoteIds = new Set(remoteReqs.map((r) => r.id));
          const localOnly = prev.filter((p) => !remoteIds.has(p.id));
          return [...remoteReqs, ...localOnly].sort((a, b) => b.createdAt - a.createdAt);
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'requests')
    );

    const loyaltyQ = isAdmin
      ? query(collection(db, 'loyalty'), limit(50))
      : query(collection(db, 'loyalty'), where('ownerId', '==', user.uid), limit(50));

    const unsubLoyalty = onSnapshot(
      loyaltyQ,
      (snap) => {
        if (snap.empty) return;
        const members: LoyaltyMember[] = snap.docs.map((d) => {
          const data = d.data();
          const updatedMs =
            data.updatedAt && typeof data.updatedAt.toMillis === 'function'
              ? data.updatedAt.toMillis()
              : Date.now();
          return {
            id: d.id,
            phone: String(data.phone ?? ''),
            name: String(data.name ?? ''),
            points: Number(data.points ?? 0),
            visits: Number(data.visits ?? 1),
            favorites: [],
            updatedAt: updatedMs,
          };
        });
        setLoyaltyMembers((prev) => {
          const remoteIds = new Set(members.map((m) => m.id));
          const localOnly = prev.filter((p) => !remoteIds.has(p.id));
          return [...members, ...localOnly];
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'loyalty')
    );

    return () => {
      unsubMenu();
      unsubOrders();
      unsubReqs();
      unsubLoyalty();
    };
  }, [authReady, user]);

  const signInCloud = useCallback(async () => {
    await signInWithGoogle();
  }, []);

  const signOutCloud = useCallback(async () => {
    await signOutUser();
  }, []);

  const addToCart = useCallback(
    (tableNumber: number, menuItemId: string, opts?: AddToCartOptions) => {
      const item = menu.find((m) => m.id === menuItemId);
      if (!item || item.soldOut) return;
      const table = tables.find((t) => t.number === tableNumber);
      const addedBy = table?.groupMode ? table.activeDiner : undefined;
      const unitPrice = opts?.unitPrice ?? item.price;
      const customization = opts?.customization?.trim() || undefined;
      const cartKey = `${menuItemId}::${customization ?? 'standard'}::${unitPrice}`;

      setCarts((prev) => {
        const current = prev[tableNumber] ?? [];
        const existing = current.find((c) => c.cartKey === cartKey);
        if (existing) {
          return {
            ...prev,
            [tableNumber]: current.map((c) =>
              c.cartKey === cartKey
                ? { ...c, quantity: c.quantity + 1, note: opts?.note ?? c.note }
                : c
            ),
          };
        }
        return {
          ...prev,
          [tableNumber]: [
            ...current,
            {
              cartKey,
              menuItemId,
              quantity: 1,
              unitPrice,
              customization,
              note: opts?.note,
              addedBy,
            },
          ],
        };
      });
    },
    [menu, tables]
  );

  const updateCartQty = useCallback(
    (tableNumber: number, cartKeyOrMenuId: string, delta: number) => {
      setCarts((prev) => {
        const current = prev[tableNumber] ?? [];
        let matched = false;
        const next = current
          .map((c) => {
            if (c.cartKey === cartKeyOrMenuId) {
              matched = true;
              return { ...c, quantity: c.quantity + delta };
            }
            return c;
          })
          .filter((c) => c.quantity > 0);

        if (!matched) {
          const fallbackNext = current
            .map((c, idx) => {
              const firstMatchIdx = current.findIndex((x) => x.menuItemId === cartKeyOrMenuId);
              if (idx === firstMatchIdx) {
                return { ...c, quantity: c.quantity + delta };
              }
              return c;
            })
            .filter((c) => c.quantity > 0);
          return { ...prev, [tableNumber]: fallbackNext };
        }
        return { ...prev, [tableNumber]: next };
      });
    },
    []
  );

  const updateCartItemNote = useCallback((tableNumber: number, cartKey: string, note: string) => {
    setCarts((prev) => {
      const current = prev[tableNumber] ?? [];
      return {
        ...prev,
        [tableNumber]: current.map((c) => (c.cartKey === cartKey ? { ...c, note } : c)),
      };
    });
  }, []);

  const clearCart = useCallback((tableNumber: number) => {
    setCarts((prev) => ({ ...prev, [tableNumber]: [] }));
  }, []);

  const placeOrder = useCallback(
    (tableNumber: number, note?: string, source: 'guest' | 'staff' = 'guest'): Order | null => {
      const cart = carts[tableNumber] ?? [];
      if (cart.length === 0) return null;

      const orderItems: OrderItem[] = [];
      for (const c of cart) {
        const m = menu.find((item) => item.id === c.menuItemId);
        if (m) {
          orderItems.push({
            menuItemId: m.id,
            name: m.name,
            price: c.unitPrice,
            quantity: c.quantity,
            veg: m.veg,
            customization: c.customization,
            note: c.note,
            addedBy: c.addedBy,
          });
        }
      }
      if (orderItems.length === 0) return null;

      const orderId = `ORD-${Math.floor(300 + Math.random() * 699)}-${Date.now().toString().slice(-3)}`;
      const newOrder: Order = {
        id: orderId,
        tableNumber,
        items: orderItems,
        status: 'received',
        createdAt: Date.now(),
        note: note?.trim() || undefined,
        source,
      };

      setOrders((prev) => [newOrder, ...prev]);
      setCarts((prev) => ({ ...prev, [tableNumber]: [] }));
      setTables((prev) =>
        prev.map((t) =>
          t.number === tableNumber ? { ...t, occupied: true, billStatus: 'open' } : t
        )
      );

      if (user?.emailVerified) {
        const summaryJson = JSON.stringify(orderItems).slice(0, 990);
        const payload: Record<string, unknown> = {
          tableNumber,
          status: 'received',
          totalAmount: orderTotal(orderItems),
          itemSummary: summaryJson,
          source,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (note?.trim()) payload.note = note.trim().slice(0, 300);
        setDoc(doc(db, 'orders', orderId), payload).catch((err) =>
          handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`)
        );
      }

      return newOrder;
    },
    [carts, menu, user]
  );

  const setOrderStatus = useCallback(
    (orderId: string, status: OrderStatus) => {
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status } : o)));
      if (user?.emailVerified && user.email === ADMIN_EMAIL) {
        updateDoc(doc(db, 'orders', orderId), {
          status,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    },
    [user]
  );

  const setPlatformOrderStatus = useCallback((orderId: string, status: OrderStatus) => {
    setPlatformOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status } : o)));
  }, []);

  const toggleSoldOut = useCallback(
    (menuItemId: string) => {
      const target = menu.find((m) => m.id === menuItemId);
      const nextSoldOut = !target?.soldOut;
      setMenu((prev) =>
        prev.map((m) => (m.id === menuItemId ? { ...m, soldOut: !m.soldOut } : m))
      );
      if (user?.emailVerified && user.email === ADMIN_EMAIL) {
        updateDoc(doc(db, 'menuItems', menuItemId), {
          soldOut: nextSoldOut,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    },
    [menu, user]
  );

  const addMenuItem = useCallback(
    (item: Omit<MenuItem, 'id'>) => {
      const id =
        item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) +
        '-' +
        Date.now().toString().slice(-4);
      setMenu((prev) => [...prev, { ...item, id }]);
      if (user?.emailVerified && user.email === ADMIN_EMAIL) {
        setDoc(doc(db, 'menuItems', id), {
          name: item.name.slice(0, 100),
          category: item.category,
          price: item.price,
          description: item.description.slice(0, 240),
          veg: item.veg,
          soldOut: Boolean(item.soldOut),
          bestseller: Boolean(item.bestseller),
          prepMinutes: item.prepMinutes,
          image: item.image ?? '',
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `menuItems/${id}`));
      }
    },
    [user]
  );

  const addRequest = useCallback(
    (tableNumber: number, label: string) => {
      const reqId = `REQ-${Date.now().toString().slice(-6)}`;
      const req: GuestRequest = {
        id: reqId,
        tableNumber,
        label,
        status: 'open',
        createdAt: Date.now(),
      };
      setRequests((prev) => [req, ...prev]);

      if (user?.emailVerified) {
        setDoc(doc(db, 'requests', reqId), {
          tableNumber,
          label: label.slice(0, 80),
          status: 'open',
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `requests/${reqId}`));
      }
    },
    [user]
  );

  const resolveRequest = useCallback(
    (requestId: string, nextStatus: 'assigned' | 'resolved') => {
      setRequests((prev) =>
        prev.map((r) => (r.id === requestId ? { ...r, status: nextStatus } : r))
      );
      if (user?.emailVerified && user.email === ADMIN_EMAIL) {
        updateDoc(doc(db, 'requests', requestId), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    },
    [user]
  );

  const sendMessage = useCallback(
    (tableNumber: number, sender: 'guest' | 'staff', text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const msgId = `MSG-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const senderName = sender === 'guest' ? `Table ${tableNumber}` : 'Table Host';
      const msg: ChatMessage = {
        id: msgId,
        tableNumber,
        sender,
        senderName,
        text: trimmed,
        createdAt: Date.now(),
      };
      setMessages((prev) => [...prev, msg]);

      if (user?.emailVerified) {
        setDoc(doc(db, 'messages', msgId), {
          tableNumber,
          sender,
          senderName,
          text: trimmed.slice(0, 400),
          ownerId: user.uid,
          createdAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `messages/${msgId}`));
      }
    },
    [user]
  );

  const requestBill = useCallback((tableNumber: number) => {
    setTables((prev) =>
      prev.map((t) =>
        t.number === tableNumber && t.billStatus === 'open'
          ? { ...t, billStatus: 'bill_requested' }
          : t
      )
    );
  }, []);

  const approveBill = useCallback((tableNumber: number) => {
    setTables((prev) =>
      prev.map((t) =>
        t.number === tableNumber ? { ...t, billStatus: 'bill_approved' } : t
      )
    );
  }, []);

  const setSplitCount = useCallback((tableNumber: number, count: number) => {
    const clamped = Math.max(1, Math.min(6, count));
    setTables((prev) =>
      prev.map((t) =>
        t.number === tableNumber ? { ...t, splitCount: clamped, paidShares: [] } : t
      )
    );
  }, []);

  const payShare = useCallback((tableNumber: number, shareIndex: number) => {
    setTables((prev) =>
      prev.map((t) => {
        if (t.number !== tableNumber) return t;
        const paidShares = t.paidShares.includes(shareIndex)
          ? t.paidShares
          : [...t.paidShares, shareIndex];
        const allPaid = paidShares.length >= t.splitCount;
        return {
          ...t,
          paidShares,
          billStatus: allPaid ? 'paid' : t.billStatus,
        };
      })
    );
  }, []);

  const markTablePaid = useCallback((tableNumber: number) => {
    setTables((prev) =>
      prev.map((t) =>
        t.number === tableNumber
          ? {
              ...t,
              billStatus: 'paid',
              paidShares: Array.from({ length: t.splitCount }, (_, i) => i),
            }
          : t
      )
    );
  }, []);

  const closeAndResetTable = useCallback((tableNumber: number) => {
    setOrders((prev) => prev.filter((o) => o.tableNumber !== tableNumber));
    setCarts((prev) => ({ ...prev, [tableNumber]: [] }));
    setTables((prev) =>
      prev.map((t) =>
        t.number === tableNumber
          ? {
              ...t,
              occupied: false,
              guestName: undefined,
              partySize: undefined,
              seatedAt: undefined,
              billStatus: 'open',
              splitCount: 1,
              paidShares: [],
              groupMode: false,
              activeDiner: 'Guest',
              diners: ['Guest'],
            }
          : t
      )
    );
    setTableRequests((prev) =>
      prev.map((r) =>
        r.allocatedTable === tableNumber && r.status === 'allocated'
          ? { ...r, status: 'cancelled' }
          : r
      )
    );
  }, []);

  const rotateQrToken = useCallback((tableNumber: number) => {
    const nextToken = `T${tableNumber}-${Math.floor(1000 + Math.random() * 8999)}`;
    setTables((prev) =>
      prev.map((t) => (t.number === tableNumber ? { ...t, qrToken: nextToken } : t))
    );
  }, []);

  const seatTable = useCallback(
    (
      tableNumber: number,
      opts?: { guestName?: string; partySize?: number; enterGuest?: boolean }
    ) => {
      const cleanName = opts?.guestName?.trim() || 'Guest';
      const target = tables.find((t) => t.number === tableNumber);
      const partySize = Math.max(1, opts?.partySize ?? target?.seats ?? 2);
      setTables((prev) =>
        prev.map((t) =>
          t.number === tableNumber
            ? {
                ...t,
                occupied: true,
                guestName: cleanName,
                partySize,
                seatedAt: Date.now(),
                billStatus: 'open',
                splitCount: 1,
                paidShares: [],
                groupMode: false,
                activeDiner: cleanName,
                diners: [cleanName],
              }
            : t
        )
      );
      if (opts?.enterGuest) {
        setActiveTable(tableNumber);
        setGuestTab('menu');
        setRoleView('guest');
        setEntryNotice(`Table ${tableNumber} allocated for ${cleanName} (${partySize} ${partySize === 1 ? 'guest' : 'guests'}).`);
        syncTableUrl(tableNumber, target?.qrToken);
      }
    },
    [tables]
  );

  const allocateBestTable = useCallback(
    (
      partySize: number,
      guestName?: string
    ): { ok: true; table: TableState } | { ok: false; reason: string } => {
      const size = Math.max(1, Math.min(8, partySize));
      const candidates = tables
        .filter((t) => !t.occupied && t.seats >= size)
        .sort((a, b) => a.seats - b.seats || a.number - b.number);

      if (candidates.length === 0) {
        return {
          ok: false,
          reason: `No free table currently fits a party of ${size}. Ask the host to allocate one from the queue.`,
        };
      }

      const best = candidates[0];
      const cleanName = guestName?.trim() || 'Guest';
      seatTable(best.number, { guestName: cleanName, partySize: size, enterGuest: true });
      setActiveAllocationRequestId(null);
      saveRequestIdSession(null);
      return { ok: true, table: best };
    },
    [tables, seatTable]
  );

  const joinSeatedTable = useCallback(
    (tableNumber: number, dinerName: string) => {
      const clean = dinerName.trim() || 'Guest';
      const target = tables.find((t) => t.number === tableNumber);
      setTables((prev) =>
        prev.map((t) => {
          if (t.number !== tableNumber) return t;
          const baseDiners = t.diners.filter((d) => d && d !== 'Guest' && d !== 'You');
          const diners = baseDiners.includes(clean)
            ? baseDiners
            : [...(baseDiners.length ? baseDiners : [t.guestName || 'Host']), clean];
          return {
            ...t,
            occupied: true,
            diners,
            activeDiner: clean,
            groupMode: diners.length > 1,
          };
        })
      );
      setActiveTable(tableNumber);
      setGuestTab('menu');
      setRoleView('guest');
      setEntryNotice(`Joined Table ${tableNumber} as ${clean}.`);
      syncTableUrl(tableNumber, target?.qrToken);
    },
    [tables]
  );

  const requestTableAllocation = useCallback(
    (guestName: string, partySize: number, opts?: { phone?: string; note?: string }): TableAllocationRequest => {
      const id = `TBL-${Date.now().toString().slice(-4)}`;
      const req: TableAllocationRequest = {
        id,
        guestName: guestName.trim() || 'Walk-in Guest',
        partySize: Math.max(1, Math.min(12, partySize)),
        phone: opts?.phone?.trim() || undefined,
        note: opts?.note?.trim() || undefined,
        status: 'waiting',
        createdAt: Date.now(),
      };
      setTableRequests((prev) => [req, ...prev]);
      setActiveAllocationRequestId(id);
      saveRequestIdSession(id);
      setEntryNotice(null);
      return req;
    },
    []
  );

  const allocateRequestToTable = useCallback(
    (requestId: string, tableNumber: number) => {
      const req = tableRequests.find((r) => r.id === requestId);
      if (!req) return;
      setTableRequests((prev) =>
        prev.map((r) =>
          r.id === requestId
            ? { ...r, status: 'allocated', allocatedTable: tableNumber }
            : r
        )
      );
      seatTable(tableNumber, {
        guestName: req.guestName,
        partySize: req.partySize,
        enterGuest: false,
      });
    },
    [tableRequests, seatTable]
  );

  const cancelTableRequest = useCallback((requestId: string) => {
    setTableRequests((prev) =>
      prev.map((r) => (r.id === requestId ? { ...r, status: 'cancelled' } : r))
    );
    setActiveAllocationRequestId((curr) => {
      if (curr === requestId) {
        saveRequestIdSession(null);
        return null;
      }
      return curr;
    });
  }, []);

  const openAllocatedRequest = useCallback(
    (requestId: string) => {
      const req = tableRequests.find((r) => r.id === requestId);
      if (!req || req.status !== 'allocated' || !req.allocatedTable) return;
      const target = tables.find((t) => t.number === req.allocatedTable);
      setActiveTable(req.allocatedTable);
      setGuestTab('menu');
      setRoleView('guest');
      setEntryNotice(
        `Welcome ${req.guestName}! Table ${req.allocatedTable} is ready for your party of ${req.partySize}.`
      );
      setActiveAllocationRequestId(null);
      saveRequestIdSession(null);
      syncTableUrl(req.allocatedTable, target?.qrToken);
    },
    [tableRequests, tables]
  );

  const openTableByQrInput = useCallback(
    (input: string): { ok: boolean; error?: string } => {
      const raw = input.trim();
      if (!raw) return { ok: false, error: 'Enter a table number (1–6) or QR code.' };

      let tableNum: number | null = null;
      let token: string | null = null;

      if (/^https?:\/\//i.test(raw) || raw.includes('table=')) {
        try {
          const parsed = new URL(raw.startsWith('http') ? raw : `https://zaqsa.local/${raw.replace(/^\/+/, '')}`);
          const t = Number(parsed.searchParams.get('table'));
          if (t >= 1 && t <= 6) tableNum = t;
          token = parsed.searchParams.get('token');
        } catch {
          // fall through
        }
      }

      if (tableNum === null) {
        const tokenMatch = raw.toUpperCase().match(/^T(\d+)-(\d+)$/);
        if (tokenMatch) {
          const t = Number(tokenMatch[1]);
          if (t >= 1 && t <= 6) {
            tableNum = t;
            token = raw.toUpperCase();
          }
        } else {
          const numMatch = raw.match(/^(?:T|TABLE\s*)?(\d+)$/i);
          if (numMatch) {
            const t = Number(numMatch[1]);
            if (t >= 1 && t <= 6) tableNum = t;
          }
        }
      }

      if (tableNum === null) {
        return { ok: false, error: 'Could not recognize table. Try 1–6 or a code like T3-5921.' };
      }

      const table = tables.find((t) => t.number === tableNum);
      if (!table) return { ok: false, error: `Table ${tableNum} does not exist.` };

      if (token && table.qrToken !== token) {
        return {
          ok: false,
          error: `Code ${token} does not match the current QR for Table ${tableNum}.`,
        };
      }

      if (!table.occupied) {
        seatTable(tableNum, { guestName: 'QR Guest', partySize: 1, enterGuest: true });
      } else {
        setActiveTable(tableNum);
        setGuestTab('menu');
        setRoleView('guest');
        setEntryNotice(`Opened Table ${tableNum}.`);
        syncTableUrl(tableNum, table.qrToken);
      }
      return { ok: true };
    },
    [tables, seatTable]
  );

  const leaveTable = useCallback(() => {
    setRoleViewRaw('landing');
    setEntryNotice(null);
    syncTableUrl(null, undefined, qrCustomerSession);
  }, [qrCustomerSession]);

  const resetDemoData = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(STORAGE_KEY);
      window.sessionStorage.removeItem(REQUEST_SESSION_KEY);
      devSyncFetch('/api/zaqsa-state', { method: 'DELETE' }).catch(() => {});
    }
    setMenu(INITIAL_MENU);
    setTables(INITIAL_TABLES);
    setCarts({});
    setOrders(INITIAL_ORDERS);
    setPlatformOrders(INITIAL_PLATFORM_ORDERS);
    setRequests(INITIAL_REQUESTS);
    setTableRequests([]);
    setActiveAllocationRequestId(null);
    setMessages(INITIAL_MESSAGES);
    setFeedbacks([]);
    setLoyaltyMembers(INITIAL_LOYALTY);
    setGstRate(5);
    setStaffPins(DEFAULT_STAFF_PINS);
    setEntryNotice(null);
    setRoleViewRaw(qrCustomerSession ? 'landing' : 'manager');
    syncTableUrl(null, undefined, qrCustomerSession);
  }, [qrCustomerSession]);

  const updateStaffPin = useCallback((role: StaffRole, pin: string) => {
    const clean = pin.replace(/[^0-9]/g, '').slice(0, 8);
    if (clean.length < 4) return;
    setStaffPins((prev) => ({ ...prev, [role]: clean }));
  }, []);

  const toggleGroupMode = useCallback((tableNumber: number, enabled: boolean) => {
    setTables((prev) =>
      prev.map((t) => (t.number === tableNumber ? { ...t, groupMode: enabled } : t))
    );
  }, []);

  const addDinerToTable = useCallback((tableNumber: number, name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setTables((prev) =>
      prev.map((t) => {
        if (t.number !== tableNumber) return t;
        const diners = t.diners.includes(clean) ? t.diners : [...t.diners, clean];
        return { ...t, diners, activeDiner: clean, groupMode: true };
      })
    );
  }, []);

  const setActiveDiner = useCallback((tableNumber: number, name: string) => {
    setTables((prev) =>
      prev.map((t) => (t.number === tableNumber ? { ...t, activeDiner: name } : t))
    );
  }, []);

  const saveFeedback = useCallback(
    (tableNumber: number, rating: number, comment: string, guestName: string) => {
      const fbId = `FB-${Date.now()}`;
      const cleanName = guestName.trim() || `Table ${tableNumber} Guest`;
      const cleanComment = comment.trim();
      setFeedbacks((prev) => [
        {
          id: fbId,
          tableNumber,
          rating,
          comment: cleanComment,
          guestName: cleanName,
          createdAt: Date.now(),
        },
        ...prev,
      ]);

      if (user?.emailVerified) {
        setDoc(doc(db, 'feedback', fbId), {
          tableNumber,
          rating,
          comment: cleanComment.slice(0, 400),
          guestName: cleanName.slice(0, 80),
          ownerId: user.uid,
          createdAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `feedback/${fbId}`));
      }
    },
    [user]
  );

  const joinLoyalty = useCallback(
    (phone: string, name: string, pointsEarned: number, favorites: string[]): LoyaltyMember => {
      const digits = phone.replace(/[^0-9]/g, '');
      const cleanPhone = phone.trim().slice(0, 20);
      const cleanName = (name.trim() || 'Guest').slice(0, 80);
      const existing = loyaltyMembers.find(
        (m) => m.phone.replace(/[^0-9]/g, '') === digits && digits.length >= 7
      );

      if (existing) {
        const updated: LoyaltyMember = {
          ...existing,
          name: cleanName || existing.name,
          points: existing.points + pointsEarned,
          visits: existing.visits + 1,
          favorites: Array.from(new Set([...favorites, ...existing.favorites])).slice(0, 4),
          updatedAt: Date.now(),
        };
        setLoyaltyMembers((prev) => prev.map((m) => (m.id === existing.id ? updated : m)));
        if (user?.emailVerified) {
          updateDoc(doc(db, 'loyalty', existing.id), {
            name: updated.name,
            points: updated.points,
            visits: updated.visits,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        return updated;
      }

      const id = `LOY-${digits || Date.now()}`;
      const member: LoyaltyMember = {
        id,
        phone: cleanPhone,
        name: cleanName,
        points: Math.max(50, pointsEarned),
        visits: 1,
        favorites: favorites.slice(0, 4),
        updatedAt: Date.now(),
      };
      setLoyaltyMembers((prev) => [member, ...prev]);

      if (user?.emailVerified) {
        setDoc(doc(db, 'loyalty', id), {
          phone: cleanPhone,
          name: cleanName,
          points: member.points,
          visits: 1,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) => handleFirestoreError(err, OperationType.CREATE, `loyalty/${id}`));
      }

      return member;
    },
    [loyaltyMembers, user]
  );

  const tableBill = useCallback(
    (tableNumber: number) => {
      const tableOrders = orders.filter(
        (o) => o.tableNumber === tableNumber && o.status !== 'declined'
      );
      const mergedMap = new Map<string, OrderItem>();
      for (const order of tableOrders) {
        for (const item of order.items) {
          const key = `${item.menuItemId}::${item.customization ?? ''}::${item.price}`;
          const existing = mergedMap.get(key);
          if (existing) {
            existing.quantity += item.quantity;
          } else {
            mergedMap.set(key, { ...item });
          }
        }
      }
      const items = Array.from(mergedMap.values());
      const subtotal = orderTotal(items);
      const gst = Math.round((subtotal * gstRate) / 100);
      const total = subtotal + gst;
      return { subtotal, gst, total, items };
    },
    [orders, gstRate]
  );

  const value = useMemo<RestaurantContextValue>(
    () => ({
      restaurantName: 'The Grand Hotel',
      activeTable,
      setActiveTable,
      roleView,
      setRoleView,
      guestTab,
      setGuestTab,
      menu,
      tables,
      carts,
      orders,
      platformOrders,
      requests,
      tableRequests,
      activeAllocationRequestId,
      entryNotice,
      setEntryNotice,
      messages,
      feedbacks,
      loyaltyMembers,
      gstRate,
      setGstRate,
      soundEnabled,
      setSoundEnabled,
      user,
      authReady,
      cloudConnected,
      signInCloud,
      signOutCloud,
      addToCart,
      updateCartQty,
      updateCartItemNote,
      clearCart,
      placeOrder,
      setOrderStatus,
      setPlatformOrderStatus,
      toggleSoldOut,
      addMenuItem,
      addRequest,
      resolveRequest,
      sendMessage,
      requestBill,
      approveBill,
      setSplitCount,
      payShare,
      markTablePaid,
      closeAndResetTable,
      rotateQrToken,
      allocateBestTable,
      seatTable,
      joinSeatedTable,
      requestTableAllocation,
      allocateRequestToTable,
      cancelTableRequest,
      openAllocatedRequest,
      openTableByQrInput,
      leaveTable,
      resetDemoData,
      qrCustomerSession,
      lanOrigin,
      staffPins,
      updateStaffPin,
      toggleGroupMode,
      addDinerToTable,
      setActiveDiner,
      saveFeedback,
      joinLoyalty,
      tableBill,
    }),
    [
      activeTable,
      roleView,
      setRoleView,
      guestTab,
      menu,
      tables,
      carts,
      orders,
      platformOrders,
      requests,
      tableRequests,
      activeAllocationRequestId,
      entryNotice,
      messages,
      feedbacks,
      loyaltyMembers,
      gstRate,
      soundEnabled,
      user,
      authReady,
      cloudConnected,
      signInCloud,
      signOutCloud,
      addToCart,
      updateCartQty,
      updateCartItemNote,
      clearCart,
      placeOrder,
      setOrderStatus,
      setPlatformOrderStatus,
      toggleSoldOut,
      addMenuItem,
      addRequest,
      resolveRequest,
      sendMessage,
      requestBill,
      approveBill,
      setSplitCount,
      payShare,
      markTablePaid,
      closeAndResetTable,
      rotateQrToken,
      allocateBestTable,
      seatTable,
      joinSeatedTable,
      requestTableAllocation,
      allocateRequestToTable,
      cancelTableRequest,
      openAllocatedRequest,
      openTableByQrInput,
      leaveTable,
      resetDemoData,
      qrCustomerSession,
      lanOrigin,
      staffPins,
      updateStaffPin,
      toggleGroupMode,
      addDinerToTable,
      setActiveDiner,
      saveFeedback,
      joinLoyalty,
      tableBill,
    ]
  );

  return <RestaurantContext.Provider value={value}>{children}</RestaurantContext.Provider>;
};

export function useRestaurant(): RestaurantContextValue {
  const ctx = useContext(RestaurantContext);
  if (!ctx) throw new Error('useRestaurant must be used inside RestaurantProvider');
  return ctx;
}
