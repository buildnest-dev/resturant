// Runs the end-to-end test against a server already started on SMOKE_URL (default localhost:3000).
import { spawnSync } from 'node:child_process';

process.env.SMOKE_URL ||= 'http://localhost:3000';
const run = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'server/smoke.live.test.ts'], { stdio: 'inherit' });
process.exit(run.status ?? 1);
