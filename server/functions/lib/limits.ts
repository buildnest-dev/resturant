import { limit, LIMITS } from '../../ratelimit';

/** Same call the functions always made; counted in the caller's transaction. */
export const limiter = {
  limit: (ctx: object, name: keyof typeof LIMITS, opts: { key?: string } = {}) => limit((ctx as { sql: Parameters<typeof limit>[0] }).sql, name, opts.key),
};
