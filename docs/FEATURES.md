# Karikku POS: features

What the app does today and what could come next. Checked against the source code on 24 December 2026.

| Mark | Meaning |
|---|---|
| ✅ | Implemented: in the app now |
| 🟡 | Partly there: some of it exists, but it doesn't fully work yet |
| 💡 | Suggested: not built |

When a suggestion is finished, move it to section 1 and mark it ✅.

## 1. Implemented

### Billing (New sale)

- ✅ Menu with categories, search, a "Special" filter and quantity controls on each product
- ✅ Sizes, add-ons and item notes ("less ice")
- ✅ Bill discounts, fixed or percentage, with limits and an optional reason
- ✅ Product discounts with an end date
- ✅ Cash (with change to return), UPI, card and split payments
- ✅ UPI QR code at checkout, with tap to enlarge
- ✅ Customer lookup in the cart
- ✅ "Sell again" from an old bill
- ✅ Hold a bill and open it later, on the same device; prices and availability are rechecked when it opens
- ✅ The current cart survives a refresh or a visit to another page
- ✅ Sold-out products blocked at checkout; a retried checkout never creates a second bill

### Bills and receipts

- ✅ Sales history with search and filters
- ✅ Full refund and cancel, controlled by role
- ✅ 58 mm and 80 mm receipts, reprint, optional auto-print
- ✅ Shop logo, footer and invoice number format
- ✅ Optional GST at one rate for the whole shop

### Products

- ✅ Add and edit products, with pictures, categories, sizes and add-ons
- ✅ Available / sold out switch, and hidden products
- ✅ Mass update and mass delete

### Customers and loyalty

- ✅ Customer list, details and full purchase history
- ✅ Wallet cashback, stamp card, visit streak and birthday reward
- ✅ Manual wallet adjustment with a reason
- ✅ Refunding or cancelling a bill undoes its wallet money, cashback, stamps, visits and rewards

### Money

- ✅ Expenses with categories, several items per purchase, and "Add again"
- ✅ Cash register: opening cash, cash in/out, guided note count, difference and past days

### Dashboard and reports

- ✅ Live dashboard: insights, daily target, cash drawer, busy hours and staff
- ✅ Reports on sales, products, money and people, with comparisons
- ✅ Print reports and export them as CSV

### Staff, settings and data

- ✅ Staff accounts and custom roles with permissions
- ✅ Account lock after repeated failed sign-ins
- ✅ CSV export of sales, expenses, products and customers
- ✅ Encrypted manual backup to a drive or Google Drive, and workspace reset
- ✅ Light and dark theme

### Android app

- ✅ Animated karikku splash, Back button, printing, file sharing and an offline page

## 2. Partly there: finish these first

These promise something the app doesn't do yet, so they come before new features.

| | Item | What happens now | What to finish |
|---|---|---|---|
| 🟡 | Reward expiry | Settings hold an expiry for cashback (6 months) and stamp rewards (90 days), but nothing ever expires | Expire old balances, and warn the customer first |
| 🟡 | Member tiers | Checkout shows a tier, but nothing ever moves a customer up from Bronze | Add tier rules, or hide the tier |
| 🟡 | Offline billing | The menu is stored on the device and a sync queue is written, but nothing uses the queue. A sale needs internet | See suggestion 3 |

Code: `src/services/loyalty.js`, `src/lib/offline/sync-manager.js`.

## 3. Suggested

Effort is relative: **S** small, **M** medium, **L** large.

### Do next

| | # | Feature | Why it helps the shop | Effort |
|---|---|---|---|---|
| 💡 | 2 | **Send the bill on WhatsApp** | Saves paper, and gives customers a reason to share their number | S |
| 💡 | 3 | **Offline billing** | Keep selling when the internet drops. Needs care with invoice numbers, loyalty and sold-out items | L |
| 💡 | 4 | **Automatic daily backup** | Backups are manual today, so a missed one can mean lost records | M |
| 💡 | 5 | **Token number and kitchen ticket** | Call out orders in a rush; the juice maker sees sizes and notes | M |
| 💡 | 6 | **Cost and profit per product** | Reports show sales minus expenses, not which juice makes the most money | M |

### Counter

| | # | Feature | Why it helps the shop | Effort |
|---|---|---|---|---|
| 💡 | 7 | Partial refund | Return one drink instead of the whole bill | M |
| 💡 | 8 | Order type: counter, takeaway, delivery | See where sales come from, including Swiggy and Zomato orders | S |
| 💡 | 9 | Combos | Sell a juice and a snack at one price | M |
| 💡 | 10 | Happy hour prices | Lower prices at quiet times; product discounts have an end date but no hours | M |
| 💡 | 11 | Pay later (credit book) | Track what regulars and nearby offices owe | M |
| 💡 | 12 | Direct Bluetooth printing | Print without the Android print screen; needs testing with your printer | M |
| 💡 | 13 | Automatic UPI confirmation | The cashier confirms by eye today; needs a payment gateway, which charges fees | L |

### Customers

| | # | Feature | Why it helps the shop | Effort |
|---|---|---|---|---|
| 💡 | 14 | "Haven't visited lately" list | Find regulars who stopped coming and message them | S |
| 💡 | 15 | Birthday list for the week | Send a wish and bring them in | S |
| 💡 | 16 | Refer a friend reward | New customers through existing ones | M |
| 💡 | 17 | QR menu | Customers see today's menu and sold-out items on their phone | M |

### Owner and staff

| | # | Feature | Why it helps the shop | Effort |
|---|---|---|---|---|
| 💡 | 18 | Daily summary message | Sales, expenses and cash difference sent after closing | M |
| 💡 | 19 | Activity log | See who changed a price, a setting or a role | M |
| 💡 | 20 | Quick staff switch with a PIN | Change cashier on a shared tablet without a full sign-in | M |
| 💡 | 21 | Shifts and attendance | Hours worked, next to sales per person | M |
| 💡 | 22 | Regular expenses | Reminders for rent, electricity and wages | S |
| 💡 | 23 | Supplier list and dues | What you owe the coconut and fruit sellers | M |
| 💡 | 24 | Simple stock count | Coconuts and fruit in, used and wasted, with a low-stock alert. The app was deliberately built without stock, so decide this first | L |
| 💡 | 25 | Malayalam language | Easier for staff who prefer it | M |
| 💡 | 26 | GST report | Monthly tax totals and rates per product; only useful if you charge GST | M |
| 💡 | 27 | More than one shop | One login, separate sales and combined reports | L |

## 4. Suggested order

1. WhatsApp bills: a small job that helps every day.
2. Automatic backup.
3. Token number and kitchen ticket.
4. Cost and profit per product.
5. Offline billing, as a project of its own.
