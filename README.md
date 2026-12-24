# Karikku Juice Shop POS

Next.js App Router application in JavaScript/JSX with Supabase Postgres (via the `postgres` driver), JWT cookies, Zod, Recharts, Sonner, and react-to-print. Products are managed through an **Add Product modal** with inline category creation. No inventory, purchases, suppliers, or stock deduction are implemented.

## Run locally

Use Node.js 22 or later and a Supabase project (any PostgreSQL 15+ server also works). The schema lives in `supabase/migrations/`, inside a private `pos` schema that is not exposed through the Supabase Data API; the Next.js server is the only database client.

### Database setup (new Supabase project)

1. Apply the migrations in `supabase/migrations/` in filename order (Supabase SQL editor, `supabase db push`, or the Supabase MCP `apply_migration`).
2. Create a least-privilege login role for the app, using a long random password:

   ```sql
   create role karikku_app with login password 'REPLACE_WITH_RANDOM_PASSWORD' noinherit;
   alter role karikku_app set search_path = pos;
   revoke all on schema pos from public, anon, authenticated;
   grant usage on schema pos to karikku_app;
   grant select, insert, update, delete on all tables in schema pos to karikku_app;
   grant execute on all functions in schema pos to karikku_app;
   alter default privileges in schema pos grant select, insert, update, delete on tables to karikku_app;
   alter default privileges in schema pos grant execute on functions to karikku_app;
   ```

3. Connect through the Supabase **transaction pooler** (port 6543): `postgresql://karikku_app.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres`.

```powershell
npm install
Copy-Item .env.example .env.local
```

Edit `.env.local` privately:

- `DATABASE_URL`: the pooler connection string for the `karikku_app` role (see above). Restart the development server after changing it.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`: server-side credentials for product image uploads. JPEG, PNG and WebP files up to 5 MB are supported. Images upload on product save; the square picker previews the selection immediately. Removing an image clears its product link without deleting the original Cloudinary asset.
- `JWT_SECRET`: a cryptographically random secret of at least 32 characters. Generate and store it securely; never commit it.
- `SEED_ADMIN_USERNAME`: initial administrator username (defaults to `admin`).
- `SEED_ADMIN_PASSWORD`: a unique password of 8–12 characters. This limit also applies when creating users or resetting passwords.

Then initialize the administrator and run the app:

```powershell
npm run seed:admin
npm run dev
```

Open http://localhost:3000 and sign in. Configure business information in Settings, add your menu in Products, and open a business day in Day Closing before taking payments. Remove `SEED_ADMIN_PASSWORD` from the environment once the administrator is created.

`seed:admin` does not reset existing accounts or create a sample menu. `npm run seed:demo` explicitly adds the sample categories/products requested in the brief; do not run that command against a real shop database unless you want those records.

For production:

```powershell
npm run build
npm start
```

Serve production over HTTPS so secure authentication cookies work. Configure the reverse proxy to preserve the public origin. Set secrets in the deployment's environment, and arrange database backups and restore checks before use with real payments.

## Android app

`android/` is a [Capacitor](https://capacitorjs.com/docs) app that opens the running POS server in a native window. The app renders on the server (API routes, cookie sign-in), so the Android app needs that server reachable. It does not bundle a copy of the site.

Requirements: Android Studio (its bundled JDK and the Android SDK).

```powershell
# Local development: the emulator or USB phone reaches `npm run dev` through adb.
adb reverse tcp:3000 tcp:3000
npm run app:sync              # loads http://localhost:3000
npm run app:run               # build, install and launch on a device or emulator

