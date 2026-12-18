/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as alerts from "../alerts.js";
import type * as auth from "../auth.js";
import type * as automations from "../automations.js";
import type * as bills from "../bills.js";
import type * as chat from "../chat.js";
import type * as crons from "../crons.js";
import type * as email from "../email.js";
import type * as feedback from "../feedback.js";
import type * as http from "../http.js";
import type * as leads from "../leads.js";
import type * as lib_approval from "../lib/approval.js";
import type * as lib_audit from "../lib/audit.js";
import type * as lib_billing from "../lib/billing.js";
import type * as lib_bills from "../lib/bills.js";
import type * as lib_brevo from "../lib/brevo.js";
import type * as lib_closeTable from "../lib/closeTable.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_ist from "../lib/ist.js";
import type * as lib_limits from "../lib/limits.js";
import type * as lib_orders from "../lib/orders.js";
import type * as lib_override from "../lib/override.js";
import type * as lib_pins from "../lib/pins.js";
import type * as lib_provision from "../lib/provision.js";
import type * as lib_reports from "../lib/reports.js";
import type * as lib_secrets from "../lib/secrets.js";
import type * as lib_team from "../lib/team.js";
import type * as lib_tenant from "../lib/tenant.js";
import type * as menu from "../menu.js";
import type * as orders from "../orders.js";
import type * as owners from "../owners.js";
import type * as payments from "../payments.js";
import type * as platform from "../platform.js";
import type * as platformAuth from "../platformAuth.js";
import type * as reports from "../reports.js";
import type * as requests from "../requests.js";
import type * as restaurants from "../restaurants.js";
import type * as seed from "../seed.js";
import type * as staff from "../staff.js";
import type * as staffAuth from "../staffAuth.js";
import type * as tables from "../tables.js";
import type * as vercel from "../vercel.js";
import type * as visits from "../visits.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  alerts: typeof alerts;
  auth: typeof auth;
  automations: typeof automations;
  bills: typeof bills;
  chat: typeof chat;
  crons: typeof crons;
  email: typeof email;
  feedback: typeof feedback;
  http: typeof http;
  leads: typeof leads;
  "lib/approval": typeof lib_approval;
  "lib/audit": typeof lib_audit;
  "lib/billing": typeof lib_billing;
  "lib/bills": typeof lib_bills;
  "lib/brevo": typeof lib_brevo;
  "lib/closeTable": typeof lib_closeTable;
  "lib/errors": typeof lib_errors;
  "lib/ist": typeof lib_ist;
  "lib/limits": typeof lib_limits;
  "lib/orders": typeof lib_orders;
  "lib/override": typeof lib_override;
  "lib/pins": typeof lib_pins;
  "lib/provision": typeof lib_provision;
  "lib/reports": typeof lib_reports;
  "lib/secrets": typeof lib_secrets;
  "lib/team": typeof lib_team;
  "lib/tenant": typeof lib_tenant;
  menu: typeof menu;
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

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
