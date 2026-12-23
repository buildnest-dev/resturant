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

## Status

Done: database layer, schema, sessions, staff PIN and password sign-in, rate limits.

Left, in order:

1. Function runner and API route (argument validation, auth context)
2. Port functions and their tests: visits, menu, tables, orders, requests, chat; then billing; then manager and reports; then team and public site
3. Setup, invite and password-reset sign-in flows
4. Scheduled jobs (auto-accept, auto-start, late alerts, nightly close) and photo upload
5. Point the screens at the new API, then remove Convex
6. Before go-live: reset the database password, set the photo bucket to public read on `production`, set Vercel env, run the functions in Singapore (`sin1`)
