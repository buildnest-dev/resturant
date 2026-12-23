# Moving the backend from Convex to Neon

Neon project `zaqsa-restaurant` (Singapore). Work happens on the Neon branch `dev`; `production` stays empty until the pilot.

## Choices

- Tables are `(id, created_at, doc jsonb)` with expression and unique indexes, generated from `server/db/tables.ts`.
  `server/db/context.ts` offers the same `ctx.db` calls the functions already use, so the business logic and its tests carry over.
  The trade-off: no foreign keys or column types in the database; the functions validate, as they did before.
- Writes are SERIALIZABLE transactions, retried on conflict (`server/db/database.ts`).
- Sign-in, sessions and rate limits are our own tables. No guest personal data is stored.
- Live screens will refresh by polling.
- Menu photos: bucket `menu-photos`, public read.

## Commands

    npm run db:migrate   # create tables and indexes on the branch in .env.local
    npm run db:check     # concurrent-write check (refuses production)
    npm run build && npm start, then npm run smoke   # end to end on the dev branch

## Layout

- `server/functions/` the restaurant functions (copied from `convex/`, logic unchanged)
- `server/runtime/` runner, argument checks, jobs, photo storage
- `server/http.ts` behind `/api/rpc`, `/api/upload`, `/api/cron`

## Status

Done: database, sign-in (PIN, password, invites, reset), all functions and their tests, API routes, timed jobs, photo upload.

Left:

1. Point the screens at `/api/rpc` (polling), then delete `convex/` and the Convex packages; write our own `Id` / `Doc` types
2. Env on Vercel: `DATABASE_URL`, `AWS_*`, `CRON_SECRET`, `BREVO_*`, `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, `ZAQSA_BASE_DOMAIN`
3. Before go-live: reset the database password, set the photo bucket to public read on `production`, run `db:migrate` there

Timed jobs run when any request comes in (screens poll), plus once nightly from the Vercel cron.
If no screen is open, a timer waits until the next request.
