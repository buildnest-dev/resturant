# ZAQSA Restaurant — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. All documents except public menu catalog reads (`menuItems`) and startup connection check (`test/connection`) require a verified authenticated identity (`request.auth != null && request.auth.token.email_verified == true`).
2. Only verified admins (`mailtoadi1234@gmail.com` or `/admins/{uid}`) may mutate `menuItems`, dispatch/advance kitchen order statuses (`accepted`, `preparing`, `ready`, `served`, `declined`), resolve guest service requests, or read/list cross-user tables/orders.
3. Guests creating `orders`, `tables`, `requests`, `messages`, `feedback`, or `loyalty` records must set `ownerId == request.auth.uid` and server timestamps (`createdAt == request.time`).
4. PII (`loyalty.phone`) is strictly restricted on `get` and `list` to `ownerId == request.auth.uid` or `isAdmin()`.
5. Terminal statuses (`order.status == 'served' || order.status == 'declined'`, `table.billStatus == 'paid'`) lock against further non-admin mutations.

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated create on `/orders/bad1` (`auth: null`) -> DENIED.
2. Unverified email spoof trying admin action (`email: 'mailtoadi1234@gmail.com', email_verified: false`) -> DENIED.
3. Identity spoofing on `/orders/bad3` (`ownerId: 'other-user-uid'`) -> DENIED.
4. Ghost shadow field injection on `/orders/bad4` (`isFree: true`) -> DENIED via `keys().hasOnly(...)`.
5. Oversized ID poisoning (`/orders/${'a'.repeat(300)}`) -> DENIED via `isValidId()`.
6. Oversized string DoW payload on `/messages/bad6` (`text: 'x'.repeat(2000)`) -> DENIED via `.size() <= 400`.
7. Client-forged timestamp on `/orders/bad7` (`createdAt: new Date(0)`) -> DENIED via `createdAt == request.time`.
8. State shortcutting by guest updating `/orders/o1` directly to `status: 'served'` -> DENIED via `affectedKeys().hasOnly(['note', 'updatedAt'])`.
9. Terminal state mutation by guest updating a `paid` table -> DENIED via `existing().billStatus != 'paid'`.
10. Cross-user PII read on `/loyalty/member-other` -> DENIED via `isOwner(existing().ownerId) || isAdmin()`.
11. Blanket query scraping (`list` `/loyalty` without `where('ownerId', '==', uid)`) -> DENIED via `existing().ownerId == request.auth.uid || isAdmin()`.
12. Non-admin menu price tampering on `/menuItems/mint-mojito` (`price: 1`) -> DENIED via `isAdmin()`.
