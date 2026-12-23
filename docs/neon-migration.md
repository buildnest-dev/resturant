# Moving the backend from Convex to Neon

Neon project `zaqsa-restaurant` (Singapore). Work happens on the Neon branch `dev`; `production` stays empty until the pilot.

## Choices

- Tables are `(id, created_at, doc jsonb)` with expression and unique indexes, generated from `server/db/tables.ts`.
  `server/db/context.ts` offers the same `ctx.db` calls the functions already use, so the business logic and its tests carry over.
  The trade-off: no foreign keys or column types in the database; the functions validate, as they did before.
- Writes are SERIALIZABLE transactions, retried on conflict (`server/db/database.ts`).
- Sign-in, sessions and rate limits are our own tables. No guest personal data is stored.
- Live screens poll: all queries of a page go in one request every 3 seconds while the tab is visible, and again after its own changes (`src/lib/api/`).
- Menu photos: bucket `menu-photos`, public read.

## Commands

    npm run db:migrate   # create tables and indexes on the branch in .env.local
    npm run db:check     # concurrent-write check (refuses production)
    npm run build && npm start, then npm run smoke   # end to end on the dev branch

## Layout

- `server/functions/` the restaurant functions; `server/schema.ts` and `server/types.ts` give them their types
- `server/runtime/` runner, argument checks, jobs, photo storage
- `server/http.ts` behind `/api/rpc`, `/api/upload`, `/api/cron`
- `src/lib/api/` the browser side: `useQuery`, `useMutation`, sign-in

The `convex` package stays as a library only (argument checks, `ConvexError`, types). Nothing runs on Convex.

Set `NEXT_PUBLIC_LIVE_BACKEND=1` to turn the live screens on; without it every address shows the demo.
`npm run fn -- module:function '{...}'` runs any function from your own machine, such as the first invite.

## Status

Done: database, sign-in, all functions and their tests, API routes, timed jobs, photo upload, screens connected.
Convex code is removed.

Left: the steps in `go-live-checklist.md`.

Added after the move (2026-12-23): closing a table marks ready orders as served; delivery orders typed in by the cashier;
kitchen screen pairing (`/kitchen`, Manager, Team); receipt print and "Paid today"; phone-size fixes.
Delivery orders are not payments: they show in "Where orders come from" but not in "Sales (paid bills)".

Not built: team approval step (`team-approval-prompt.md`), loyalty (needs a decision), thermal printer support.

Timed jobs run when any request comes in (screens poll), plus once nightly from the Vercel cron.
If no screen is open, a timer waits until the next request.
