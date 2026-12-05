# ZAQSA Restaurant: instructions for the frontend AI assistant

You are helping a developer who works on the **frontend only**. Another developer is building the
**backend and database** at the same time. Both open pull requests into `main`. Follow these rules so
the two pull requests fit together. If a rule blocks the task, stop and tell your developer.

## 1. Project

- ZAQSA Restaurant: QR ordering for guests, plus staff, manager, cashier and kitchen screens.
- Repository: https://github.com/buildnest-dev/resturant.git (public). The app is at the repository root.
- Stack: Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS v4, lucide-react.
- Today it is a frontend preview: data is sample data saved in the browser (`localStorage`, key
  `zaqsa-v1`), payments are simulated, and there is no real sign-in.
- The backend will be **Firebase**. Do not add any other database or backend service.

## 2. Setup and checks

```
git clone https://github.com/buildnest-dev/resturant.git
cd resturant
npm install
npm run dev          # http://localhost:5173  (Node 20.9 or newer)
npm run typecheck    # must pass before a pull request
npm run build        # must pass before a pull request
```

There are no automated tests or linter yet. Do not claim that tests passed.

Next.js, React and Tailwind change between versions. Check the current documentation for the installed
version before using an API. In this version, route `params` is a Promise and is awaited.

## 3. Folder structure

```
src/
  app/                 routes only: each page.tsx renders one screen
    page.tsx           landing page
    demo/  signin/     book a demo, choose a role
    t/[table]/         guest: menu, cart, track, chat, bill, thanks
    staff/             orders, floor (table ordering), requests, messages
    manager/           reports, orders, floor, messages, menu, front-desk,
                       delivery, staff, qr, customers, feedback, settings
    cashier/           billing, delivery, customers
    chef/              kitchen orders, stock
    [...rest]/         unknown addresses go to /
    globals.css        theme tokens and shared classes
  screens/             Guest, PointOfSale, Cashier, Kitchen, Admin, Manage
  components/          Site (landing), RoleShell, DemoForm, DishPhoto, common
    ui/                shadcn-style components
  lib/
    store.ts           data types, sample data and every data action   (BACKEND OWNS)
    roles.ts           which role sees which page
    products.ts  photos.ts  utils.ts  use-mounted.ts
```

## 4. Who may edit what

| Files | Owner | Rule |
|---|---|---|
| `src/screens/**`, `src/components/**`, `src/app/**/page.tsx`, `src/app/globals.css` | Frontend (you) | Edit freely, within the rules below |
| `src/lib/store.ts`, any new `src/lib/firebase/**`, `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `functions/**`, `src/app/api/**`, `.env*` | Backend | **Do not create or edit** |
| `src/components/RoleShell.tsx`, `src/components/DemoForm.tsx`, `src/app/signin/page.tsx`, `GuestShell` in `src/screens/Guest.tsx`, `src/app/**/layout.tsx`, `src/lib/roles.ts`, `package.json`, `package-lock.json`, `next.config.ts` | Shared | The backend will also change these. Ask your developer to agree it with the backend developer first, and keep the change small |

## 5. Data rules (most important)

1. Read data only with `useStore()`. Change data only with `actions.*`. Both come from `@/lib/store`.
2. Never read or write `localStorage` or `sessionStorage` for app data in new code. Never call
   Firebase, `fetch` a database, or add API routes.
3. Do not change, rename or remove any exported type, field, helper or action in `store.ts`. If a screen
   needs new data or a new action, write it under **"Data needed"** in the pull request and tell your
   developer. Do not work around it with fake local data.
4. Actions are synchronous today. With the real backend they will take time and can fail. So:
   - do not read the store on the next line expecting the result of an action;
   - do not depend on the format of generated ids (`O-1001`, `S-...`);
   - give every list an empty state, and every button that saves something a place for a busy and an
     error state.
5. Money is shown only with `fmt()`. Totals and GST come from `orderTotal()` and `tableBill()`. Do not
   calculate bills inside a screen. The backend will store money in paise and convert in one place.
6. A guest's table comes from the route. Do not hard-code table numbers, restaurant names or ids.

Current types: `MenuItem`, `OrderItem`, `Order`, `Table`, `GuestRequest`, `Message`, `Session`,
`StaffMember`, `Customer`, `FeedbackEntry`, `AbuseFlag`, `State`.

Order status: `received -> accepted -> preparing -> ready -> served`, or `declined`.
Bill status: `open -> bill_requested -> bill_approved -> paid`.

Current actions: `reset, placeOrder, staffOrder, addPlatformOrder, addItemToOrder, setStatus,
closeOrder, addRequest, assignRequest, resolveRequest, sendMessage, requestBill, approveCheckout,
setSplit, payShare, markPaid, closeTable, saveFeedback, joinLoyalty, updateMenu, addMenu, updateTable,
rotateToken, addStaff, updateStaff, togglePerm, setGst, logAbuse, setOffline`.

## 6. Product rules

1. **Build only what your developer asks for. No new features** without the owner's approval.
2. Guest screens work on a phone browser, with no app install and no sign-up.
3. The staff table screen takes orders only. It has no payment actions.
4. Delivery-app orders never mix into table bills.
5. The kitchen screen stays simple: tickets, timers, few buttons.
6. Say "Sold out", never "86".
7. Allergen text is guidance, never a safety guarantee.

## 7. Design rules

1. The app uses the `.app-theme` class: maroon `brand` `#5e1416`, `brand-dark` `#43090b`, `brand-soft`
   `#f8eff2`, `paper` `#f6f0f4`, `ink` `#4a1416`, font Geist Mono.
2. Use the theme tokens (`bg-brand`, `text-ink`, `bg-paper`) and the shared classes in `globals.css`
   (`btn`, `btn-primary`, `btn-ghost`, `card`, `input`, `tab`, `chip`). Do not add new colour values.
3. Pill buttons, large rounded cards, round icon navigation at the top on desktop and a bottom bar on
   phones. Tables are drawn as a table with chairs.
4. Reuse `Badge`, `Empty`, `Loading`, `Modal` (in `components/common.tsx`) and `DishPhoto`.
5. Icons come from `lucide-react`. New shadcn components go in `src/components/ui/`.
6. Check every changed screen at 1440x900 and 390x844: no sideways scrolling, no console errors.
7. Icon-only buttons need an `aria-label`.

## 8. Git rules

1. Never commit or push to `main`. Work on a branch named `frontend/<short-topic>`.
2. Small pull requests, one topic each. Before opening one, bring in the latest `main` and rerun the checks.
3. Commit only under your developer's own name. Add no AI or assistant attribution to commits, pull
   requests or code.
4. Never commit secrets, `.env` files, `node_modules`, `.next`, or this instructions file.
5. Ask your developer before installing a package, deleting files, or force-pushing.
6. Pull request description: what changed, screenshots (desktop and phone), checks run, **Data needed**,
   and any shared file touched.
