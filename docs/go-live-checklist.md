# Go-live checklist (Neon)

Nothing here happens on its own. Each step waits for a clear yes from Suro. **Suro types** every secret; none goes in chat.

## 0. Before anything
- [ ] Decide what goes to `main`. `main` is the live site.
- [ ] Pilot restaurant chosen: name, address name (slug), owner name and e-mail, GSTIN, UPI ID.
- [ ] Reset the database password (Neon console, `production`, Roles, `neondb_owner`), then pull the dev keys again. (**Suro types**)

## 1. Neon `production` branch
- [ ] Set the `menu-photos` bucket to public read.
- [ ] `npm run db:migrate` against production.

## 2. Vercel (project `restaurant`), Production environment variables
| Name | Value |
|---|---|
| `DATABASE_URL` | pooled connection string of `production` |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION` | photo storage of `production` |
| `CRON_SECRET` | a long random value |
| `ZAQSA_BASE_DOMAIN`, `NEXT_PUBLIC_BASE_DOMAIN` | `zaqsa.com` |
| `NEXT_PUBLIC_LIVE_BACKEND` | `1`. Until this is set, the live site keeps showing the demo |
| `SITE_URL` | `https://restaurant.zaqsa.com` |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | from Brevo; the sender must be verified |
| `VERCEL_TOKEN`, `VERCEL_PROJECT_ID` (`VERCEL_TEAM_ID` if in a team) | to add restaurant domains |
| `TEAM_APPROVAL_MODE` | leave unset until the approval step is wired (see 5) |

Never set `TEAM_DEV_APPROVAL_CODE` in production.

## 3. DNS (Suro adds the records)
| Name | Why |
|---|---|
| `restaurant.zaqsa.com` | public site and `/demo` (already on Vercel) |
| `team.restaurants.zaqsa.com` | team panel |
| `<slug>.restaurant.zaqsa.com`, `<slug>.menu.zaqsa.com` | added per restaurant at onboarding |

## 4. First ZAQSA team account
`npm run fn -- platformAuth:inviteTeam '{"email":"...","name":"..."}' --production` with the production values in the env file.
The person opens `https://team.restaurants.zaqsa.com/setup-team` and chooses a password.

## 5. Team approval code (admin.zaqsa.com)
Not wired (see `team-approval-prompt.md`). Needs the Firebase project used by the approval step and the shape of its `login_requests` documents. Until then team sign-in is blocked in production.

## 6. Pilot restaurant
1. Team panel, new restaurant, owner e-mail.
2. Owner sets a password, fills address, GSTIN and UPI, adds dishes, tables and staff.
3. Owner presses **Open for guests**.
4. Print QR codes; scan one on a real phone.
5. One real order through guest, kitchen, waiter, cashier, payment, invoice, close table, on two phones.

## 7. Monitoring, cost and backups
- Screens ask the server every 3 seconds while visible. That keeps the Neon compute awake during opening hours and counts as Vercel function calls. Set usage alerts on both and check the plan limits before the pilot.
- Backups: check the history retention of the Neon plan, and take a weekly `pg_dump` kept by Suro. Do one test restore on `dev`.

## 8. Rollback
- Vercel: promote the previous deployment.
- Suspend a single restaurant from the team panel.
