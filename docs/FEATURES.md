# Karikku POS: features

What the app does today and what could come next. Checked against the source code on 25 December 2026.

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
- ✅ Happy hour prices: lower prices on chosen days and times, for everything or some categories (off until turned on in Settings, Discounts)
- ✅ Combos: several products sold together at one price
- ✅ Order type, from names the shop types itself, like Counter, Takeaway or Swiggy (off until turned on in Settings, Order type and charges)
- ✅ Advance orders for a later day: customer, note, advance payments, a printed slip, a list of what is due, and billing the rest on collection
- ✅ Orders page: every order that is not finished in one place, with a filter for tables, counter and advance orders. Table orders and calls, pay-later counter orders, and with the kitchen screen on, paid orders still being made
- ✅ QR menu: a QR code for each table. Customers scan it, see the menu and send an order with the table's name from their phone; the codes come as cards with the logo and table name, to download; staff accept it on the Orders page, the kitchen gets it, and one bill covers the table's orders, paid at the counter (off until turned on in Settings, QR menu and tables). Bill discounts and rewards can't be used on these bills yet
- ✅ Table orders paid before or after serving, as the shop chooses. When paid first, staff can mark an order served only after its bill is paid, and it stays on the Orders page until then (Settings, QR menu and tables)
- ✅ A customer can cancel their own table order until staff accept it
- ✅ "Call staff" and "Bring the bill" buttons on the QR menu, shown on the Orders page with a sound and a phone notification (off until turned on in Settings, QR menu and tables)
- ✅ Move a table's orders to another table, or join two tables for one bill
- ✅ Split a bill between friends: each pays for their own items, in New sale and on a table's bill
- ✅ Packing and delivery charge, for each bill or each item, added by itself for the order types you choose; the cashier can take it off (Settings, Order type and charges)
- ✅ Closing time reminder: from the time the owner sets, a button stays on every staff screen until the cash register is closed, and opens the Cash register page. Also for a day left open from before (off until turned on in Settings, Notifications)
- ✅ Phone notification for a new table order in the Android app, also when it is closed; a tap opens the Orders page (needs Firebase set up, and app version 1.2). A phone without a connection gets it when it is back, up to four hours later, and it also shows with the app open
- ✅ Cash (with quick note buttons and change to return), UPI, card and split payments
- ✅ UPI QR code at checkout, with tap to enlarge
- ✅ Customer lookup in the cart
- ✅ "Sell again" from an old bill
- ✅ Hold a bill and open it later, on the same device; prices and availability are rechecked when it opens
- ✅ Counter customers can pay before or after serving (Settings, Checkout): "Send to kitchen, pay later" gives the order its token at once, and it waits under Not paid on every device until the payment is taken or it is cancelled. Needs a connection. One bill per order
- ✅ The current cart survives a refresh or a visit to another page
- ✅ Token numbers, from 1 every business day, after payment and on the receipt (off until turned on in Settings, Tokens and kitchen)
- ✅ Offline billing: New sale opens and bills without a connection, and sends the bills when it returns. Rewards can't be used offline
- ✅ Weak signal: the app says when the server is not answering, keeps trying by itself, saves the bill on the device after a few seconds, and opens New sale from its saved copy. Product photos are small and kept on the device, and the menu is only downloaded again when it changed
- ✅ Sold-out products blocked at checkout; a retried checkout never creates a second bill

### Bills and receipts

- ✅ Sales history with search and filters
- ✅ Full refund and cancel, controlled by role
- ✅ Partial refund: return some items; the bill keeps the rest with its share of the discount and GST
- ✅ 58 mm and 80 mm receipts, reprint, optional auto-print
- ✅ Kitchen ticket with sizes, add-ons and notes and no prices, printed by itself or on request (off until turned on in Settings, Tokens and kitchen)
- ✅ Kitchen screen: new orders on a second tablet, with a sound, waiting time and a Ready button (off until turned on in Settings, Extra screens)
- ✅ "Order ready" screen: token numbers being made and ready to collect, for a TV or tablet (needs tokens and the kitchen screen). It can say "Token 12 is ready" aloud, in a browser such as Chrome; not in the Android app. Each number can be said once, twice or three times, and tapping a number calls it again
- ✅ Customer display: items, total, UPI QR code and token number on a screen facing the customer
- ✅ Menu book: the menu as a full-screen book on a tablet or phone, with pages that bend and turn under the finger. In the shop's green and mango, with a button that leaves only the book on the screen. Customers tap items, then send the order for their table or to collect at the counter; staff accept it on the Orders page (off until turned on in Settings, Extra screens)
- ✅ Shop logo, footer and invoice number format
- ✅ Optional GST at one rate for the whole shop

