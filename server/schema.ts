import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';


/**
 * ZAQSA restaurant schema (plan section 6), used for TypeScript types.
 * The Postgres tables and indexes come from db/tables.ts; keep the two in step.
 *
 * Money is whole paise stored as integer `v.number()`. Never store rupee decimals.
 * Times are Unix ms. Every tenant table carries `restaurantId` and its indexes start with it.
 * Guest tables hold no phone, e-mail or name (plan rule 3).
 */

const restaurantStatus = v.union(v.literal('provisioned'), v.literal('live'), v.literal('suspended'));
const staffRole = v.union(v.literal('owner'), v.literal('manager'), v.literal('cashier'), v.literal('kitchen'), v.literal('waiter'));
const tableStatus = v.union(
  v.literal('free'),
  v.literal('seated'),
  v.literal('ordering'),
  v.literal('bill_requested'),
  v.literal('paying')
);
const orderChannel = v.union(v.literal('dine_in'), v.literal('zomato'), v.literal('swiggy'), v.literal('direct'));
const orderStatus = v.union(
  v.literal('received'),
  v.literal('accepted'),
  v.literal('preparing'),
  v.literal('ready'),
  v.literal('served'),
  v.literal('declined')
);
const billStatus = v.union(v.literal('open'), v.literal('requested'), v.literal('approved'), v.literal('paid'), v.literal('void'));

