import os from 'node:os';

/**
 * Development-only shared state so a phone and a laptop on the same Wi-Fi see the same restaurant
 * (ported from the old Vite dev plugin). Answers 404 in production. The Convex backend replaces it.
 */
export const dynamic = 'force-dynamic';

let shared: { version: number; clientId?: string; data: unknown } | null = null;

function lanOrigin(): string {
  if (process.env.PUBLIC_QR_ORIGIN) return process.env.PUBLIC_QR_ORIGIN;
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const net of entries ?? []) {
      if (net.family === 'IPv4' && !net.internal) return `http://${net.address}:3000`;
    }
  }
  return '';
}

const off = () => new Response(null, { status: 404 });
const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET() {
  if (process.env.NODE_ENV === 'production') return off();
  return json({ version: shared?.version ?? 0, clientId: shared?.clientId, data: shared?.data ?? null, lanOrigin: lanOrigin() });
}

export async function POST(req: Request) {
  if (process.env.NODE_ENV === 'production') return off();
  const text = (await req.text()).slice(0, 2_000_000);
  try {
    const parsed = JSON.parse(text) as { clientId?: string; data?: unknown };
    if (parsed && parsed.data !== undefined) {
      const version = (shared?.version ?? 0) + 1;
      shared = { version, clientId: parsed.clientId, data: parsed.data };
      return json({ ok: true, version });
    }
  } catch {
    /* invalid json */
  }
  return json({ ok: false }, 400);
}

export async function DELETE() {
  if (process.env.NODE_ENV === 'production') return off();
  shared = { version: (shared?.version ?? 0) + 1, data: null };
  return json({ ok: true, version: shared.version });
}
