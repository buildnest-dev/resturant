import { NextResponse, type NextRequest } from 'next/server';
import { classifyHost, pathAllowed } from './lib/hosts';

/**
 * Keeps each ZAQSA address to its own pages and tells search engines to skip the private ones.
 * The API is left alone: who may do what is checked there, from the signed-in session.
 */
export function proxy(req: NextRequest) {
  const raw = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '';
  const host = classifyHost(raw, process.env.NEXT_PUBLIC_BASE_DOMAIN ?? 'zaqsa.com');
  if (host.kind === 'other') return NextResponse.next();

  const { pathname } = req.nextUrl;
  const allowed = pathname.startsWith('/api/') || pathAllowed(host, pathname);
  const res = allowed ? NextResponse.next() : NextResponse.redirect(new URL('/', req.url));
  if (host.kind !== 'public') res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  return res;
}

export const config = {
  // Everything except framework assets and files (anything with a dot in its name).
  matcher: ['/((?!_next/|.*\\..*).*)'],
};
