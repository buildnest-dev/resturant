/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as email from "../email.js";
import type * as http from "../http.js";
import type * as lib_audit from "../lib/audit.js";
import type * as lib_brevo from "../lib/brevo.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_limits from "../lib/limits.js";
import type * as lib_pins from "../lib/pins.js";
import type * as lib_secrets from "../lib/secrets.js";
import type * as lib_tenant from "../lib/tenant.js";
import type * as owners from "../owners.js";
import type * as seed from "../seed.js";
import type * as staff from "../staff.js";
import type * as staffAuth from "../staffAuth.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  email: typeof email;
  http: typeof http;
  "lib/audit": typeof lib_audit;
  "lib/brevo": typeof lib_brevo;
  "lib/errors": typeof lib_errors;
  "lib/limits": typeof lib_limits;
  "lib/pins": typeof lib_pins;
  "lib/secrets": typeof lib_secrets;
  "lib/tenant": typeof lib_tenant;
  owners: typeof owners;
  seed: typeof seed;
  staff: typeof staff;
  staffAuth: typeof staffAuth;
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
