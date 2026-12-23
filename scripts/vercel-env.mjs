// Writes .env.vercel.local (git-ignored) for Vercel's "Import .env". Prints names only.
// Usage: node scripts/vercel-env.mjs   (delete the file after importing: it holds the production keys)
import assert from 'node:assert';
import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const branch = process.argv[2] === 'dev' ? 'dev' : 'production';
const dir = mkdtempSync(join(tmpdir(), 'zaqsa-env-'));
let pulled;
try {
  const file = join(dir, 'neon.env');
  execSync(`neon env pull --project-id curly-river-88163058 --branch ${branch} --file "${file}"`, { stdio: 'ignore' });
  pulled = readFileSync(file, 'utf8').split(/\r?\n/);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

const wanted = ['DATABASE_URL', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_ENDPOINT_URL_S3', 'AWS_REGION'];
const lines = wanted.map((name) => {
  const line = pulled.find((l) => l.startsWith(`${name}=`));
  assert(line, `${name} missing from neon env pull`);
  return line;
});
assert(lines[0].includes('-pooler'), 'DATABASE_URL is not the pooled connection');

lines.push(
  `CRON_SECRET=${randomBytes(32).toString('hex')}`,
  'ZAQSA_BASE_DOMAIN=zaqsa.com',
  'NEXT_PUBLIC_BASE_DOMAIN=zaqsa.com',
  'NEXT_PUBLIC_LIVE_BACKEND=1',
);
writeFileSync('.env.vercel.local', lines.join('\n') + '\n');
console.log(`Wrote .env.vercel.local from "${branch}": ${lines.map((l) => l.split('=')[0]).join(', ')}`);
