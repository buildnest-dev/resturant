/** Restaurants run on Indian time in v1 (settings.timezone is always Asia/Kolkata). */
const IST_OFFSET_MS = 5.5 * 3_600_000;
export const istDate = (ms = Date.now()) => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);
