/** `api.orders.live` style references; they resolve to "orders:live" when run. */
import { anyApi } from 'convex/server';
import type * as G from '../../convex/_generated/api';

export const api = anyApi as unknown as typeof G.api;
export const internal = anyApi as unknown as typeof G.internal;
