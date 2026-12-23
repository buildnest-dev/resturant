/** The three HTTP entry points. Route files under src/app/api only call these. */
import { ConvexError } from 'convex/values';
import { postgresDatabase } from './db/database';
import { internal } from './runtime/api';
import { createBackend } from './runtime/backend';
import { neonBlobs } from './runtime/storage';
import { getFunctionName } from 'convex/server';

const MAX_BODY_BYTES = 64_000;
const MAX_IMAGE_BYTES = 1_000_000;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

let cached: ReturnType<typeof createBackend> | null = null;
function backend() {
  if (cached) return cached;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set.');
  let blobs: ReturnType<typeof neonBlobs> | null = null;
  return (cached = createBackend({ database: postgresDatabase(url), blobs: () => (blobs ??= neonBlobs()) }));
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function failure(error: unknown) {
  if (error instanceof ConvexError) return json({ error: error.data }, 400);
  console.error('request failed:', error instanceof Error ? error.message : error);
  return json({ error: { code: 'SERVER_ERROR' } }, 500);
}

const bearer = (request: Request) => request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1] ?? null;

/** POST {name, args} -> {value} | {error}. Only public functions can be named. */
export async function handleRpc(request: Request): Promise<Response> {
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: { code: 'BAD_INPUT' } }, 413);
    let body: { name?: unknown; args?: unknown };
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: { code: 'BAD_INPUT' } }, 400);
    }
    if (typeof body?.name !== 'string') return json({ error: { code: 'BAD_INPUT' } }, 400);
    // Timers have no server of their own: the screens' polling is what runs them on time.
    await backend().runDueJobs(10).catch((e) => console.error('jobs:', e.message));
    const value = await backend().run(body.name, body.args ?? {}, { token: bearer(request) });
    return json({ value });
  } catch (error) {
    return failure(error);
  }
}

/** POST the image bytes to the URL from menu.generateUploadUrl -> {storageId}. */
export async function handleUpload(request: Request): Promise<Response> {
  try {
    const ticket = new URL(request.url).searchParams.get('ticket') ?? '';
    const type = request.headers.get('content-type') ?? '';
    if (!IMAGE_TYPES.includes(type) || Number(request.headers.get('content-length') ?? 0) > MAX_IMAGE_BYTES) {
      return json({ error: { code: 'BAD_INPUT', message: 'Use a JPEG, PNG or WebP photo under 1 MB.' } }, 400);
    }
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength > MAX_IMAGE_BYTES) return json({ error: { code: 'BAD_INPUT' } }, 413);
    return json({ storageId: await backend().upload(ticket, bytes, type) });
  } catch (error) {
    return failure(error);
  }
}

/** Nightly: write yesterday's reports and run anything still waiting. Needs CRON_SECRET. */
export async function handleCron(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || bearer(request) !== secret) return json({ error: { code: 'FORBIDDEN' } }, 403);
  try {
    await backend().run(getFunctionName(internal.reports.closeDay), {}, { identity: null }, { internal: true });
    return json({ ran: await backend().runDueJobs(200) });
  } catch (error) {
    return failure(error);
  }
}
