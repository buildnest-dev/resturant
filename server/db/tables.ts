/**
 * Every table and index of the Postgres database. Each table is (id, created_at, doc jsonb).
 * The schema SQL is generated from this file, so an index is declared in one place only.
 * No imports: the migration script loads this file with plain Node.
 */

interface TableDef {
  indexes: Record<string, readonly string[]>;
  unique?: readonly (readonly string[])[];
}

export const TABLES = {
  // Sign-in (replaces the hosted auth of the old backend)
  users: { indexes: { by_email: ['email'] } },
  authAccounts: { indexes: { by_provider_account: ['provider', 'accountId'], by_user: ['userId'] }, unique: [['provider', 'accountId']] },
  authSessions: { indexes: { by_tokenHash: ['tokenHash'], userId: ['userId'] }, unique: [['tokenHash']] },
  authResetCodes: { indexes: { by_email: ['email'] } },
  files: { indexes: { by_key: ['key'] }, unique: [['key']] },
  jobs: { indexes: { by_runAt: ['runAt'] } },
  uploadTickets: { indexes: { by_tokenHash: ['tokenHash'] }, unique: [['tokenHash']] },

  // Platform
  restaurants: { indexes: { by_slug: ['slug'] }, unique: [['slug']] },
  platformUsers: { indexes: { by_email: ['email'] }, unique: [['email']] },
  teamInvites: { indexes: { by_email: ['email'] } },
  teamApprovals: { indexes: { by_session: ['sessionId'] } },
  leads: { indexes: { by_stage: ['stage'] } },
  outbox: { indexes: { by_createdAt: ['createdAt'] } },

  // People
  staff: {
    indexes: {
      by_restaurant_staffId: ['restaurantId', 'staffId'],
      by_restaurant_role: ['restaurantId', 'role'],
      by_userId: ['userId'],
      by_email: ['email'],
    },
    unique: [['restaurantId', 'staffId']],
  },
  staffCredentials: { indexes: { by_staff: ['staffDocId'] }, unique: [['staffDocId']] },
  devices: { indexes: { by_restaurant: ['restaurantId'], by_userId: ['userId'] } },

  // Floor
  tables: { indexes: { by_restaurant_number: ['restaurantId', 'number'], by_qrToken: ['qrToken'] }, unique: [['qrToken']] },
  visits: { indexes: { by_restaurant_table_open: ['restaurantId', 'tableId', 'closedAt'], by_restaurant_closed: ['restaurantId', 'closedAt'] } },
  guestTokens: { indexes: { by_tokenHash: ['tokenHash'], by_visit: ['visitId'] }, unique: [['tokenHash']] },

  // Menu
  menuCategories: { indexes: { by_restaurant: ['restaurantId', 'sort'] } },
  menuItems: { indexes: { by_restaurant: ['restaurantId', 'sort'], by_restaurant_category: ['restaurantId', 'categoryId'] } },
  menuOptions: { indexes: { by_restaurant_item: ['restaurantId', 'itemId'] } },

  // Kitchen stock
  stock: { indexes: { by_restaurant: ['restaurantId'] } },

  // Orders and service
  orders: {
    indexes: {
      by_restaurant_status: ['restaurantId', 'status'],
      by_restaurant_visit: ['restaurantId', 'visitId'],
      by_restaurant_created: ['restaurantId', 'createdAt'],
    },
  },
  orderItems: { indexes: { by_restaurant_order: ['restaurantId', 'orderId'] } },
  requests: { indexes: { by_restaurant_status: ['restaurantId', 'status'], by_restaurant_visit: ['restaurantId', 'visitId'] } },
  messages: { indexes: { by_restaurant_visit: ['restaurantId', 'visitId', 'createdAt'] } },

  // Money
  bills: {
    indexes: {
      by_restaurant_visit: ['restaurantId', 'visitId'],
      by_restaurant_status: ['restaurantId', 'status'],
      by_restaurant_invoice: ['restaurantId', 'fy', 'invoiceNo'],
      by_restaurant_paid: ['restaurantId', 'paidAt'],
    },
    // Bills without an invoice number have no value here; Postgres lets those repeat.
    unique: [['restaurantId', 'fy', 'invoiceNo']],
  },
  payments: { indexes: { by_restaurant_bill: ['restaurantId', 'billId'] } },
  invoiceCounters: { indexes: { by_restaurant_fy: ['restaurantId', 'fy'] }, unique: [['restaurantId', 'fy']] },
  kotCounters: { indexes: { by_restaurant_date: ['restaurantId', 'date'] }, unique: [['restaurantId', 'date']] },

  // Records
  feedback: { indexes: { by_restaurant_created: ['restaurantId', 'createdAt'], by_visit: ['visitId'] } },
  auditLog: { indexes: { by_restaurant_created: ['restaurantId', 'createdAt'] } },
  dailyReports: { indexes: { by_restaurant_date: ['restaurantId', 'date'] }, unique: [['restaurantId', 'date']] },
  alerts: { indexes: { by_restaurant_created: ['restaurantId', 'createdAt'] } },
} satisfies Record<string, TableDef>;

export type TableName = keyof typeof TABLES;

export const isTable = (name: string): name is TableName => Object.prototype.hasOwnProperty.call(TABLES, name);

/** SQL expression for one document field. Field names come from code, and are still checked. */
export function fieldSql(field: string): string {
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(field)) throw new Error(`Bad field name: ${field}`);
  return `(doc->'${field}')`;
}

/** Fixed-window rate limit counters. Not a document table. */
const RATE_LIMITS = `create table if not exists "rateLimits" (
  name text not null,
  key text not null,
  window_start bigint not null,
  count integer not null,
  primary key (name, key)
)`;

/** Safe to run again: every statement is "if not exists". */
export function schemaSql(): string[] {
  const out: string[] = [];
  for (const [table, def] of Object.entries(TABLES) as [string, TableDef][]) {
    out.push(`create table if not exists "${table}" (id text primary key, created_at double precision not null, doc jsonb not null)`);
    for (const [name, fields] of Object.entries(def.indexes)) {
      out.push(`create index if not exists "${table}_${name}" on "${table}" (${fields.map(fieldSql).join(', ')}, created_at)`);
    }
    (def.unique ?? []).forEach((fields, i) => {
      out.push(`create unique index if not exists "${table}_uq${i}" on "${table}" (${fields.map(fieldSql).join(', ')})`);
    });
  }
  out.push(RATE_LIMITS);
  return out;
}
