/**
 * Which address is this? One function used by the frontend router and by tests (plan section 2).
 * The server never trusts it to pick a tenant; the signed-in session does that.
 */

export type HostKind =
  | { kind: 'public' }
  | { kind: 'team' }
  | { kind: 'staff'; slug: string }
  | { kind: 'guest'; slug: string }
  | { kind: 'other' };

export const RESERVED_SLUGS = new Set([
  'team', 'restaurants', 'restaurant', 'menu', 'admin', 'www', 'api', 'app', 'mail', 'static',
  'support', 'help', 'billing', 'status', 'demo', 'test', 'dine', 'order', 'staff', 'kitchen',
]);

/** Restaurants the team may fill with demo data and set staff PINs for. */
export const DEMO_SLUGS = new Set(['demorestaurant', 'zaqsademo', 'demo-kitchen']);

const SLUG_RE = /^[a-z][a-z0-9-]{2,29}$/;

export function slugProblem(slug: string): string | null {
  if (!SLUG_RE.test(slug)) return 'Use 3 to 30 lowercase letters, digits or hyphens, starting with a letter.';
  if (slug.endsWith('-')) return 'Do not end with a hyphen.';
  if (RESERVED_SLUGS.has(slug)) return 'That name is reserved.';
  return null;
}

/** Guest address word: `<slug>.menu.<base>` (Suro's choice, 18 Dec 2026). */
export const GUEST_LABEL = 'menu';
export const STAFF_LABEL = 'restaurant';

export function classifyHost(rawHost: string, baseDomain = 'zaqsa.com'): HostKind {
  const host = rawHost.trim().toLowerCase().replace(/\.?(:\d+)?\.?$/, '');
  const base = baseDomain.toLowerCase();
  if (host === `${STAFF_LABEL}.${base}`) return { kind: 'public' };
  if (host === `team.restaurants.${base}`) return { kind: 'team' };
  const staffSuffix = `.${STAFF_LABEL}.${base}`;
  const guestSuffix = `.${GUEST_LABEL}.${base}`;
  for (const [suffix, kind] of [[staffSuffix, 'staff'], [guestSuffix, 'guest']] as const) {
    if (host.endsWith(suffix)) {
      const slug = host.slice(0, -suffix.length);
      // A reserved or malformed slug is never a tenant.
      if (slugProblem(slug) === null) return { kind, slug };
      return { kind: 'other' };
    }
  }
  return { kind: 'other' };
}

const PATHS: Record<'public' | 'team' | 'staff' | 'guest', (path: string) => boolean> = {
  public: (p) => ['/', '/features', '/demo', '/get-started'].includes(p) || p.startsWith('/demo/'),
  team: (p) => ['/', '/setup-team', '/forgot-password', '/reset-password', '/platform'].includes(p) || p.startsWith('/platform/'),
  staff: (p) => ['/', '/owner-sign-in', '/forgot-password', '/reset-password', '/sign-in', '/setup-pin', '/setup-owner', '/staff', '/kitchen', '/cashier', '/manager', '/owner'].includes(p),
  guest: (p) => p === '/' || /^\/t\/[A-Za-z0-9_-]{16,64}$/.test(p) || p === '/closed',
};

/** `other` (localhost, previews) is unrestricted so development stays easy. */
export function pathAllowed(host: HostKind, path: string): boolean {
  if (host.kind === 'other') return true;
  const clean = path.split('?')[0].split('#')[0].replace(/(.)\/+$/, '$1');
  return PATHS[host.kind](clean);
}

/** Staff pages never exist on the guest address and vice versa; the QR URL a manager prints. */
export function guestUrl(slug: string, qrToken: string, baseDomain = 'zaqsa.com'): string {
  return `https://${slug}.${GUEST_LABEL}.${baseDomain}/t/${qrToken}`;
}
