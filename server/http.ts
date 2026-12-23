/** The three HTTP entry points. Route files under src/app/api only call these. */
import { ConvexError } from 'convex/values';
import { postgresDatabase } from './db/database';
import { internal } from './runtime/api';
import { createBackend } from './runtime/backend';
import { findFunction } from './runtime/registry';
import { neonBlobs } from './runtime/storage';
import { getFunctionName } from 'convex/server';

const MAX_BODY_BYTES = 64_000;
const MAX_BATCH = 30;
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

/** One query of a batch: its refusal is its own answer and does not fail the others. */
async function answer(call: { name?: unknown; args?: unknown }, token: string | null) {
  try {
    if (typeof call?.name !== 'string' || findFunction(call.name)?.kind !== 'query') return { error: { code: 'NOT_FOUND' } };
    return { value: await backend().run(call.name, call.args ?? {}, { token }) };
  } catch (error) {
    if (error instanceof ConvexError) return { error: error.data };
    console.error('query failed:', error instanceof Error ? error.message : error);
    return { error: { code: 'SERVER_ERROR' } };
  }
}

/**
 * POST {name, args} -> {value} | {error}, or {calls: [{name, args}]} -> {results} for queries.
 * Only public functions can be named.
 */
export async function handleRpc(request: Request): Promise<Response> {
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: { code: 'BAD_INPUT' } }, 413);
    let body: { name?: unknown; args?: unknown; calls?: unknown };
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: { code: 'BAD_INPUT' } }, 400);
    }
    const calls = Array.isArray(body?.calls) ? (body.calls as { name?: unknown; args?: unknown }[]) : null;
    if (calls ? calls.length > MAX_BATCH : typeof body?.name !== 'string') return json({ error: { code: 'BAD_INPUT' } }, 400);
    // Timers have no server of their own: the screens' polling is what runs them on time.
    await backend().runDueJobs(10).catch((e) => console.error('jobs:', e.message));
    const token = bearer(request);
    if (calls) return json({ results: await Promise.all(calls.map((c) => answer(c, token))) });
    const value = await backend().run(body.name as string, body.args ?? {}, { token });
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
