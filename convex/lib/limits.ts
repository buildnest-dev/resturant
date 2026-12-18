import { RateLimiter, MINUTE } from '@convex-dev/rate-limiter';
import { components } from '../_generated/api';

/**
 * Convex functions cannot see the client's IP, so limits are per Staff ID and per restaurant.
 * A thrown error rolls back everything, so functions that count failures must RETURN, not throw.
 */
export const limiter = new RateLimiter(components.rateLimiter, {
  signInPerStaff: { kind: 'fixed window', rate: 10, period: 15 * MINUTE },
  signInPerRestaurant: { kind: 'fixed window', rate: 120, period: MINUTE },
  setupPerStaff: { kind: 'fixed window', rate: 8, period: 15 * MINUTE },
  ownerSetupPerRestaurant: { kind: 'fixed window', rate: 8, period: 15 * MINUTE },
});
