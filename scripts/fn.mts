/**
 * Runs any function from your own machine, including the internal ones the network cannot reach.
 *   npm run fn -- platformAuth:inviteTeam '{"email":"a@b.com","name":"A"}'
 * Uses the database in .env.local. Production needs --production on top of that.
 */
import { postgresDatabase } from '../server/db/database';
import { createBackend } from '../server/runtime/backend';
import { neonBlobs } from '../server/runtime/storage';

const [name, json = '{}', flag] = process.argv.slice(2);
const branch = process.env.NEON_BRANCH ?? '?';
if (!name) throw new Error("Usage: npm run fn -- module:function '{...}'");
if (branch === 'production' && flag !== '--production') throw new Error('This is the production database. Add --production to go ahead.');

const database = postgresDatabase(process.env.DATABASE_URL!);
const backend = createBackend({ database, blobs: neonBlobs });
try {
  console.log(`[${branch}] ${name}`);
  console.log(await backend.run(name, JSON.parse(json), { identity: null }, { internal: true }));
  await backend.runDueJobs();
} finally {
  await database.end();
}
