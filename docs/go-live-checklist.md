# Go-live checklist (Phase 7)

Nothing here is done by code on its own. Each step waits for a clear yes from Suro. Steps marked **Suro types** need a secret that must never be pasted in chat.

## 0. Before anything
- [ ] Decide what goes to `main`: Phase 6 is on `feature/backend` only. The production deployment is built from the code you approve, so push Phase 6 to `main` first (or deploy straight from the branch).
- [ ] Pilot restaurant chosen: name, address name (slug), owner name and e-mail, GSTIN, UPI ID.

## 1. Production Convex (Sydney)
1. In the Convex dashboard (team `zaqsa`, project `zaqsarestaurantbackend`) open the **Production** deployment.
2. Deploy the code: `npx convex deploy` (asks for the production deploy key; **Suro types**).
3. Set environment variables on the production deployment (dashboard, Settings, Environment variables). **Suro types** every secret:

| Name | Value |
|---|---|
| `JWT_PRIVATE_KEY`, `JWKS` | new pair made for production (never reuse the dev pair) |
| `CONVEX_SITE_URL` | set by Convex itself; check it shows the production `.convex.site` address |
| `SITE_URL` | `https://restaurant.zaqsa.com` |
| `ZAQSA_BASE_DOMAIN` | `zaqsa.com` |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | from the Brevo account; sender must be a verified address |
| `VERCEL_TOKEN`, `VERCEL_PROJECT_ID` (and `VERCEL_TEAM_ID` if the project is in a team) | a token that can add domains to the restaurant project |
| `TEAM_APPROVAL_MODE` | `firestore` once the approval step is wired (see 5); leave unset until then |

Do **not** set `TEAM_DEV_APPROVAL_CODE` in production.

## 2. Vercel (project `restaurant`)
- Environment variables (Production): `NEXT_PUBLIC_CONVEX_URL` = production `.convex.cloud` address, `NEXT_PUBLIC_BASE_DOMAIN` = `zaqsa.com`.
- Until `NEXT_PUBLIC_CONVEX_URL` is set, the live site keeps showing the old demo. Setting it and redeploying turns on the new public site, team panel and live restaurants.

## 3. DNS (records are added by Suro at the DNS provider)
| Name | Points to | Why |
|---|---|---|
| `restaurant.zaqsa.com` | Vercel (already) | public site and `/demo` |
| `team.restaurants.zaqsa.com` | Vercel | team panel |
| `<slug>.restaurant.zaqsa.com` and `<slug>.menu.zaqsa.com` | Vercel | added per restaurant by the Vercel API at onboarding (needs `VERCEL_TOKEN`) |

Check each address answers with the right page before telling anyone.

## 4. First ZAQSA team account
- `npx convex run platformAuth:inviteTeam '{"email":"...","name":"..."}' --prod` (prints a setup code once; also e-mailed).
- The person opens `https://team.restaurants.zaqsa.com/setup-team`, chooses a password.

## 5. Team approval code (admin.zaqsa.com)
Not wired yet. Needs from Suro: the Firebase project used by the school's approval step and the shape of its `login_requests` documents. Until then team sign-in stays blocked in production (it fails closed).

## 6. Pilot restaurant
1. Team panel, new restaurant, owner e-mail. Owner gets the invite e-mail.
2. Owner sets a password, fills address, GSTIN and UPI, adds dishes and tables, adds a manager or cashier.
3. Owner presses **Open for guests**.
4. Print QR codes from the Tables tab; scan one on a real phone.
5. One real order through guest, kitchen, waiter, cashier, UPI payment, invoice number, close table, on two phones.

## 7. Monitoring and backups
- Convex dashboard: set a usage alert; review Logs weekly.
- Backups: a Convex snapshot export on a schedule (weekly), stored by Suro. Do one test restore on the dev deployment.
- Rotate keys if anyone who knew them leaves.

## 8. Rollback
- Vercel: promote the previous deployment.
- Convex: redeploy the previous commit with `npx convex deploy`.
- Suspend a single restaurant from the team panel.