# A real shop: point the app at the HTTPS address, then build in Android Studio.
$env:CAP_SERVER_URL = "https://pos.example.com"
npm run app:sync
npm run app:open              # Build > Generate Signed App Bundle / APK
```

Re-run `app:sync` whenever the server address or a plugin changes. Web changes need no new app build, because the app loads the live site. To change the icon or splash, edit `capacitor/make-assets.cjs` (it draws them from `public/logo.png`), then run `node capacitor/make-assets.cjs` and `npm run app:assets`.

What the app adds, in `src/components/native/native-bridge.jsx` (inactive in normal browsers):
- **Back button:** closes the open dialog, sheet, menu or drawer; otherwise goes back; on New sale, Dashboard and Sign-in it minimises the app so an unfinished sale stays in memory.
- **Printing:** receipts and Reports go to Android's print service. A thermal printer needs its maker's Android print plugin, and physical printing has not been tested yet.
- **Downloads:** CSV exports, the report CSV and backups open the share sheet (save to Files or Drive, or send).
- **Other plugins:**
  - status bar matched to the screen,
  - splash screen,
  - a light vibration when adding to the cart,
  - external links in an in-app browser,
  - the cart bar hidden while the keyboard is open.
- **No connection:** `capacitor/www/error.html` is shown when the server can't be reached.

Known limits: Google blocks its sign-in inside embedded WebViews, so connect Google Drive backups from a browser. iOS needs a Mac with Xcode (`npx cap add ios`).

## Features

- HTTP-only JWT login/logout, database-checked sessions, ADMIN/CASHIER permissions, password hashing, failed-login limits, session revocation, and last-administrator protection.
- Product search/pagination, add/edit modal, active status, inline category creation, optional variants and multiple add-ons. `/products/add` and `/products/:id/edit` open the corresponding modal through a redirect.
- POS category/search filters, product cards, cart quantities, item notes, fixed/percentage discounts, configurable payment methods, and checkout.
- Server-recalculated prices, integer-cent calculations, optional tax after discount, sequential unique invoices, immutable item/business receipt snapshots, and idempotent checkout retries.
- Sales filters, details, printing/reprinting, and administrator cancellations/refunds.
- Expenses with inline categories, filtering, pagination, editing, and confirmed soft deletion.
- Dashboard, sales/expense charts, payment breakdown, product/category/cashier reports, and net earnings labeled as Sales - Expenses.
- Single open business session, opening cash, expected cash, actual cash, difference, and preserved closed-session snapshots.
- User creation, roles, activation/deactivation, password reset, and configurable cashier permissions.
- Business/logo/receipt settings, 80mm and 58mm printing, configurable payment methods and optional GST.

## Business rules

- Payments are recorded, not processed by a payment gateway. Cash/UPI/Card/Other indicate payment already received. Refund/cancel actions record a full payment reversal; the operator must perform the actual cash or provider reversal.
- Checkout, refunds, expenses, settings, and session closing use transactions with a shared shop revision lock. Invoice allocation and sale creation commit together. Reusing a checkout request ID returns the original sale when the payload and cashier match.
- An open day is required for checkout and expenses. Expense dates match the open business date. Once a day closes, its expenses cannot be edited/deleted because that would alter reconciled cash.
- Same-session cash reversals reduce that session's cash sales. A later-session cash reversal reduces the currently open drawer while preserving the earlier closing snapshot.
- Cancelled/refunded sales remain in history and are excluded from completed-sales reports for the original sale date. Reports are sales-status summaries, not a general accounting ledger.
- Reporting dates use Asia/Kolkata. Maximum report range is 366 days. Product/category reports show up to 500 groups, with product/category revenue before bill discount and tax; payment/cashier totals include both.
- Cashiers can access sales history and printing. Products, users, settings administration, and reports are admin-only; cashier discounts, expenses, and day closing require their settings flags.
- Financial records are saved in Supabase Postgres. An unfinished cart is kept in the browser tab (session storage) for the business day, and bills put on hold are kept on that device (IndexedDB) until opened or removed; neither reaches the server before checkout. Bills taken offline also wait on that device until sent. The earlier browser-only product prototype is not automatically imported; its existing browser data is not deleted.

- Token numbers and the kitchen ticket are off by default (Settings, Checkout). Tokens restart at 1 each business date and are never reused within it.
- Each sold line keeps the cost it had at the time. Profit by product is the line's sales after its share of bill discounts and rewards, before GST, minus that cost. Lines without a saved cost are reported apart, never as profit. Costs are not sent to staff who cannot manage products.

### Offline billing

- After one online visit, the device keeps the menu and a complete copy of New sale. When the server cannot be reached, or does not answer a payment within 15 seconds, the bill is saved on the device with its own number (`OFF-KM-0001`) and token (`KM1`; the letters belong to the device).
- Bills are sent when the connection returns, while any page of the app is open. The server gives the final invoice number then, and Sales finds the bill by either number. The checkout request ID makes sure a bill is never saved twice.
- The amount charged is kept even if the menu has changed since. The bill in Sales lists what differed: price, availability, settings, or a register that was already closed.
- An offline bill belongs to the day it was sold in. If that day has been closed, its closing figures stay as they were and today's drawer is not changed.
- Rewards cannot be used offline; cashback and stamps are added when the bill is sent. Only the cashier who took a bill, or an admin, can send it. Closing the register waits for this device's bills; bills on other devices are not known until they are sent.
- Clearing the browser's or app's data before the bills are sent deletes them.

## Code map

- `supabase/migrations`: the Postgres schema (tables, constraints, indexes). The singleton `pos.settings` row stores business settings as JSON plus the invoice sequence and transaction revision; no stock tables exist.
- `src/lib`: database client (`db.js`), authentication/JWT, validation, money/date calculations, API response handling, and client requests.
- `src/services`: catalog, checkout, expenses, reports, sessions, users, settings, authentication.
- `src/app/api/[...path]/route.js`: explicitly allowlisted REST resources/methods under `/api`; every resource performs its own permission checks.
- `src/app/(dashboard)`: protected server layout and page-level role checks.
- `src/components`, `src/context`, `src/hooks`: reusable UI, feature workspaces, cart state, and data hooks.

## Verification

Production-page assessment and owner-policy blockers are recorded in
[`docs/PRODUCTION_PAGE_AUDIT.md`](docs/PRODUCTION_PAGE_AUDIT.md).
Staff can open **Your account**, **Help and setup**, and **Cookies and browser storage**
from Profile options. Sign-in help includes the existing administrator-assisted password
reset process; it does not send reset emails.

For controlled downtime, set server-only `MAINTENANCE_MODE=true` and restart every
application instance. Pages and API requests return HTTP 503 with Retry-After;
setting it back to `false` and restarting restores access. This does not cancel
requests already in flight; finish or reconcile active checkouts before maintenance.

To verify the new pages using a disposable database and local production servers:

```powershell
$env:NEXT_DIST_DIR = ".next-production-pages"
npm run build
npm run test:pages
```

The page runner reserves ports 3117–3120, generates temporary staff credentials,
tests maintenance and failure configurations, and writes screenshots under
`test-results/production-pages/`. It does not connect to the configured shop database.
The offline fallback becomes available after a successful online visit installs the
service worker. Offline billing, tokens, the kitchen ticket and product costs are checked
with `npm run test:offline` (port 3106, needs a build in `NEXT_DIST_DIR`).

```powershell
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The end-to-end runner starts its own disposable PostgreSQL cluster (`embedded-postgres`, see `scripts/test-db.mjs`) with the migrations applied, and a production Next.js server on port 3101. It creates only isolated test accounts/data, generates temporary credentials in memory, and stops the test processes afterward. It never uses your configured shop database. Initial execution can download Chromium binaries.

