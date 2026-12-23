// Creates the tables and indexes. Safe to run again.
// Usage: npm run db:migrate   (reads DATABASE_URL_UNPOOLED from .env.local)
import pg from 'pg';
import { schemaSql } from '../server/db/tables.ts';

const url = process.env.DATABASE_URL_UNPOOLED;
if (!url) {
  console.error('DATABASE_URL_UNPOOLED is not set. Run: npx neon env pull');
  process.exit(1);
}

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query('begin');
  for (const statement of schemaSql()) await client.query(statement);
  await client.query('commit');
  const { rows } = await client.query("select count(*)::int as n from information_schema.tables where table_schema = 'public'");
  console.log(`Schema ready on branch "${process.env.NEON_BRANCH ?? '?'}": ${rows[0].n} tables.`);
} finally {
  await client.end();
}
