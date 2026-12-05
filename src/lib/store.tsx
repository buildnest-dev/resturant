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
export type GuestTab = 'menu' | 'cart' | 'track' | 'chat' | 'bill' | 'thanks';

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
  id: string;
  tableNumber: number;
  items: OrderItem[];
  status: OrderStatus;
  createdAt: number;
  note?: string;
  source: 'guest' | 'staff';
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
  billStatus: BillStatus;
  splitCount: number;
  paidShares: number[];
  qrToken: string;
  groupMode: boolean;
  activeDiner: string;
  diners: string[];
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
  { number: 1, seats: 4, occupied: true, billStatus: 'open', splitCount: 1, paidShares: [], qrToken: 'T1-8492', groupMode: false, activeDiner: 'You', diners: ['You'] },
  { number: 2, seats: 2, occupied: true, billStatus: 'open', splitCount: 1, paidShares: [], qrToken: 'T2-3104', groupMode: false, activeDiner: 'Guest', diners: ['Guest'] },
  { number: 3, seats: 6, occupied: false, billStatus: 'open', splitCount: 1, paidShares: [], qrToken: 'T3-5921', groupMode: false, activeDiner: 'Guest', diners: ['Guest'] },
  { number: 4, seats: 4, occupied: true, billStatus: 'bill_requested', splitCount: 2, paidShares: [], qrToken: 'T4-1187', groupMode: false, activeDiner: 'Guest', diners: ['Guest'] },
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
  return `₹${Math.round(rupees).toLocaleString('en-IN')}`;
}

export function orderTotal(items: { price: number; quantity: number }[]): number {
  return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

function getInitialTableFromUrl(): number {
  if (typeof window === 'undefined') return 1;
  const params = new URLSearchParams(window.location.search);
  const tParam = Number(params.get('table'));
  if (tParam >= 1 && tParam <= 6) return tParam;
  const match = window.location.pathname.match(/\/t\/(\d+)/);
  if (match) {
    const n = Number(match[1]);
    if (n >= 1 && n <= 6) return n;
  }
  return 1;
}

interface AddToCartOptions {
  unitPrice?: number;
  customization?: string;
  note?: string;
}

interface RestaurantContextValue {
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
  addRequest: (tableNumber: number, label: string) => void;
  resolveRequest: (requestId: string, nextStatus: 'assigned' | 'resolved') => void;
  sendMessage: (tableNumber: number, sender: 'guest' | 'staff', text: string) => void;
  requestBill: (tableNumber: number) => void;
  approveBill: (tableNumber: number) => void;
  setSplitCount: (tableNumber: number, count: number) => void;
  payShare: (tableNumber: number, shareIndex: number) => void;
  markTablePaid: (tableNumber: number) => void;
  closeAndResetTable: (tableNumber: number) => void;
  rotateQrToken: (tableNumber: number) => void;
  toggleGroupMode: (tableNumber: number, enabled: boolean) => void;
  addDinerToTable: (tableNumber: number, name: string) => void;
  setActiveDiner: (tableNumber: number, name: string) => void;
  saveFeedback: (tableNumber: number, rating: number, comment: string, guestName: string) => void;
  joinLoyalty: (phone: string, name: string, pointsEarned: number, favorites: string[]) => LoyaltyMember;
  tableBill: (tableNumber: number) => { subtotal: number; gst: number; total: number; items: OrderItem[] };
}

const RestaurantContext = createContext<RestaurantContextValue | null>(null);

export const RestaurantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTable, setActiveTable] = useState<number>(getInitialTableFromUrl);
  const [roleView, setRoleView] = useState<RoleView>('guest');
  const [guestTab, setGuestTab] = useState<GuestTab>('menu');
  const [menu, setMenu] = useState<MenuItem[]>(INITIAL_MENU);
  const [tables, setTables] = useState<TableState[]>(INITIAL_TABLES);
  const [carts, setCarts] = useState<Record<number, CartItem[]>>({});
  const [orders, setOrders] = useState<Order[]>(INITIAL_ORDERS);
  const [platformOrders, setPlatformOrders] = useState<PlatformOrder[]>(INITIAL_PLATFORM_ORDERS);
  const [requests, setRequests] = useState<GuestRequest[]>(INITIAL_REQUESTS);
  const [messages, setMessages] = useState<ChatMessage[]>(INITIAL_MESSAGES);
  const [feedbacks, setFeedbacks] = useState<FeedbackEntry[]>([]);
  const [loyaltyMembers, setLoyaltyMembers] = useState<LoyaltyMember[]>(INITIAL_LOYALTY);
  const [gstRate, setGstRate] = useState<number>(5);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [cloudConnected, setCloudConnected] = useState<boolean>(false);
  const seededMenuRef = useRef<boolean>(false);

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
              billStatus: 'open',
              splitCount: 1,
              paidShares: [],
              groupMode: false,
              activeDiner: 'You',
              diners: ['You'],
            }
          : t
      )
    );
  }, []);

  const rotateQrToken = useCallback((tableNumber: number) => {
    const nextToken = `T${tableNumber}-${Math.floor(1000 + Math.random() * 8999)}`;
    setTables((prev) =>
      prev.map((t) => (t.number === tableNumber ? { ...t, qrToken: nextToken } : t))
    );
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
      guestTab,
      menu,
      tables,
      carts,
      orders,
      platformOrders,
      requests,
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
