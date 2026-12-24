# Redesign progress (DESIGN.md)

Spec: `D:\Next.js\Projects\karikku\DESIGN.md`.
Mockups: `D:\Next.js\Projects\karikku\Karikku POS redesign-project\*.dc.html`:
- `Tab*` and `Tablet*`: tablet, 1180×820 landscape.
- `Ph*` and `Phone*`: phone, 390×844.
- `Sk*`: loading skeletons.
- No prefix: desktop. For the dashboard, use the `*DashboardLive*` files.

Rules agreed with the owner (2026-12-13):
- Change styling, layout and navigation; keep logic, data and routes.
- Work one screen at a time, without asking between steps.
- Do front-end-only extras with their screen: quick cash amounts, Undo on cart remove.
- Do server-side extras as separate steps after the restyle: dashboard same-time comparisons, daily target and insights, UPI QR, keep me signed in.
- No account PIN.

Check after each step:
- `npx eslint src`
- `npx next build`
- `npm test`
- `npm run test:touch`
- `npm run test:e2e`
- Screenshots at 390, 600 (8" tablet portrait), 960/1180 (tablet landscape) and 1440.

## Steps

| # | Step | Status |
|---|---|---|
| 0 | Tokens, fonts, motion, toasts | done |
| 1 | Shell and navigation: rail, profile menu, phone bottom bar, More | done |
| 2 | Shared components: select and date sheets, filters, search, side panel, bottom sheet, confirm dialog, skeletons, empty and error states | done |
| 3 | Sign in | done |
| 4 | New sale: grid, cart and customer, payment, sale complete | done |
| 5 | Dashboard (live), using existing data | done (existing data) |
| 6 | Sales | done |
| 7 | Products and product form | done |
| 8 | Customers | done |
| 9 | Expenses and quick-add sheet | done |
| 10 | Reports | done |
| 11 | Day closing | done |
| 12 | Settings, Users and roles, Your account | done |
| 13 | Receipt, 80 and 58 mm | done |
| 14 | Server extras: same-time comparisons, daily target, insights | done |
| 15 | Server extras: UPI QR, keep me signed in | done |
| 16 | Fidelity pass against the mockups | done |
| 17 | Second fidelity sweep | done |

## Log

- **Step 0** (`src/app/globals.css`, `src/app/layout.js`, `src/components/ui/kit.js`, `src/components/ui/toasts.jsx`):
  - Tokens follow DESIGN.md §2 and §15, including its dark palette.
  - Added the sheet radius (24), shadows (pop, dialog, panel, cart, mango, ring), motion easings and keyframes, the `sk` skeleton utility and heatmap colours.
  - Inputs are 48px with 16px text and a green ring on focus; disabled primary buttons use `#AEBBB3`.
  - New font Kaushan Script (`font-script`).
  - New kit recipes: `paymentTone`, `overline`, `fieldError`, `btn("dangerText")`.
  - Toasts use the rail colour, sit bottom-centre on phone and bottom-right on wider screens, and last 4 seconds.

- **Step 1** (`src/components/layout/app-shell.js`, `src/app/globals.css`, `src/components/offline/network-status.jsx`, `src/components/pos/pos-workspace.js`, `src/components/settings/settings-page.jsx`, `scripts/test-system.mjs`):
  - Rail: New sale (mango tile), Dashboard, Sales, Products, Customers, a gap, Expenses, Reports. The active item slides between links.
  - Profile menu: Your account, Settings, Day closing, Dark theme switch, Log out.
  - Phone: no rail or top bar. A 76px bottom bar (Home, Sales, raised New sale, Products, More) and a More panel with the profile, other pages, Account links and Log out.
  - Users and roles has an interim button on Settings until step 12 adds the Settings sub-menu.
  - Checks: lint, build, unit (49), touch targets and e2e (195) pass. Screenshots at 390, 600 and 1180 px.

- **Step 2** (`src/components/ui/picker-panel.jsx`, `select.jsx`, `date-input.jsx`, `use-media.js` (new), `shared.js`, `page-state.jsx`, `kit.js`, `src/components/modal.js`, `src/app/globals.css`, `src/components/pos/pos-workspace.js`, `scripts/test-system.mjs`):
  - Select and date pickers open as a bottom sheet on phone (scrim, handle, title, close, 52px rows) and as a popover elsewhere. The selected option has a green tint and a tick; the open field has a green border and a turned chevron.
  - Modal: centred dialog (radius 20) on tablet and desktop, bottom sheet on phone; drawer is a 460px side panel; new `alert` variant for confirm dialogs (`role="alertdialog"`, icon tile, Cancel next to the red action). Footer is white with 48px buttons.
  - `ConfirmModal` uses the alert variant; the Clear cart confirm now reads "Clear the cart?" / "Clear" (test updated).
  - `EmptyState` has an icon tile; new `ErrorBanner` (danger tint, Try again); `Notice` shows its spinner only after 300ms. `useDelayed` hook for the same rule on skeletons, applied per screen.
  - Left for the screen steps: filter panels and chips, search with live results, the date-range popover with presets, and converting ad-hoc confirm modals (Settings discard and reset, product bulk delete, workspace reset) to `ConfirmModal`.
  - Checks: lint, build, unit (49), touch, pickers (17) and e2e (195) pass.

- **Step 3** (`src/app/login/page.js`, `src/components/ui/kit.js`, `src/proxy.js`, `src/lib/navigation.js`, `src/app/(dashboard)/layout.js`, `scripts/test-production-pages.mjs`):
  - Sign in follows TabSignIn and PhSignIn: rail panel with logo, "Counter POS" chip and "Fresh juice in. Clean books out." on tablet; a rounded rail hero on phone with the Sign in button pinned low. 52px fields, Show password button, 56px Sign in, error shakes.
  - Form labels across the app use ink instead of muted text.
  - "Keep me signed in" is not shown yet: it needs the server change in step 15.
  - Fixed an existing bug: unknown paths such as the removed /help returned 200 for signed-in users because the loading screen streamed first. The dashboard layout now 404s any path whose first segment is not a workspace page (the proxy passes the raw path in `x-request-path`).
  - Two page-test strings were stale and now match the sign-in page.
  - Checks: lint, build, e2e (195) and production pages (36) pass. `test:pages` needs `NEXT_DIST_DIR=.next-production-pages npx next build` first.
- **Step 4** (done):
  - Menu (`product-browser.js`): 44–48px search, pill categories ("All"), cards with a 4:3 photo, count badge, name, category and Outfit price.
  - Cart (`cart-panel.js`, `cart-item.js`): floating 370px card on lg+ (`.app-page` gets the right padding, no 1360 cap on New sale). The count chip, line rows with a bordered stepper and "₹x each", Add note / Remove (Remove shows an Undo toast), Outfit total, and "Charge ₹x" (tests now match `/^Charge/`).
  - Phone: visible h1 "New sale", green "View cart" bar with mango count, cart sheet radius 24.
  - Next: payment dialog (TabletPayCash/Split/Success, PhonePayCash/UPI/Success) with quick cash amounts, and loyalty (PhoneLoyalty).
  - Payment dialog (`payment-modal.js`, `checkout-payment.js`, `loyalty-panel.js`, `customer-picker.js`): title "Payment", 880px two-column dialog (300px left: dark "Amount due" card with breakdown, customer, loyalty; right: Cash / GPay / Card / Split tiles, 64px "Cash received", quick amounts Exact + next 50/100/500 + ₹2,000, "Change to return"). Split is a tile with `role="switch"`. Phone: bottom sheet ordered amount → payment → customer → loyalty. "Complete sale · ₹x".
  - Customer picker: phone first, icons, suggestion rows with initials, highlighted digits and "Use".
  - Sale complete (`sales/receipt.js`, `modal.js` gets `hideHeader`): full screen with tick, "Sale complete", amount and method, Give back, invoice and customer, rewards earned from `loyaltySummary`, the animated receipt beside it on tablet; "Print receipt" + "New sale".
  - Test strings updated: dialog "Payment", "Complete sale", "Cash received", "Print receipt", "Sale complete", "New sale", "Select customer", "Wallet balance"; card photo inset, cart bar text and loyalty column width.
  - Checks for step 4: unit (49), touch, pickers (17), mobile cart, loyalty checkout, product receipt, settings and production pages (36) pass.
- **Step 5** (`dashboard-header.js`, `dashboard-cards.js`, `dashboard-workspace.js`, `dashboard-charts.js`, `scripts/test-system.mjs`):
  - Header: 24/26/30 title with a pulsing "Live" pill on Today, sentence-case actions, segmented period control.
  - Four main KPI cards (icon tile, 30px Outfit figure, ▲/▼ % chip, comparison label and previous value) and four compact cards, as in TabDashboardLive. Cards replace the old ruled `stat-band` rows. Errors use `ErrorBanner`.
  - Card titles in sentence case ("Recent sales", "Top products", "Payment methods"…).
  - Not yet (needs server, step 14): same-time-of-day comparison switch, items sold / refunds / new customers / wallet KPIs, insights row, daily target ring, cash drawer card.
  - Checks for steps 4 and 5: lint, build, e2e (195) and touch pass.

### Step 6: Sales (done, 2026-12-13)
- `sales-history.js`: "Sales history" heading with a bill count, four stat cards (two on phone, below the filters, as in PhSales), a search field, a Date range select (From and To appear only for "Custom range"), and a Filters button with a count badge that opens payment, status and cashier filters.
- Phone: period pills, list rows (pay tile, customer, invoice and time, amount, chip, more button). The New sale button is hidden; the bottom bar has it.
- Tablet and desktop: table with Invoice, Date and time, Customer, Items (xl only), Payment chip, Amount, Status ("Paid") and Actions. Empty state and error banner, with a skeleton that appears after a delay.
- `sale-drawer-content.js`: status chip, details grid, items card with quantity tiles, Outfit total, and 48px actions.
- `kit.js` stat recipes: 22/24px figure, 12px label.
- Tests: test-system heading "Sales history"; test-pickers chooses "Custom range" before opening From date.
- Checks for step 6: lint, build, e2e (195), pickers (17) and touch pass.

### Step 7: Products (2026-12-13)
- `products-workspace.js`: the stat cards are gone; the heading lead reads "N items · M categories (· K inactive)". Toolbar has search plus category, status and availability selects, and "Clear" when a filter is on. On phone: search, a Filters button (status and availability) and category pills.
- Bulk bar ("N selected", Clear selection, Mass Update, Mass Delete) shows only when rows are ticked. Bulk delete uses the alert dialog with a trash icon, and Cancel has focus.
- Table: checkbox, Product (thumb, name, Special/Inactive chips, sizes note), Category, Price, Available (44×26 switch, `.product-availability` hook kept), more button. Phone rows: thumb, name and category, price, switch, more.
- Empty state uses `EmptyState` with "Clear filters"; errors use `ErrorBanner`; the skeleton shows after a delay.
- Editor: "New product" / "Edit product", full screen on phone, "Base price (₹)" with a decimal keypad, a switch card (Available now, Special item, Active), Sizes and Add-ons cards with a dashed add button, and "Save product". Categories: "Add category" button opens "New category" with "Create category".
- Menu and drawer use sentence case ("View product", "Edit product", "Duplicate product", "Mark sold out"). The drawer has a header row with photo, name, category and price.
- `PageHeading`: on phone the actions sit beside the title (PhProducts).
- Tests updated in test-system for the new labels.
- Checks for step 7: lint, build, e2e (195), touch, pickers (17), product-receipt, settings, mobile-cart and pages pass.

### Step 8: Customers (done, 2026-12-13)
- `customers-workspace.js`:
  - Lead "Buyers, their visits and rewards".
  - Four stat cards: Customers, Returning, New this month, Customer sales. Phone shows two, below the type pills.
  - Toolbar: search plus type, last-purchase and sort selects in sentence case, with "Clear" when filtered. Phone: a Filters button for last purchase and sort, and pills for All / Returning / New.
  - Table columns: Customer (initials avatar, New/Returning), Phone, Visits, Spent, Wallet (`loyalty.walletBalance`), Last purchase (xl only), more button. Phone rows: avatar, name, "phone · N visits", spent, "Wallet ₹x".
  - Empty state, error banner and a skeleton that appears after a delay.
- `customer-details.js` (PhoneLoyalty): header with avatar and chip, dark wallet card (Outfit 40), stamp card with five 44px stamps and a "Reward ready" chip, stats grid, and a recent purchases card. Purchase rows show a status chip only for cancelled or refunded sales.
- `record-pagination.js`: uses the shared pager recipe; the page-size select is hidden on phone.
- Not done (no server data): "Add customer" (customers are created at checkout), visit streak, birthday reward, "Reward ready" filter, "Wallet balances" total. These belong with step 14 server extras.
- Checks for step 8: lint, build, e2e (195), touch, pickers (17), loyalty-checkout (52) and pages (36) pass.

### Step 9: Expenses (done, 2026-12-13)
- `expenses-workspace.js`:
  - Header shows the date range ("1–13 Dec 2026"), a segmented period control (Today, Yesterday, This week, This month, Custom) and "Add expense". Phone: an "Add" button and period pills under the title.
  - Stat cards: Total spent, Entries (with average), Biggest (top category with share), Paid in cash. Phone: a dark summary card ("Spent this month", total, entries · Cash · UPI).
  - Toolbar: search ("Search expenses"), category, payment and "Added by" selects, and "Clear". Phone: a Filters button with a count opens a sheet with "Show expenses".
  - Table: Date (with time recorded), Description (with note), Category chip, Payment chip in the payment colours, Added by (xl only), Amount, more button. Phone rows: payment tile, description, "date · category", amount, payment chip.
  - Empty state, error banner and a skeleton that appears after a delay. The "Expense Records" heading is kept, sr-only.
  - Delete uses `ConfirmModal` ("Delete this expense?").
  - The insights section (spending by day, by category, by payment) moved below the records and is hidden on phone.
- Add/edit form follows PhoneExpenseSheet: large amount field (60px, Outfit 28), category chips plus "New category", "Paid by" chips, "What was it for?", Date and an optional Note, "Save expense" / "Save changes" (flex-2).
- Details drawer: dark amount card and a list of fields. Footer has "Delete expense" (danger text) and "Edit expense".
- `kit.segment` is now `min-h-11` (44px) everywhere.
- Tests: test-expenses-ui (category chip, sentence-case labels, alertdialog for delete) and test-system labels updated. The expenses UI test needs `NEXT_DIST_DIR=.cache/expenses-build npx next build` first.
- Checks for step 9: lint, build, unit (49), e2e (195), touch, pickers (17), expenses UI and pages (36) pass.

### Step 10: Reports (done, 2026-12-13)
- `reports-analytics.js`:
  - Header: "Reports" with the date range and IST as the lead. Actions: Period select ("Period"), Print, Export (primary). Phone: icon-only Print and Export beside the title, and period pills (Today … Last month, Custom).
  - From/To and "Apply" show only for Custom; the range error stays.
  - KPIs: four `.report-kpi` stat cards: Gross sales (bills), Expenses, Net profit (red when negative), Average bill (discount note). They replace the six-tile `on-mast` band.
  - Cards are white `rounded-card` with `overflow-hidden`, so chart tooltips can't widen the phone page. Titles are Outfit 18 in sentence case: Sales vs expenses (expenses now mango `chart-2`, as in TabReports), Payment methods, Sales by hour/day, Top products (rank chips), By category, Expenses by category, Product sales, Cashiers, Highlights (tiles).
  - Errors use `ErrorBanner`; the skeleton appears after a delay.
- Tests: test-reports-ui labels updated ("Export", "Apply", "View all 12 products", "Show first 10", KPI order). The mobile overflow failure now names the offending elements. The test needs `NEXT_DIST_DIR=.cache/reports-build npx next build` first. test-system heading is "Reports".
- Not done: per-period comparisons (step 14).
- Checks for step 10: lint, build, e2e (195), touch, reports UI and pages (36) pass.

### Step 11: Day closing (done, 2026-12-13)
- `day-closing-workspace.js`: the title is "Day closing". The lead changes with state: "Open the counter with the cash in the drawer" or "Count the drawer and close the day". A "Day open" chip shows only while a day is open; the open card has its own "No day open" chip. Errors use `ErrorBanner`, and a skeleton appears after a delay. The success modal is "Day closed successfully".
- `day-session-summary.js`:
  - New `DaySteps`: a 4-step Open / Sell / Count / Close row (30px circles; done steps show a check; notes on xl only), as in TabDayClosing.
  - `SessionMetrics` is now five white stat cards instead of the `on-mast` band. On phone, Total sales spans both columns, and "Expected drawer" is green.
  - Payment summary, Drawer activity (in and out amounts in green and red) and the money rows use sentence case and soft rules.
- `day-session-opening.js`, following PhDayClosing: "No day open" chip, "Open today’s counter", "Count the drawer and enter the cash to start.", the step row, then the opening cash input (60px, Outfit 26, 2px green border with a ring) and "Open day" (56px). The last session's figures and "Use ₹X" sit in a grey side panel. The adjustment-reason logic is unchanged.
- `day-session-closing.js`: `DaySteps` replaces the 3-step list (review is Sell, then Count, then Close). The denomination counter sits in a grey panel with centred inputs and an Outfit total. Large figure inputs for the counted cash and cash removed. Sentence-case labels ("Continue to cash count", "Counting method", "Reason for difference", "Confirm & close day", …).
- `day-session-history.js`:
  - "Recent sessions" is a full-bleed card.
  - Search (with icon) sits first on phone and tablet.
  - Table: Session / Opened / Closed / Opening cash / Expected / Counted / Difference / Status / View. The difference shows red when short and amber when over.
  - Phone: list rows with a wallet tile (hidden under 420px), "Session #N", "date · open–close times", the difference, a status chip and View.
  - Empty state and error banner, plus a skeleton after a delay.
  - The scroll wrapper is `relative`, so the sr-only "Action" header can't widen the page.
  - "Session details" modal headings use sentence case.
- `day-session-movement.js`: "Add cash movement" now has a description, a large amount field and "Record movement".
- `eslint.config.mjs` now ignores `.cache/**` and native `build` folders, because generated test builds were failing `npm run lint`.
- Tests updated: test-day-closing (sentence-case labels, "Open today’s counter", "Open day", "Needs review"), test-pickers (movement modal labels), test-system heading "Day closing".
- Checks for step 11: lint, build, unit (49), e2e (195), day-closing (59), touch, pickers (17) and pages (36) pass.

### Step 12: Settings, Users and roles, Your account (done, 2026-12-13)
- Settings follows TabSettings and PhSettings:
  - Header: "Settings", "Billing, checkout, payments, rewards and staff". On tablet and desktop it also has "Unsaved changes", "Discard changes" and "Save changes".
  - Tablet and desktop: a 230px sub-menu card (`nav "Settings sections"`) with Invoice and receipt, Checkout, Payments, Discounts, Loyalty and rewards, Users and roles (a link to `/users`), Printing, and Data and backup. The active item is green-tint, and search sits above the menu.
  - Phone: search, then grouped list rows (Billing / Shop / Data) with an icon tile, a live summary (next invoice · paper width, customer prompt · split payment, payment methods, programs on, auto print) and a chevron. A row opens the section with a back button ("All settings"). While there are unsaved changes, Discard and Save sit in a bar above the bottom navigation.
  - The open section stays mounted (hidden) under the phone list. Rotating or resizing no longer drops a half-filled form; this fixed a real loss of the verified-backup state.
  - `/settings?section=<key>` opens a section, so the sub-menu works from other pages.
  - The interim "Users and roles" header button and the overview strip are removed.
- `settings.css` is rewritten on `--k-*` tokens:
  - Sections are white cards with Outfit 18 titles, and toggle rows use 52×32 switches.
  - The invoice preview is a dashed panel showing the next number in Outfit 22.
  - Loyalty program cards and the danger cards are restyled.
  - `backup-settings.css` uses the same tokens.
- Discard, leave and reset now use `ConfirmModal`: "Discard changes?" with "Discard", and "Reset settings to defaults?" with "Load defaults".
- Labels are in sentence case: Invoice prefix, Invoice format, Receipt size, Preview receipt, Test print, Loyalty program, Create backup, Reset workspace, Confirm reset, and so on.
- `settings/settings-nav.jsx` holds the section list, the groups and `SettingsNavLinks`, which `/users` reuses.
- Users and roles:
  - "Users and roles", with the counts as the lead ("3 users · 2 active · 1 admin").
  - The settings sub-menu on the left, with a "Staff accounts" card and "Add user".
  - Search plus role, status and sort selects in a grid, and "Clear".
  - Table: Name (initials avatar, @username, "You" chip), Role chip, Status dot, Last active, and an actions menu (Edit user, Reset password, Deactivate user).
  - Phone: back to Settings, "Add", and list rows with the same menu (before, phone only had Edit).
  - Sentence-case modals: Add user, Edit user, Reset password, Create user, Update password. The stat cards are removed.
- Your account: a profile card (initials avatar, name, @username, role chip), a details list, a "Users and roles" link row for admins and a password help card.
- `Pagination` takes `className`, and hides "(N records)" on phone so the pager stays on one line.
- Tests updated: test-settings (labels, `alertdialog`, nav "Settings sections"), test-backups, test-product-receipt, test-pickers, and test-system (heading "Users and roles").
- Checks for step 12: lint, build, unit (49), e2e (195), settings (67), backups (46), product-receipt, pickers (17), touch and pages (36) pass.

### Step 13: Receipt, 80 mm and 58 mm (done, 2026-12-13)
- `sales/receipt.js` `Receipt` is rebuilt to DESIGN.md 11 and `Receipt.dc.html`. Pure black on white in both themes. Base text is 12.5px at 80 mm and 10.5px at 58 mm, and every size is in `em`, so 58 mm scales down as a whole. Order:
  1. A 5 mm printer mark (removed 2026-12-24: it looked like a hole above the logo).
  2. Logo (62%; 72% at 58 mm), address, "Ph 95265 32437".
  3. A thick rule, then "BILL NO." with the number.
  4. A Date / Cashier / Customer / Phone grid (customer only when one is added).
  5. The items table, between thick rules: Item · Qty · Price · Amount, with no ₹ sign. Add-on and note lines sit under each item.
  6. "Total Qty: N" and "Sub Total", then Discount (always shown), rewards discount and GST when present.
  7. The black TOTAL bar.
  8. "Paid by" (split rows indented), Cash received, Change returned.
- The "YOUR REWARDS" box (only with a customer and loyalty on) shows:
  - cashback earned and wallet used;
  - "FREE DRINK ON NEXT VISIT" when the stamp reward unlocks, and other unlocked rewards.
  - Wallet balance, "Stamps n/N ●●●●●" and "Visit streak n of N" show only when the sale summary carries `walletBalance`, `stampCount`/`stampRequired` and `visitCount`/`visitRequired`. Adding those to the server summary is part of step 14; until then the box shows "Stamps earned".
- Footer: "Thank you!" in Kaushan Script, "Visit again · Stay fresh", a dashed rule, then a footer line. A custom footer from Settings is printed as is. Otherwise: "Keep this bill for exchanges and rewards", or for a walk-in with loyalty on, "Share your phone number next time to earn rewards". The 10 mm cut space and end mark are unchanged.
- Printing:
  - The mark, the TOTAL bar, the stamps and the reward band use `print-color-adjust: exact`, so they print even with background graphics off.
  - `receipt-print.js` keeps white text on `.receipt-invert`, and copies the app's `<html>` font classes into the print frame, so Inter and Kaushan Script print (checked in the print-safe screenshot).
- Hooks kept: `.receipt`, `.receipt-brand`, `.receipt-columns` (2px top rule), `.receipt-item`, `.receipt-total.grand` (3px bottom border), `.receipt-cut-space`, `.receipt-end-mark` and `.sale-payment-breakdown`.
- `PaymentBreakdown` is no longer used on the receipt; the sale details and drawer still use it.
- test-product-receipt updated: date row, phone format, "Paid by", and the printer mark (not the logo) at the sheet top.
- Checks for step 13: lint, build, unit (49), e2e (195), product-receipt (3 suites), settings (67), loyalty checkout (52), touch and pages (36) pass. Sample receipts were rendered at 80 mm and 58 mm, with and without loyalty.

### Step 14: Server extras (done, 2026-12-13)
- Reports API (`services/reports.js`):
  - `until=<minutes>` cuts a single-day range at that time of day (IST), for same-time comparisons.
  - Every summary now carries `itemsSold`, `walletUsed` (sum of `loyalty_summary.walletRedeemed`), `refunds`/`refundCount` (refunds issued in range, by `status_changed_at`) and `newCustomers`.
  - `view=summary` also returns `hourly` and `products`, for the comparison chart and per-product change.
  - `/dashboard` adds `dailyTarget`, `busyHours` (weekday × hour average over the four weeks before the range) and `usualClose` (median closing time of the last 14 closed days).
  - Recent sales include `customerName`.
- New setting `dailyTarget` (whole rupees, optional; `validation.js`, `settings-config.js`). The dashboard's Edit dialog saves it by sending the current settings back with only the target changed.
- Dashboard rebuilt to `TabDashboardLive`:
  - "vs Yesterday / vs Last <weekday> / vs Last month · Same time of day" (Today only; short labels on phone).
  - Four main KPIs (Today's sales, Orders, Average bill, Net profit), with change chips and "(₹x yesterday by 4:31 pm)".
  - Six compact KPIs: Items sold, Expenses, Discounts, Refunds, New customers, Wallet used.
  - Insights: best hour so far, the product most up against the comparison day, and the usual peak for this weekday ("Busy time coming").
  - "Today vs yesterday" running-total chart (Sales/Orders), today solid and the comparison dashed, with "At 4:31 pm: ₹x ahead of yesterday". Other periods keep the sales and expenses chart.
  - Daily target (progress bar, amount to go, time left, projected total at current pace) and the Cash drawer (opening cash, + cash sales, − cash expenses, expected in drawer, "Count and close day"). `DayClosingCard` is removed.
  - Top products with % change, Payment split, a Busy hours heatmap (heat tokens), Recent sales with the customer name, Staff today, and Expenses.
  - Hooks kept: `.dash-primary-grid` with four `.dash-stat` cards; "Total sales" for non-today periods.
- Customers:
  - `POST /api/customers` (admins): name, phone and an optional birthday; a duplicate phone returns 409. "Add customer" button and dialog.
  - "Reward ready" filter (stamp reward waiting, or wallet balance at or above the minimum redemption), and a "Wallet balances" total replacing "Customer sales".
  - The customer panel uses the configured stamp-card size and adds a Visit streak card (count of N, deadline, reward) and a Birthday reward card (ready / used this year / saved date).
- Reports: the four KPIs show a change chip against the same number of days just before ("vs day before" / "vs previous N days").
- Receipt: the loyalty summary snapshot now stores `walletBalance`, `stampCount`/`stampRequired` and `visitCount`/`visitRequired`/`visitDeadline`, so the receipt's YOUR REWARDS box and the sale-complete screen show them.
- Tests:
  - test-system adds checks for adding a customer, duplicate phones, program progress, the reward filter, the wallet total and the new dashboard fields. They run at the end, because the new customer changes the directory counts.
  - test-loyalty-checkout checks the new summary fields.
  - test-root-error's fixture list is updated for files moved in earlier steps.
- Checks for step 14: lint, build, unit (49), e2e (200), reports UI, product-receipt (3 suites), loyalty checkout (53), settings (67), day closing (59), backups (46), pickers (17), mobile cart, root error, touch and pages (36) pass. Not rerun: expenses UI (expenses untouched).

### Step 15: UPI QR and "Keep me signed in" (done, 2026-12-13)
- UPI QR:
  - `src/lib/qr.js` is a small QR encoder written for this app: byte mode, error correction level M, versions 1–40, mask chosen by the standard penalty score. Installing a QR package was not allowed in this session, so no dependency was added.
  - `upiLink()` builds `upi://pay?pa=…&pn=…&am=…&cu=INR` (shop name from Settings, amount to two decimals).
  - Checkout, UPI selected: a 200px QR (184px on phone) with an amber waiting ring, "Scan with any UPI app", "Pay to <UPI ID>", the amount, a "Waiting for payment" pill and "Check the payment shows in your UPI app before you confirm." The ring and dot pulse by opacity only (1.6s) and stop with reduced motion. Payment is not detected automatically; the cashier still confirms with Complete sale.
  - Without a UPI ID, the panel shows the amount and points to Settings › Payments. Split payments are unchanged.
  - Tap to enlarge: the checkout QR is a button ("Tap to enlarge"). It opens a white card over the dimmed checkout, the same in both themes: amount, shop name, a QR up to 440px (sized to fit the screen), the UPI ID and "Scan with GPay, PhonePe, Paytm or any UPI app". It closes with the round × button, a tap outside or Escape, and returns to checkout. React passes `cancel` and `click` up its component tree, so the enlarged view stops both events; otherwise Escape would also close checkout.
  - `tests/qr.test.mjs` checks the encoder against published values: the "HELLO WORLD" 1-M error codewords, format strings for masks 0, 5 and 7, the version-7 information string, alignment positions and the level-M byte capacities for versions 1–10. It then reads symbols back (format, unmasking, codeword order, block error check, text) for several lengths and all eight masks. No camera or decoder library was available, so a scan with a real UPI app is still to be done.
- Keep me signed in:
  - The sign-in form has a "Keep me signed in" checkbox. Ticked: a 30-day token and a 30-day cookie. Unticked: a 12-hour token in a cookie that also ends when the browser closes (before, every session was a 12-hour persistent cookie).
  - Signing out still revokes both kinds through `token_version`, as does deactivating the user.
- Tests: test-system checks both cookie kinds and rejects a non-boolean `remember`; test-settings checks the QR and waiting state. test-product-receipt now waits for the login page to finish loading before writing the print preview into it; the old timing let late hydration overwrite the receipt.
- Checks for step 15: lint, build, unit (52), e2e (203), settings (68), loyalty checkout (53), product-receipt (3 suites), mobile cart, pickers (17), touch and pages (36) pass.

### Step 16: Fidelity pass against the mockups (done, 2026-12-13)
Every artboard was rendered at its canvas size and compared with the app at 1180×820, 390×844 and 1440 px.
- Whole app:
  - Rail, phone bottom bar, More panel and profile menu use the mockup icons (`src/components/ui/nav-icons.js`). More is ☰.
  - `tabular-nums` is no longer on `body`. Inter's tabular set also widened hyphens ("Walk - in", "13 - day", "dd - mm - yyyy"). Money keeps it through `figure`, `tabular-nums` classes and right-aligned table cells.
  - Products without a photo get one of six tints (DESIGN.md 2.3) picked from the name, with the cup icon (`photoTint`, `--k-photo-1…6`, muted in dark).
  - Toolbar search and selects are 44px with 14px text from tablet up (`toolbarControl`); phones keep 48px and 16px. Selects use normal weight.
  - Row ⋯ buttons are a 36px bordered box inside a 44px tap area on tablet and desktop (`moreBtn`).
  - List pages: 16px between sections; the lead line is 13px on phone and 14px from tablet.
  - Phone numbers read "98470 12345" (`formatPhone`) in customer and sales lists, the customer page and the sale panel.
  - Filters buttons use the funnel icon.
- New sale: "Clear" in red (its accessible name is still "Clear cart"). The discount sits behind "Total · Add discount" until used, and Subtotal shows only with a discount or GST. Menu cards and cart lines show whole rupees as "₹80" (`formatPrice`), as both New sale mockups do; totals, Charge and every other amount keep two decimals (DESIGN.md 14).
- Payment: the dialog body is on the ground colour with white cards, quick amounts share the row equally and Back to cart sits on the left.
- Sales: dates read "Today, 10:58 pm", "Yesterday, …" or "12 Dec, …" (`saleDay`).
- Dashboard (TabDashboardLive, PhDashboardLive, DashboardLive):
  - Header: title, a "Live · updated just now" badge and refresh, then the line "Sunday, 13 Dec 2026 · compared at the same time of day", then the period and comparison controls on one row. New sale and Add expense show on desktop only. Today refreshes every minute while the page is visible.
  - Main KPIs have sparklines (running totals since opening, the comparison dashed). Net profit has none: expenses have no time of day, so its curve would be invented.
  - Small KPIs put the change chip beside the value. Change chips are pills with arrows everywhere, including top products.
  - Insights use the lightbulb tile. Daily target is a ring (it sweeps in and turns mango when reached) with "On pace to reach ₹X".
  - Payment split: donut on the left, legend on the right sorted by amount, UPI blue / Cash mango / Card green to match the chips, and "UPI share is up N points vs …" from the comparison day.
  - New cards for today: Live sales (newest bill highlighted, time ago, payment chip) and Customers and loyalty (new, returning, cashback given, wallet used, bills with a customer, stamp cards completed, free drinks redeemed). Staff today spans the full width. The today-only Expenses card is gone (Expenses is a KPI and part of Cash drawer); other periods keep it, with Recent sales.
  - Phone follows the DESIGN.md 9 order: KPIs, target, chart, insights, top products, payment split, cash drawer, live sales, loyalty, busy hours, staff. Its KPI block is today's sales across the top, then orders, average bill, net profit and items sold two by two, as in PhDashboardLive.
  - Server: the extras summary adds `cashbackGiven`, `customerBills`, `returningCustomers` (bought in the range, first seen before it), `stampCardsCompleted` and `freeDrinksRedeemed` from `loyalty_summary`. `view=summary` also returns `payments`.
- Settings: switch rows no longer print "Enabled" or "Disabled", or rules between rows; the switch shows the state.
- Left as they are on purpose: the customer fields stay in the payment step (moving them into the cart changes the checkout flow); payment tiles keep "GPay / UPI"; screens keep features the mockups leave out (pagination, extra filters, report tables).
- Tests: test-system waits for "Live sales" on the Today dashboard, opens "Add discount" before typing a discount and expects "91234 56780" on the customer page. test-mobile-cart also opens "Add discount".
- Checks for step 16: lint, build, unit (52), e2e (203), touch, mobile cart, settings (70), pickers (17), loyalty checkout (53), product-receipt, reports, day closing (59), expenses, backups (46), root error and pages (36) pass.

### Step 17: Second fidelity sweep (done, 2026-12-14)
- Settings (TabSettings, Settings, PhSettings): mockup icons for each section (users get the shield), the search and an overview line ("Invoice … · N payment methods · M loyalty programs") above the layout, the invoice preview on one line, descriptions under the receipt switches with rules between rows, Footer message and Paper width (58 mm / 80 mm) at the bottom of Receipt, 44px / 14px text fields on tablet, uppercase group headings on phone and "80 mm" with a space.
- Users and roles: a Roles and permissions card (Admin, Cashier, with counts) replaces the hint, two-letter initials for one-word names ("AD"), and the bordered more button. Staff today on the dashboard uses the same initials.
- Reports: payment colours match the dashboard (Cash mango, UPI blue, Card green).
- Day closing: Recent sessions filters have no labels above them: "From date" and "To date" pickers with the calendar icon on the left, then status and search, as in DayClosing. `DateInput` takes a `placeholder` for this and uses the 44px / 14px toolbar size on tablet.
- Products and Customers on phone: the header button reads "Add". Product rows stack the price (whole rupees) over the availability switch so names are not cut. The customer stats on phone are Customers and Wallet balances.
- Expenses on phone: the period chips start with This month, then This week, Today, Yesterday and Custom.
- Sale complete: "paid in cash" / "by GPay / UPI", rewards named as in the mockup ("Wallet is now ₹…", "Free drink unlocked", "Visit streak 2 of 3"), an uppercase rewards heading and New sale without the plus. The thermal-printer receipt preview was removed (2026-12-14), as in the mockup; Print receipt still prints the hidden receipt.
- Tests: test-product-receipt and test-pickers find the receipt width by its "Paper width" label (the options now read "58 mm" / "80 mm").
- Checks for step 17: lint, build, unit (52), e2e (203), touch, settings (70), product-receipt, mobile cart, pickers (17), loyalty checkout (53), day closing (59), expenses and reports pass.
- Customer in the cart (asked for on 2026-12-14): Name and Phone sit side by side at the top of the cart (tablet panel and phone sheet), with the same saved-customer suggestions. The payment dialog no longer has customer fields; it shows the customer under Amount due, and the rewards panel's "Select customer" goes back to the cart's phone field. Charge checks the details first: a required customer, or a half-filled one, shows the message under the fields instead of opening payment. The "Never" setting hides the fields.
- Tests for the cart customer: test-system fills the customer before Charge and checks the payment dialog shows it (204 assertions), test-settings expects Charge to stop for a required customer, and test-loyalty-checkout picks customers in the cart, then charges. Loyalty (53), settings (70), mobile cart, touch and e2e pass.
