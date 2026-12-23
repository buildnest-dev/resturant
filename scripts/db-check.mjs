// Checks on the real Neon dev branch that concurrent writes do not lose updates.
// Usage: npm run db:check
import { postgresDatabase } from '../server/db/database.ts';

if (process.env.NEON_BRANCH === 'production') {
  console.error('Refusing to run on the production branch.');
  process.exit(1);
}

const database = postgresDatabase(process.env.DATABASE_URL);
const PARALLEL = 10;
let id;
try {
  id = await database.write((db) => db.insert('kotCounters', { restaurantId: 'check', date: String(Date.now()), next: 0 }));
  await Promise.all(
    Array.from({ length: PARALLEL }, () =>
      database.write(async (db) => {
        const row = await db.get(id);
        await db.patch(id, { next: row.next + 1 });
      })
    )
  );
  const { next } = await database.read((db) => db.get(id));
  console.log(`${PARALLEL} parallel increments -> ${next}`);
  if (next !== PARALLEL) process.exitCode = 1;
} finally {
  if (id) await database.write((db) => db.delete(id));
  await database.end();
}
