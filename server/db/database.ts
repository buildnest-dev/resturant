/**
 * Transactions. Writes run SERIALIZABLE and are retried on a conflict, which gives the same
 * guarantee the functions were written for: two requests never both act on the same stale read.
 * A function must therefore have no side effect outside the database; e-mail and other calls
 * out are queued as jobs.
 */
import pg from 'pg';
import { createDb, type Db, type Sql } from './context.ts';

export interface Database {
  /** Read and write. Everything rolls back if `fn` throws. */
  write<T>(fn: (db: Db, sql: Sql) => Promise<T>): Promise<T>;
  /** One consistent snapshot; any write fails. */
  read<T>(fn: (db: Db, sql: Sql) => Promise<T>): Promise<T>;
}

type Mode = 'write' | 'read';
type Transaction = <T>(mode: Mode, fn: (sql: Sql) => Promise<T>) => Promise<T>;

const MAX_ATTEMPTS = 15;
/** serialization_failure, deadlock_detected, unique_violation (two requests created the same counter). */
const RETRY_CODES = new Set(['40001', '40P01', '23505']);
const BEGIN: Record<Mode, string> = {
  write: 'begin isolation level serializable',
  read: 'begin isolation level repeatable read read only',
};

/** One connection runs one statement at a time; functions may still use Promise.all. */
function inOrder(sql: Sql): Sql {
  let last: Promise<unknown> = Promise.resolve();
  return {
    query(text, params) {
      const next = last.then(() => sql.query(text, params));
      last = next.catch(() => {});
      return next;
    },
  };
}

function makeDatabase(transaction: Transaction): Database {
  async function run<T>(mode: Mode, fn: (db: Db, sql: Sql) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await transaction(mode, async (raw) => {
          const sql = inOrder(raw);
          return await fn(createDb(sql), sql);
        });
      } catch (error) {
        const code = (error as { code?: string })?.code ?? '';
        if (mode !== 'write' || attempt >= MAX_ATTEMPTS || !RETRY_CODES.has(code)) throw error;
        // Random, growing wait, so requests that collided do not collide again.
        await new Promise((r) => setTimeout(r, Math.random() * Math.min(1000, 20 * 2 ** attempt)));
      }
    }
  }
  return { write: (fn) => run('write', fn), read: (fn) => run('read', fn) };
}

export function postgresDatabase(connectionString: string): Database & { end(): Promise<void> } {
  const pool = new pg.Pool({ connectionString, max: 10, idleTimeoutMillis: 10_000 });
  pool.on('error', (e) => console.error('postgres idle connection error:', e.message));
  const database = makeDatabase(async (mode, fn) => {
    const client = await pool.connect();
    let broken = false;
    try {
      await client.query(BEGIN[mode]);
      const result = await fn(client);
      await client.query('commit');
      return result;
    } catch (error) {
      await client.query('rollback').catch(() => {
        broken = true;
      });
      throw error;
    } finally {
      client.release(broken);
    }
  });
  return { ...database, end: () => pool.end() };
}

/** For tests: PGlite, a real Postgres in memory (one connection, so no write conflicts). */
export function embeddedDatabase(lite: {
  transaction<T>(fn: (tx: Sql & { exec(q: string): Promise<unknown> }) => Promise<T>): Promise<T>;
}): Database {
  return makeDatabase((mode, fn) =>
    lite.transaction(async (tx) => {
      if (mode === 'read') await tx.exec('set transaction read only');
      return fn(tx);
    })
  );
}