export default defineSchema({
  // Sign-in
  users: defineTable({ email: v.optional(v.string()), name: v.optional(v.string()) }),
  authSessions: defineTable({
    userId: v.id('users'),
    tokenHash: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    expirationTime: v.optional(v.number()),
  }).index('userId', ['userId']),

  // ---------- Platform ----------
  restaurants: defineTable({
    slug: v.string(),
    name: v.string(),
    status: restaurantStatus,
    plan: v.string(),
    periodEnd: v.optional(v.number()),
    graceDays: v.number(),
    goLiveAt: v.optional(v.number()),
    gstin: v.optional(v.string()),
    legalName: v.optional(v.string()),
    address: v.string(),
    phone: v.optional(v.string()),
    timezone: v.string(),
    upiId: v.optional(v.string()),
    upiPayeeName: v.optional(v.string()),
    settings: v.object({
      gstPercent: v.number(),
      gstConfirmed: v.optional(v.boolean()), // set once someone saves the tax settings
      pricesIncludeGst: v.boolean(),
      serviceChargePercent: v.number(),
      roundOff: v.boolean(),
      waiterPinDigits: v.number(),
      discountLimitPercent: v.number(),
      requireSeatedBeforeGuestOrder: v.boolean(),
      automations: v.object({
        autoAcceptSec: v.union(v.number(), v.null()),
        autoStartSec: v.union(v.number(), v.null()),
        autoApproveBillSec: v.union(v.number(), v.null()),
        autoCloseTableSec: v.union(v.number(), v.null()),
        lateAfterPrepFactor: v.number(),
        alerts: v.boolean(),
      }),
    }),
    createdAt: v.number(),
  }).index('by_slug', ['slug']),

  platformUsers: defineTable({
    userId: v.optional(v.id('users')),
    email: v.string(),
    name: v.string(),
    platformRole: v.string(),
    active: v.boolean(),
  }).index('by_email', ['email']),

  // Team sign-in: invite (code by e-mail), then an approval per session (plan 7.7).
  teamInvites: defineTable({
    email: v.string(),
    codeHash: v.string(),
    expiresAt: v.number(),
  }).index('by_email', ['email']),
  teamApprovals: defineTable({
    userId: v.id('users'),
    sessionId: v.id('authSessions'),
    approvedAt: v.number(),
  }).index('by_session', ['sessionId']),

  // Demo-request form: business contact only, never a restaurant guest.
  leads: defineTable({
    name: v.string(),
    restaurantName: v.string(),
    city: v.string(),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    stage: v.string(),
    notes: v.string(),
    createdAt: v.number(),
  }).index('by_stage', ['stage']),

  // Every e-mail is logged here before it is sent. No body: bodies carry one-time links.
  outbox: defineTable({
    to: v.string(),
    subject: v.string(),
    status: v.string(), // queued | sent | skipped | failed
    error: v.optional(v.string()),
    createdAt: v.number(),
  }).index('by_createdAt', ['createdAt']),

  // ---------- People ----------
  staff: defineTable({
    restaurantId: v.id('restaurants'),
    userId: v.optional(v.id('users')),
    staffId: v.string(), // "W01"; unique within one restaurant
    name: v.string(),
    role: staffRole,
    active: v.boolean(),
    email: v.optional(v.string()), // owner only
    createdBy: v.optional(v.id('staff')),
    createdAt: v.number(),
  })
    .index('by_restaurant_staffId', ['restaurantId', 'staffId'])
    .index('by_restaurant_role', ['restaurantId', 'role'])
    .index('by_userId', ['userId'])
    .index('by_email', ['email']),

  staffCredentials: defineTable({
    staffDocId: v.id('staff'),
    pinHash: v.optional(v.string()),
    failedTries: v.number(),
    lockedUntil: v.optional(v.number()),
    setupCodeHash: v.optional(v.string()),
    setupCodeExpires: v.optional(v.number()),
  }).index('by_staff', ['staffDocId']),

  devices: defineTable({
    restaurantId: v.id('restaurants'),
    kind: v.literal('kitchen_display'),
    label: v.string(),
    pairedBy: v.id('staff'),
    userId: v.optional(v.id('users')), // set when the screen is paired
    pairingCodeHash: v.optional(v.string()),
    pairingExpires: v.optional(v.number()),
    lastSeen: v.optional(v.number()),
    active: v.boolean(),
  })
    .index('by_restaurant', ['restaurantId'])
    .index('by_userId', ['userId']),

  // ---------- Floor ----------
  tables: defineTable({
    restaurantId: v.id('restaurants'),
    number: v.number(),
    label: v.optional(v.string()),
    seats: v.number(),
    area: v.optional(v.string()),
    qrToken: v.string(), // 24+ random url-safe characters
    status: tableStatus,
    currentVisitId: v.optional(v.id('visits')),
    active: v.boolean(),
  })
    .index('by_restaurant_number', ['restaurantId', 'number'])
    .index('by_qrToken', ['qrToken']),

  visits: defineTable({
    restaurantId: v.id('restaurants'),
    tableId: v.id('tables'),
    openedAt: v.number(),
    closedAt: v.optional(v.number()),
    openedBy: v.union(v.literal('guest'), v.literal('staff')),
    groupMode: v.boolean(),
    diners: v.array(v.string()), // nicknames only, wiped on close
    splitCount: v.number(),
  })
    .index('by_restaurant_table_open', ['restaurantId', 'tableId', 'closedAt'])
    .index('by_restaurant_closed', ['restaurantId', 'closedAt']),

  // A visit can have several phones (a group at one table). Only hashes of their tokens are stored.
  guestTokens: defineTable({
    restaurantId: v.id('restaurants'),
    visitId: v.id('visits'),
    tokenHash: v.string(),
    createdAt: v.number(),
  })
    .index('by_tokenHash', ['tokenHash'])
    .index('by_visit', ['visitId']),

  // ---------- Menu ----------
  menuCategories: defineTable({
    restaurantId: v.id('restaurants'),
    name: v.string(),
    sort: v.number(),
    active: v.boolean(),
  }).index('by_restaurant', ['restaurantId', 'sort']),

  menuItems: defineTable({
    restaurantId: v.id('restaurants'),
    categoryId: v.id('menuCategories'),
    name: v.string(),
    description: v.string(),
    pricePaise: v.number(),
    veg: v.boolean(),
    allergens: v.array(v.string()),
    imageId: v.optional(v.id('_storage')),
    imageUrl: v.optional(v.string()), // seed photos shipped with the app, until uploads exist
    soldOut: v.boolean(),
    bestseller: v.boolean(),
    prepMinutes: v.number(),
    active: v.boolean(),
    sort: v.number(),
    updatedAt: v.number(),
    uses: v.optional(v.array(v.object({ stockId: v.id('stock'), qty: v.number() }))), // per plate
  })
    .index('by_restaurant', ['restaurantId', 'sort'])
    .index('by_restaurant_category', ['restaurantId', 'categoryId']),

  stock: defineTable({
    restaurantId: v.id('restaurants'),
    name: v.string(),
    unit: v.string(),
    qty: v.optional(v.number()),
    lowAt: v.optional(v.number()),
    fullAt: v.optional(v.number()),
    mark: v.optional(v.union(v.literal('low'), v.literal('finished'))),
    updatedAt: v.number(),
  }).index('by_restaurant', ['restaurantId']),

  menuOptions: defineTable({
    restaurantId: v.id('restaurants'),
    itemId: v.id('menuItems'),
    name: v.string(),
    choices: v.array(v.object({ label: v.string(), extraPaise: v.number() })),
    required: v.boolean(),
  }).index('by_restaurant_item', ['restaurantId', 'itemId']),

  // ---------- Orders ----------
  orders: defineTable({
    restaurantId: v.id('restaurants'),
    tableId: v.optional(v.id('tables')),
    visitId: v.optional(v.id('visits')),
    channel: orderChannel,
    customerLabel: v.optional(v.string()), // delivery: "Zomato #881", never a phone number
    source: v.union(v.literal('guest'), v.literal('waiter'), v.literal('cashier')),
    placedBy: v.optional(v.id('staff')),
    status: orderStatus,
    statusTimes: v.object({
      received: v.number(),
      accepted: v.optional(v.number()),
      preparing: v.optional(v.number()),
      ready: v.optional(v.number()),
      served: v.optional(v.number()),
      declined: v.optional(v.number()),
    }),
    note: v.optional(v.string()),
    kotNumber: v.number(), // per restaurant per day
    subtotalPaise: v.number(),
    declineReason: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('by_restaurant_status', ['restaurantId', 'status'])
    .index('by_restaurant_visit', ['restaurantId', 'visitId'])
    .index('by_restaurant_created', ['restaurantId', 'createdAt']),

  orderItems: defineTable({
    restaurantId: v.id('restaurants'),
    orderId: v.id('orders'),
    menuItemId: v.id('menuItems'),
    nameSnapshot: v.string(),
    unitPaise: v.number(),
    qty: v.number(),
    veg: v.boolean(),
    options: v.array(v.string()),
    note: v.optional(v.string()),
    diner: v.optional(v.string()),
    voided: v.optional(v.boolean()),
    voidedBy: v.optional(v.id('staff')),
  }).index('by_restaurant_order', ['restaurantId', 'orderId']),

  // ---------- Service ----------
  requests: defineTable({
    restaurantId: v.id('restaurants'),
    tableId: v.id('tables'),
    visitId: v.id('visits'),
    label: v.string(),
    status: v.union(v.literal('open'), v.literal('assigned'), v.literal('resolved')),
    assignedTo: v.optional(v.id('staff')),
    createdAt: v.number(),
  })
    .index('by_restaurant_status', ['restaurantId', 'status'])
    .index('by_restaurant_visit', ['restaurantId', 'visitId']),

  messages: defineTable({
    restaurantId: v.id('restaurants'),
    tableId: v.id('tables'),
    visitId: v.id('visits'),
    sender: v.union(v.literal('guest'), v.literal('staff')),
    staffDocId: v.optional(v.id('staff')),
    text: v.string(), // 400 chars max, enforced in the function
    createdAt: v.number(),
  }).index('by_restaurant_visit', ['restaurantId', 'visitId', 'createdAt']),

  // ---------- Money ----------
  bills: defineTable({
    restaurantId: v.id('restaurants'),
    visitId: v.optional(v.id('visits')),
    orderIds: v.array(v.id('orders')),
    invoiceNo: v.optional(v.string()), // assigned at payment
    fy: v.string(), // "2026-27"
    lines: v.array(v.object({ name: v.string(), qty: v.number(), unitPaise: v.number() })),
    subtotalPaise: v.number(),
    discountPaise: v.number(),
    discountBy: v.optional(v.id('staff')),
    serviceChargePaise: v.number(),
    cgstPaise: v.number(),
    sgstPaise: v.number(),
    roundOffPaise: v.number(),
    totalPaise: v.number(),
    status: billStatus,
    splitCount: v.number(),
    approvedBy: v.optional(v.id('staff')),
    paidAt: v.optional(v.number()),
  })
    .index('by_restaurant_visit', ['restaurantId', 'visitId'])
    .index('by_restaurant_status', ['restaurantId', 'status'])
    .index('by_restaurant_invoice', ['restaurantId', 'fy', 'invoiceNo'])
    .index('by_restaurant_paid', ['restaurantId', 'paidAt']),

  payments: defineTable({
    restaurantId: v.id('restaurants'),
    billId: v.id('bills'),
    method: v.union(v.literal('cash'), v.literal('upi'), v.literal('card'), v.literal('other')),
    amountPaise: v.number(),
    share: v.optional(v.number()),
    reference: v.optional(v.string()),
    recordedBy: v.id('staff'),
    createdAt: v.number(),
  }).index('by_restaurant_bill', ['restaurantId', 'billId']),

  // Consecutive invoice numbers per financial year; incremented inside the payment mutation.
  invoiceCounters: defineTable({
    restaurantId: v.id('restaurants'),
    fy: v.string(),
    next: v.number(),
  }).index('by_restaurant_fy', ['restaurantId', 'fy']),

  // Per-restaurant, per-day KOT counter.
  kotCounters: defineTable({
    restaurantId: v.id('restaurants'),
    date: v.string(), // "2026-12-18" in the restaurant's timezone
    next: v.number(),
  }).index('by_restaurant_date', ['restaurantId', 'date']),

  // ---------- Records ----------
  feedback: defineTable({
    restaurantId: v.id('restaurants'),
    visitId: v.id('visits'),
    rating: v.number(), // 1-5
    comment: v.optional(v.string()), // 400 chars max; no name, no phone
    createdAt: v.number(),
  })
    .index('by_restaurant_created', ['restaurantId', 'createdAt'])
    .index('by_visit', ['visitId']),

  auditLog: defineTable({
    restaurantId: v.id('restaurants'),
    actorStaffId: v.optional(v.id('staff')),
    action: v.string(),
    target: v.string(),
    detail: v.string(),
    overrideBy: v.optional(v.id('staff')),
    createdAt: v.number(),
  }).index('by_restaurant_created', ['restaurantId', 'createdAt']),

  dailyReports: defineTable({
    restaurantId: v.id('restaurants'),
    date: v.string(),
    ordersCount: v.number(),
    salesPaise: v.number(),
    gstPaise: v.number(),
    byChannel: v.array(v.object({ channel: v.string(), salesPaise: v.number(), orders: v.number() })),
    topItems: v.array(v.object({ name: v.string(), qty: v.number(), salesPaise: v.number() })),
    avgPrepMinutes: v.number(),
    createdAt: v.number(),
  }).index('by_restaurant_date', ['restaurantId', 'date']),

  alerts: defineTable({
    restaurantId: v.id('restaurants'),
    kind: v.string(),
    targetId: v.string(),
    roles: v.array(staffRole),
    createdAt: v.number(),
    dismissedBy: v.optional(v.array(v.id('staff'))),
  }).index('by_restaurant_created', ['restaurantId', 'createdAt']),
});