### Products

- ✅ Add and edit products, with pictures, categories, sizes and add-ons
- ✅ Cost to make, for each product, size and add-on; hidden from staff who don't manage products
- ✅ Available / sold out switch, and hidden products
- ✅ Mass update and mass delete
- ✅ Arrange the menu: categories and products in the shop's own order, in New sale and on the QR menu
- ✅ Labels for customers on the QR menu: New, Bestseller, No sugar, Contains milk, or your own words

### Customers and loyalty

- ✅ Customer list, details and full purchase history
- ✅ Wallet cashback, stamp card, visit streak and birthday reward
- ✅ Manual wallet adjustment with a reason
- ✅ Wallet money and free drinks expire (6 months and 90 days, or never), with a warning at checkout, on the customer and on the receipt. Expired rewards are removed when the register is opened
- ✅ Member tiers: Silver and Gold from spending in the last 12 months, with optional extra cashback
- ✅ Refunding or cancelling a bill undoes its wallet money, cashback, stamps, visits and rewards

### Money

- ✅ Expenses with categories, several items per purchase, and "Add again"
- ✅ Cash register: opening cash, cash in/out, guided note count, difference and past days

### Dashboard and reports

- ✅ Live dashboard: insights, daily target, cash drawer, busy hours and staff
- ✅ Reports on sales, products, money and people, with comparisons, and sales by order type
- ✅ Profit by product, after discounts and cost; sales without a saved cost are listed apart
- ✅ Table report: earnings, bills, orders, time to accept, declined and cancelled orders for each table; also in the CSV
- ✅ Sales forecast for the next seven days, with the products likely to sell
- ✅ Print reports and export them as CSV

### Staff, settings and data

- ✅ Staff accounts and custom roles with permissions
- ✅ Phone notifications for the owner about refunds, cancelled bills and a cash difference when the day is closed, in the Android app (off until turned on in Settings, Notifications)
- ✅ Account lock after repeated failed sign-ins
- ✅ CSV export of sales, expenses, products and customers
- ✅ Encrypted manual backup to a drive or Google Drive, and workspace reset
- ✅ Light and dark theme

### Android app

- ✅ Direct Bluetooth printing to a 58 mm or 80 mm receipt printer, chosen on each device (needs app version 1.1; not yet tried on a real printer)
- ✅ Animated karikku splash, Back button, printing, file sharing and an offline page

## 2. Partly there: finish these first

Nothing at the moment. Reward expiry and member tiers were finished on 24 December 2026.

## 3. Suggested

Effort is relative: **S** small, **M** medium, **L** large.

### Do next

| | # | Feature | Why it helps the shop | Effort |
|---|---|---|---|---|
| 💡 | 2 | **Send the bill on WhatsApp** | Saves paper, and gives customers a reason to share their number | S |
| 💡 | 4 | **Automatic daily backup** | Backups are manual today, so a missed one can mean lost records | M |

### Counter

| | # | Feature | Why it helps the shop | Effort |
|---|---|---|---|---|
| 💡 | 11 | Credit book: pay on another day | Track what regulars and nearby offices owe | M |
| 💡 | 13 | Automatic UPI confirmation | The cashier confirms by eye today; needs a payment gateway, which charges fees | L |

### Customers

| | # | Feature | Why it helps the shop | Effort |
|---|---|---|---|---|
| 💡 | 14 | "Haven't visited lately" list | Find regulars who stopped coming and message them | S |
| 💡 | 15 | Birthday list for the week | Send a wish and bring them in | S |
| 💡 | 16 | Refer a friend reward | New customers through existing ones | M |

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
