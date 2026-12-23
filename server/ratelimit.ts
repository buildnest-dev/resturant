/**
 * Fixed-window limits kept in Postgres. Counted inside the caller's transaction, so a function
 * that counts failures must RETURN, not throw, or the count is rolled back with everything else.
 */
import type { Sql } from './db/context.ts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;

export const LIMITS = {
  signInPerStaff: { rate: 10, period: 15 * MINUTE },
  signInPerRestaurant: { rate: 120, period: MINUTE },
  signInPerEmail: { rate: 10, period: 60 * MINUTE },
  setupPerStaff: { rate: 8, period: 15 * MINUTE },
  visitOpenPerTable: { rate: 30, period: MINUTE },
  visitOpenPerRestaurant: { rate: 300, period: MINUTE },
  orderPerVisit: { rate: 1, period: 20 * SECOND },
  requestPerVisit: { rate: 6, period: MINUTE },
  chatPerVisit: { rate: 20, period: MINUTE },
  overridePerStaff: { rate: 5, period: 15 * MINUTE },
  feedbackPerVisit: { rate: 3, period: 15 * MINUTE },
  leadsGlobal: { rate: 30, period: 60 * MINUTE },
  teamApprovePerUser: { rate: 5, period: 15 * MINUTE },
  teamRequestPerUser: { rate: 5, period: 15 * MINUTE },
  teamSetupPerEmail: { rate: 8, period: 15 * MINUTE },
  resetPerEmail: { rate: 3, period: 15 * MINUTE },
  resetCheckPerEmail: { rate: 8, period: 15 * MINUTE },
  pairPerRestaurant: { rate: 10, period: 15 * MINUTE },
  ownerSetupPerRestaurant: { rate: 8, period: 15 * MINUTE },
} as const;

export async function limit(sql: Sql, name: keyof typeof LIMITS, key = ''): Promise<{ ok: boolean; retryAfter: number }> {
  const { rate, period } = LIMITS[name];
  const windowStart = Math.floor(Date.now() / period) * period;
  const { rows } = await sql.query(
    `insert into "rateLimits" (name, key, window_start, count) values ($1, $2, $3, 1)
     on conflict (name, key) do update set
       count = case when "rateLimits".window_start = excluded.window_start then "rateLimits".count + 1 else 1 end,
       window_start = excluded.window_start
     returning count`,
    [name, key, windowStart]
  );
  return { ok: rows[0].count <= rate, retryAfter: windowStart + period - Date.now() };
}
