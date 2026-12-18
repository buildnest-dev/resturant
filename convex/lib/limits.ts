import { RateLimiter, MINUTE, SECOND } from '@convex-dev/rate-limiter';
import { components } from '../_generated/api';

/**
 * Convex functions cannot see the client's IP, so limits are per Staff ID and per restaurant.
 * A thrown error rolls back everything, so functions that count failures must RETURN, not throw.
 */
export const limiter = new RateLimiter(components.rateLimiter, {
  signInPerStaff: { kind: 'fixed window', rate: 10, period: 15 * MINUTE },
  signInPerRestaurant: { kind: 'fixed window', rate: 120, period: MINUTE },
  setupPerStaff: { kind: 'fixed window', rate: 8, period: 15 * MINUTE },
  visitOpenPerTable: { kind: 'fixed window', rate: 30, period: MINUTE },
  visitOpenPerRestaurant: { kind: 'fixed window', rate: 300, period: MINUTE },
  orderPerVisit: { kind: 'fixed window', rate: 1, period: 20 * SECOND },
  requestPerVisit: { kind: 'fixed window', rate: 6, period: MINUTE },
  chatPerVisit: { kind: 'fixed window', rate: 20, period: MINUTE },
  overridePerStaff: { kind: 'fixed window', rate: 5, period: 15 * MINUTE },
  feedbackPerVisit: { kind: 'fixed window', rate: 3, period: 15 * MINUTE },
  leadsGlobal: { kind: 'fixed window', rate: 30, period: 60 * MINUTE },
  teamApprovePerUser: { kind: 'fixed window', rate: 5, period: 15 * MINUTE },
  teamSetupPerEmail: { kind: 'fixed window', rate: 8, period: 15 * MINUTE },
  ownerSetupPerRestaurant: { kind: 'fixed window', rate: 8, period: 15 * MINUTE },
});
