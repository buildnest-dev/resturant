import { classifyHost, type HostKind } from '../hosts';

/** Off until the server has its database: every address then shows the demo, as before. */
export const LIVE_BACKEND = process.env.NEXT_PUBLIC_LIVE_BACKEND === '1';
export const BASE_DOMAIN = process.env.NEXT_PUBLIC_BASE_DOMAIN ?? 'zaqsa.com';

/** What address is this browser on? Only the browser knows; the server decides the tenant by itself. */
export function currentHost(): HostKind {
  if (typeof window === 'undefined') return { kind: 'other' };
  return classifyHost(window.location.host, BASE_DOMAIN);
}

/** Server errors carry a code; show a plain sentence for each one a person can hit. */
export function friendlyError(e: unknown): string {
  const data = (e as { data?: { code?: string; message?: string } }).data;
  switch (data?.code) {
    case 'RATE_LIMITED': return 'Please wait a few seconds and try again.';
    case 'ITEM_UNAVAILABLE': return data.message ?? 'That dish is not available right now.';
    case 'WAIT_FOR_WAITER': return 'Please ask a waiter to open your table first.';
    case 'QR_INVALID': return 'This QR code is not valid. Ask a waiter for help.';
    case 'NOT_SIGNED_IN': return 'Your session ended. Scan the QR code again.';
    case 'BAD_INPUT': return data.message ?? 'Please check what you entered.';
    case 'FORBIDDEN': return 'You cannot do that with this role.';
    default: return 'Something went wrong. Please try again.';
  }
}
export const errorCode = (e: unknown): string | undefined => (e as { data?: { code?: string } }).data?.code;

/** The address a table's QR points to. In development (`localhost`) it keeps the port and plain http. */
export function guestQrUrl(slug: string, token: string): string {
  if (BASE_DOMAIN === 'localhost' && typeof window !== 'undefined') {
    return `http://${slug}.menu.localhost:${window.location.port}/t/${token}`;
  }
  return `https://${slug}.menu.${BASE_DOMAIN}/t/${token}`;
}
