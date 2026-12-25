/**
 * `api.orders.live` style references; they resolve to "orders:live" when run.
 * The browser imports this too: everything about the functions here is types only.
 * A new module must be added here and in registry.ts.
 */
import { anyApi, type ApiFromModules, type FilterApi, type FunctionReference } from 'convex/server';
import type * as alerts from '../functions/alerts';
import type * as auth from '../functions/auth';
import type * as automations from '../functions/automations';
import type * as bills from '../functions/bills';
import type * as chat from '../functions/chat';
import type * as devices from '../functions/devices';
import type * as email from '../functions/email';
import type * as feedback from '../functions/feedback';
import type * as leads from '../functions/leads';
import type * as menu from '../functions/menu';
import type * as stock from '../functions/stock';
import type * as orders from '../functions/orders';
import type * as owners from '../functions/owners';
import type * as payments from '../functions/payments';
import type * as platform from '../functions/platform';
import type * as platformAuth from '../functions/platformAuth';
import type * as reports from '../functions/reports';
import type * as requests from '../functions/requests';
import type * as restaurants from '../functions/restaurants';
import type * as seed from '../functions/seed';
import type * as staff from '../functions/staff';
import type * as staffAuth from '../functions/staffAuth';
import type * as tables from '../functions/tables';
import type * as vercel from '../functions/vercel';
import type * as visits from '../functions/visits';

type All = ApiFromModules<{
  alerts: typeof alerts;
  auth: typeof auth;
  automations: typeof automations;
  bills: typeof bills;
  chat: typeof chat;
  devices: typeof devices;
  email: typeof email;
  feedback: typeof feedback;
  leads: typeof leads;
  menu: typeof menu;
  stock: typeof stock;
  orders: typeof orders;
  owners: typeof owners;
  payments: typeof payments;
  platform: typeof platform;
  platformAuth: typeof platformAuth;
  reports: typeof reports;
  requests: typeof requests;
  restaurants: typeof restaurants;
  seed: typeof seed;
  staff: typeof staff;
  staffAuth: typeof staffAuth;
  tables: typeof tables;
  vercel: typeof vercel;
  visits: typeof visits;
}>;

export const api = anyApi as unknown as FilterApi<All, FunctionReference<any, 'public'>>;
export const internal = anyApi as unknown as FilterApi<All, FunctionReference<any, 'internal'>>;
