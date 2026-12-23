/**
 * Test backend: real Postgres in memory (PGlite), the real function runner, photos in a Map.
 * Calls look like the old test library's: t.query / t.mutation / t.action / t.run / t.withIdentity.
 */
import { PGlite } from '@electric-sql/pglite';
import type { TestConvex } from 'convex-test';
import { getFunctionName } from 'convex/server';
import type schema from '../convex/schema';
import { embeddedDatabase } from './db/database';
import { schemaSql, TABLES } from './db/tables';
import type { Identity } from './runtime/auth';
import { createBackend } from './runtime/backend';
import { memoryBlobs } from './runtime/storage';

let lite: PGlite | null = null;
async function emptyDatabase(): Promise<PGlite> {
  if (!lite) {
    lite = new PGlite();
    for (const statement of schemaSql()) await lite.exec(statement);
  } else {
    await lite.exec(`truncate ${[...Object.keys(TABLES), 'rateLimits'].map((t) => `"${t}"`).join(', ')}`);
  }
  return lite;
}

export function createTestBackend(): TestConvex<typeof schema> {
  const ready = emptyDatabase();
  const database = embeddedDatabase({ transaction: async (fn) => (await ready).transaction(fn as never) });
  const blobs = memoryBlobs();
  const backend = createBackend({ database, blobs: () => blobs });

  const client = (identity: Identity | null) => {
    const call = (ref: never, args: unknown = {}) => backend.run(getFunctionName(ref), args, { identity }, { internal: true });
    return {
      query: call,
      mutation: call,
      action: call,
      withIdentity: ({ subject }: { subject: string }) => {
        const [userId, sessionId] = subject.split('|');
        return client({ userId, sessionId });
      },
      run: (fn: (ctx: unknown) => unknown) =>
        database.write(async (db) => {
          const storage = {
            store: async (blob: Blob) => {
              const key = `test/${blobs.objects.size + 1}`;
              blobs.objects.set(key, new Uint8Array(await blob.arrayBuffer()));
              return db.insert('files', { key, contentType: blob.type, size: blob.size });
            },
            get: async (id: string) => (await db.get(id)) ?? null,
            getUrl: async (id: string) => ((await db.get(id)) ? `memory://${id}` : null),
          };
          const system = { query: () => db.query('jobs'), get: (id: string) => db.get(id) };
          const result = await fn({ db: Object.assign(db, { system }), storage });
          return result === undefined ? null : result;
        }),
      /** Not part of the old library: runs queued jobs that are due. */
      runDueJobs: () => backend.runDueJobs(),
    };
  };
  return client(null) as unknown as TestConvex<typeof schema>;
}