Current checks cover 49 unit cases and 195 API/database/browser assertions, including administrator bootstrap, authorization, inline category/product creation, product summaries/search/availability/drawer/duplicate forms, sold-out checkout protection, variant/add-on checkout, server totals, idempotent retries, invoice sequencing, receipt snapshots, refunds, reporting, dashboard periods/hourly reconciliation/recent sales/session summaries/responsive layout, closed-session protection, session revocation, and concurrent checkout/day closing. Screenshots are generated in `test-results/` (gitignored).

The browser test verifies creation of the print document. Physical thermal printing, a live shop database, deployment HTTPS/proxy settings, operational backup restoration, and real payment-provider reversals still require verification in the target environment.

## References

The app uses current App Router protected layouts and route handlers. Write transactions use [postgres.js `sql.begin`](https://github.com/porsager/postgres#transactions) and serialize on the `pos.settings` row lock. Next.js 16 renamed the middleware convention to [Proxy](https://nextjs.org/docs/app/api-reference/file-conventions/proxy); authorization here is enforced in server pages and API services rather than relying on navigation middleware.

Product availability is independent of active status. New products default to available. Sold-out products stay visible but disabled in New Sale, and checkout validates availability on the server.

Checkout supports Cash, UPI (displayed as GPay / UPI), Card and split allocations. New sales store `payments`, plus `cashReceived` and server-calculated `changeGiven` for cash. Allocations must equal the server total in paise; receipt, history, reports and day closing use applied amounts. Historical sales without a breakdown retain their original payment method, including Other; Other is unavailable for new checkout. Payment remains manually confirmed by the cashier, with no gateway charge or automatic refund integration.

Customers use server-side activity aggregation, search, filters, sorting and pagination. Lifetime orders/spending exclude cancelled and refunded sales; New This Month and Customer Sales cards cover the current India calendar month to date. Recent and full customer history preserve all invoice statuses and open the shared Sale Details drawer. Customer creation stays in Checkout with existing normalized-phone uniqueness and historical snapshots preserved.

## Workspace backup and reset

Administrators can use **Settings → Data & Backup** to create a password-encrypted `.kbackup` archive. Choose Local / External Drive, Google Drive, or Both. Folder selection uses the browser's File System Access API where available; otherwise save the browser download to the desired local or external drive. A selected folder lasts for the current browser session. Backups are manual, not scheduled.

Archives use AES-256-GCM, a randomly salted scrypt password key, gzip, and JSON table rows (format version 2) that retain IDs and timestamps. Keep the backup password separately: the app does not save it and cannot recover it. Backups include operational records, products/categories, settings and login accounts. External product-image files and environment secrets are not bundled; image URLs are retained. Google connection credentials are excluded and must be reconnected after recovery. This application backup is limited to 25 MB of row data / 50 MB of serialized data; larger databases require a database backup tool (for example Supabase's own backups or `pg_dump`). Version 1 archives from the retired MongoDB store cannot be restored.

**Reset Workspace** clears sales, expenses, customers and their balances, loyalty transactions, day sessions and cash movements. Products, categories, expense categories, settings, invoice numbering and login credentials remain. All active logins are invalidated, including other checkout tabs. Reset requires a backup from the same login made within 15 minutes, acknowledgement that the file and password are saved, the administrator password, and the exact phrase `RESET WORKSPACE`. Any ordinary workspace write after the backup makes the confirmation stale. The reset uses the same transaction lock as checkout and session closing and retains a reset audit entry. No reset runs automatically.

### Google Drive setup

1. Enable Google Drive API in your Google Cloud project and configure its OAuth consent screen. Create a **Web application** OAuth client. If the project is in testing, add your Google account as a test user; testing-mode authorizations can expire and require reconnection.
2. Add the exact callback URL to its authorized redirect URIs: `https://YOUR-POS-HOST/api/backups/google-callback` (localhost may use `http://localhost:3000/api/backups/google-callback`).
3. Configure server-only `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REDIRECT_URI` and `BACKUP_TOKEN_KEY` as shown in `.env.example`. Generate the 32-byte hexadecimal token key with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Keep it private and persistent; changing it requires reconnecting Google Drive.
4. Restart the app. Under Data & Backup, click **Connect Google Drive** and grant access. Backups create a **Karikku POS Backups** folder in that account. The `drive.file` scope limits access to app-created/selected files. If the folder is deleted or access is revoked, reconnect to create a new destination.

See Google's [web-server OAuth guide](https://developers.google.com/identity/protocols/oauth2/web-server) and [Drive upload guide](https://developers.google.com/workspace/drive/api/guides/manage-uploads). Live Drive connection/upload requires your own credentials and consent. Disconnect removes the local saved credential; you can also revoke the app in your Google account permissions.

### Verify or recover an archive

Set `BACKUP_PASSWORD` in the shell and run `node scripts/restore-backup.mjs PATH_TO_FILE.kbackup`. This verifies decryption and reports table counts without writing a database. To recover, apply the migrations to an **empty** database, explicitly set `RESTORE_DATABASE_URL` to a role that can write the `pos` schema, then add `--apply`. The script refuses a populated database, restores rows in one transaction and invalidates restored login sessions. Configure the application to use the recovered database and sign in with its saved credentials. Clear the shell's `BACKUP_PASSWORD` afterward.

Run `NEXT_DIST_DIR=.next-backup` with the build/test process (PowerShell: `$env:NEXT_DIST_DIR='.next-backup'`), then `npm run build` and `node scripts/test-backups.mjs`. The suite uses disposable databases for destructive checks and recovery, and mocks Google endpoints; it does not reset a live shop or upload to a real Google account.
