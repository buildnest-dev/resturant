# Go-live checklist (Neon)

Nothing here happens on its own. Each step waits for a clear yes from Suro. **Suro types** every secret; none goes in chat.

## 0. Before anything
- [ ] Decide what goes to `main`. `main` is the live site.
- [ ] Pilot restaurant chosen: name, address name (slug), owner name and e-mail, GSTIN, UPI ID.
- [x] Reset the database password (Neon console, `production`, Roles, `neondb_owner`), then pull the dev keys again. (**Suro types**)

## 1. Neon `production` branch
- [x] `menu-photos` bucket is public read (Neon cannot change a bucket's access later; it was recreated while empty).
- [x] Tables created on production (34).

## 2. Vercel (project `restaurant`), Production environment variables
**Your steps** (from the `zaqsa-backend` folder):
1. `node scripts/vercel-env.mjs` writes `.env.vercel.local` (git-ignored, prints names only).
2. Vercel, project `restaurant`, Settings, Environment Variables, **Import .env**, choose that file, target **Production** only.
3. Delete the file: `Remove-Item .env.vercel.local`
4. Add by hand: `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `VERCEL_TOKEN`, `VERCEL_PROJECT_ID` (`VERCEL_TEAM_ID` if in a team).

They apply from the next deployment, so set them before merging to `main`.

| Name | Value |
|---|---|
| `DATABASE_URL` | pooled connection string of `production` |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION` | photo storage of `production` |
| `CRON_SECRET` | a long random value |
| `ZAQSA_BASE_DOMAIN`, `NEXT_PUBLIC_BASE_DOMAIN` | `zaqsa.com` |
| `NEXT_PUBLIC_LIVE_BACKEND` | `1`. Until this is set, the live site keeps showing the demo |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | from Brevo; the sender must be verified |
| `VERCEL_TOKEN`, `VERCEL_PROJECT_ID` (`VERCEL_TEAM_ID` if in a team) | to add restaurant domains |
| `TEAM_APPROVAL_MODE`, `FIREBASE_SERVICE_ACCOUNT` | see 5 |

Never set `TEAM_DEV_APPROVAL_CODE` in production.

## 3. DNS (Suro adds the records)
Add each domain in Vercel first (Settings, Domains); it shows the exact record to create at the DNS provider.

| Name | Why |
|---|---|
| `restaurant.zaqsa.com` | public site and `/demo` (already on Vercel) |
| `team.restaurants.zaqsa.com` | team panel |
| `<slug>.restaurant.zaqsa.com`, `<slug>.menu.zaqsa.com` | added per restaurant at onboarding |

## 4. First ZAQSA team account
`npm run fn -- platformAuth:inviteTeam '{"email":"...","name":"..."}' --production` with the production values in the env file.
The person opens `https://team.restaurants.zaqsa.com/setup-team` and chooses a password.

## 5. Team approval code (admin.zaqsa.com)
Wired. The team panel adds a request to `login_requests` (Firebase project `zaqsa2026-44d9f`, marked `product: restaurant`); an admin approves it on admin.zaqsa.com and reads out the code.

**Your steps**, in Vercel (Production only, then redeploy):
- `FIREBASE_SERVICE_ACCOUNT` (type **Secret**): the whole JSON of a service account key for that project. It can read and write all of that Firestore, School data included, so create a separate one with only the "Cloud Datastore User" role.
- `TEAM_APPROVAL_MODE` = `firestore`

Ask the admin.zaqsa.com chat: the School sign-in should ignore requests that have a `product` field, or it can pick up or supersede a restaurant request for the same e-mail.

## 6. Pilot restaurant
Creating a restaurant needs an approved team sign-in (5).

1. Team panel, new restaurant, owner e-mail.
2. Owner sets a password, fills address, GSTIN and UPI, adds dishes, tables and staff.
3. Owner presses **Open for guests**.
4. Print QR codes; scan one on a real phone.
5. One real order through guest, kitchen, waiter, cashier, payment, invoice, close table, on two phones.

## 7. Monitoring, cost and backups
- Screens ask the server every 3 seconds while visible. That keeps the Neon compute awake during opening hours and counts as Vercel function calls. Set usage alerts on both and check the plan limits before the pilot.
- Backups: the current Neon plan keeps only **6 hours** of history. Install the Postgres tools (`pg_dump` is not on this PC), take a weekly dump kept by Suro, and do one test restore on `dev`.

## 8. Rollback
- Vercel: promote the previous deployment.
- Suspend a single restaurant from the team panel.
