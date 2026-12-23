/**
 * Runs functions. A query gets a read-only snapshot, a mutation one SERIALIZABLE transaction,
 * an action no transaction (each runQuery / runMutation inside it is its own).
 * Scheduled work is rows in `jobs`, written in the same transaction as the change that asked for it.
 */
import { getFunctionName } from 'convex/server';
import { ConvexError } from 'convex/values';
import { findSession } from '../auth/sessions';
import type { Db, Sql } from '../db/context';
import type { Database } from '../db/database';
import { randomToken, sha256Hex } from '../functions/lib/secrets';
import type { Identity } from './auth';
import { findFunction } from './registry';
import type { Registered } from './server';
import type { Blobs } from './storage';
import { checkFields } from './validate';

export interface Caller {
  /** Session token from the browser. */
  token?: string | null;
  /** Already resolved caller (jobs and tests). */
  identity?: Identity | null;
}

const MAX_JOB_ATTEMPTS = 3;
const UPLOAD_TICKET_MS = 10 * 60_000;
const DELETE_BLOB = 'storage:deleteBlob';

const nameOf = (ref: unknown): string => (typeof ref === 'string' ? ref : getFunctionName(ref as never));
/** Results cross the network, so they are plain JSON everywhere (undefined fields disappear). */
const toJson = <T>(value: T): T => (value === undefined ? (null as T) : JSON.parse(JSON.stringify(value)));

export function createBackend(options: { database: Database; blobs: () => Blobs }) {
  const { database, blobs } = options;

  const schedule = (db: Db) => ({
    runAfter: async (delayMs: number, ref: unknown, args: Record<string, unknown> = {}) =>
      db.insert('jobs', { name: nameOf(ref), args, runAt: Date.now() + Math.max(0, delayMs), attempts: 0 }),
  });

  const storage = (db: Db) => ({
    async getUrl(id: string) {
      const file = await db.get(id);
      return file ? blobs().publicUrl(file.key) : null;
    },
    /** The row goes now; the bytes go after the transaction has committed. */
    async delete(id: string) {
      const file = await db.get(id);
      if (!file) return;
      await db.delete(id);
      await db.insert('jobs', { name: DELETE_BLOB, args: { key: file.key }, runAt: Date.now(), attempts: 0 });
    },
    async generateUploadUrl() {
      const ticket = randomToken(32);
      await db.insert('uploadTickets', { tokenHash: await sha256Hex(ticket), expiresAt: Date.now() + UPLOAD_TICKET_MS });
      return `/api/upload?ticket=${ticket}`;
    },
  });

  function context(db: Db, sql: Sql, identity: Identity | null) {
    const ctx: any = {
      db: Object.assign(db, {
        system: {
          get: async (id: string) => {
            const file = await db.get(id);
            return file ? { _id: file._id, contentType: file.contentType as string | undefined, size: file.size as number } : null;
          },
          query: (_table: '_scheduled_functions') => db.query('jobs'),
        },
      }),
      sql,
      auth: { identity },
      storage: storage(db),
      scheduler: schedule(db),
    };
    // Nested calls stay inside the same transaction.
    ctx.runQuery = ctx.runMutation = (ref: unknown, args: unknown = {}) => invoke(nameOf(ref), args, ctx);
    return ctx;
  }

  async function invoke(name: string, args: unknown, ctx: unknown): Promise<unknown> {
    const fn = findFunction(name);
    if (!fn) throw new Error(`Unknown function ${name}`);
    checkFields(fn.args, args);
    return toJson(await fn.handler(ctx, args));
  }

  async function identify(db: Db, caller: Caller): Promise<Identity | null> {
    if (caller.identity !== undefined) return caller.identity;
    return caller.token ? findSession(db, caller.token) : null;
  }

  async function runAction(fn: Registered, args: unknown, identity: Identity | null): Promise<unknown> {
    checkFields(fn.args, args);
    const call = (ref: unknown, a: unknown = {}) => run(nameOf(ref), a, { identity }, { internal: true });
    const ctx = {
      auth: { identity },
      runQuery: call,
      runMutation: call,
      runAction: call,
      scheduler: { runAfter: (ms: number, ref: unknown, a?: Record<string, unknown>) => database.write((db) => schedule(db).runAfter(ms, ref, a)) },
    };
    return toJson(await fn.handler(ctx, args));
  }

  /** `internal: false` (the network) can only reach public functions. */
  async function run(name: string, args: unknown, caller: Caller = {}, opts: { internal?: boolean } = {}): Promise<any> {
    const fn = findFunction(name);
    if (!fn || (!fn.isPublic && !opts.internal)) throw new ConvexError({ code: 'NOT_FOUND' });
    if (fn.kind === 'action') {
      const identity = await database.read((db) => identify(db, caller));
      return runAction(fn, args, identity);
    }
    const body = async (db: Db, sql: Sql) => invoke(name, args, context(db, sql, await identify(db, caller)));
    return fn.kind === 'query' ? database.read(body) : database.write(body);
  }

  const nextDue = (db: Db) => db.query('jobs').withIndex('by_runAt', (q) => q.lte('runAt', Date.now())).first();

  /** A mutation job runs and is removed in one transaction (exactly once). An action job is removed first (at most once). */
  async function runDueJobs(max = 20): Promise<number> {
    let done = 0;
    while (done < max) {
      // Cheap look first: most calls find nothing to do.
      const peek = await database.read(nextDue);
      if (!peek) break;
      const fn = findFunction(peek.name);
      try {
        if (fn?.kind === 'mutation') {
          await database.write(async (db, sql) => {
            if (!(await db.get(peek._id))) return; // another request took it
            await invoke(peek.name, peek.args, context(db, sql, null));
            await db.delete(peek._id);
          });
        } else {
          const claimed = await database.write(async (db) => {
            if (!(await db.get(peek._id))) return false;
            await db.delete(peek._id);
            return true;
          });
          if (claimed) {
            if (peek.name === DELETE_BLOB) await blobs().delete(peek.args.key);
            else if (fn) await runAction(fn, peek.args, null);
          }
        }
      } catch (error) {
        console.error(`job ${peek.name} failed:`, error instanceof Error ? error.message : error);
        await database.write(async (db) => {
          const job = await db.get(peek._id);
          if (!job) return;
          if (job.attempts + 1 >= MAX_JOB_ATTEMPTS) await db.delete(job._id);
          else await db.patch(job._id, { attempts: job.attempts + 1, runAt: Date.now() + 30_000 });
        });
      }
      done++;
    }
    return done;
  }

  /** Accepts one photo for a ticket a signed-in manager was given. Returns the new file id. */
  async function upload(ticket: string, body: Uint8Array, contentType: string): Promise<string> {
    const hash = await sha256Hex(ticket);
    const findTicket = (db: Db) => db.query('uploadTickets').withIndex('by_tokenHash', (q) => q.eq('tokenHash', hash)).unique();
    await database.write(async (db) => {
      const row = await findTicket(db);
      if (!row || row.expiresAt < Date.now()) throw new ConvexError({ code: 'FORBIDDEN' });
      await db.delete(row._id); // one ticket, one upload
    });
    const key = `dishes/${randomToken(32)}`;
    await blobs().put(key, body, contentType);
    return database.write((db) => db.insert('files', { key, contentType, size: body.byteLength }));
  }

  return { run, runDueJobs, upload };
}
