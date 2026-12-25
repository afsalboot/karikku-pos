import { sql } from "../lib/db.js";
import { fail, requireUser } from "../lib/auth.js";
import { body, ok } from "../lib/http.js";
import { counterDisplaySchema, id, kitchenActionSchema, kitchenStateSchema } from "../lib/validation.js";
import { kitchenDefaults, qrMenuOf, screensOn, tableOrdersOn } from "../lib/settings-config.js";
import { tokenOf } from "../lib/offline-sale.js";
import { customerMenu } from "./table-orders.js";
import { comboLine } from "../lib/combos.js";
import { orderName } from "../lib/counter-orders.js";

// The kitchen, "Order ready" and customer screens ask again every few seconds
// all day, so these reads skip the full settings row (it holds the logo) and
// writes never take the settings lock that checkout waits for.
const ORDER_HOURS = 4;
const READY_MINUTES = 15;
// An offline bill sent later than this was made long ago.
const LATE_MINUTES = 30;

async function shop() {
  const [row] = await sql`
    select data->'kitchen' as kitchen, data->>'businessName' as name, data->>'upiId' as upi_id, data->'qrMenu' as qr_menu, data->'happyHour' as happy_hour
    from pos.settings where _id = 'shop'`;
  return { name: row?.name || "", upiId: row?.upiId || "", on: screensOn(row?.kitchen), kitchen: { ...kitchenDefaults, ...row?.kitchen }, happyHour: row?.happyHour, tables: tableOrdersOn(row), payFirst: tableOrdersOn(row) && qrMenuOf(row).payFirst };
}

const openOrders = () => sql`
  s.status = 'COMPLETED' and s.collected_at is null
  and s.created_at > now() - make_interval(hours => ${ORDER_HOURS})
  and (s.ready_at is null or s.ready_at > now() - make_interval(mins => ${READY_MINUTES}))
  and (s.offline is null or (s.offline->>'sentAt')::timestamptz - s.created_at < make_interval(mins => ${LATE_MINUTES}))`;

// Prices, phone numbers and payments stay out of the kitchen.
const kitchenOrder = (sale) => ({
  _id: sale._id,
  token: tokenOf(sale),
  invoiceNumber: sale.invoiceNumber,
  createdAt: sale.createdAt,
  readyAt: sale.readyAt || null,
  customerName: sale.customerName || "",
  orderType: sale.orderType || "",
  items: sale.items.map((item) => ({
    name: item.productName,
    size: item.variant?.name || "",
    combo: (item.combo || []).map(comboLine),
    addons: (item.addons || []).map((addon) => addon.name),
    note: item.note || "",
    quantity: item.quantity,
  })),
});

// Orders from the tables' QR codes: from when staff accept them until served,
// paid or not. A bill that was cancelled takes them off.
const tableRows = () => sql`
  select o._id, o.status, o.table_name, o.accepted_at as created_at, o.ready_at, o.items, o.note, o.customer_name from pos.table_orders o
  where o.status in ('ACCEPTED', 'BILLED') and o.collected_at is null
    and o.accepted_at > now() - make_interval(hours => ${ORDER_HOURS})
    and (o.ready_at is null or o.ready_at > now() - make_interval(mins => ${READY_MINUTES}))
    and not exists (select 1 from pos.sales s where s._id = o.sale_id and s.status <> 'COMPLETED')
  limit 200`;
// Orders from New sale that are paid later: from when they are sent, paid or not.
const sentRows = () => sql`
  select o._id, o.status, o.token_number, o.created_at, o.ready_at, o.items, o.order_type, o.customer->>'name' as customer_name from pos.counter_orders o
  where o.status in ('OPEN', 'PAID') and o.collected_at is null
    and o.created_at > now() - make_interval(hours => ${ORDER_HOURS})
    and (o.ready_at is null or o.ready_at > now() - make_interval(mins => ${READY_MINUTES}))
    and not exists (select 1 from pos.sales s where s._id = o.sale_id and s.status <> 'COMPLETED')
  order by o.created_at, o._id limit 200`;
const sentOrder = (order) => ({ ...kitchenOrder({ ...order, invoiceNumber: orderName({ createdAt: order.createdAt, customer: { name: order.customerName } }) }), payLater: order.status === "OPEN" });
const tableOrder = (payFirst) => ({ tableName, note, status, ...order }) => ({ unpaid: payFirst && status === "ACCEPTED", ...kitchenOrder({ ...order, invoiceNumber: tableName }), token: "", table: true, note: note || "" });

export async function kitchen(request, recordId) {
  await requireUser();
  const { on, tables, payFirst } = await shop();
  if (request.method === "GET") {
    if (!on.kitchen) return ok({ enabled: false, orders: [] });
    const [orders, fromTables, sent] = await Promise.all([sql`
      select s._id, s.invoice_number, s.token_number, s.offline, s.created_at, s.ready_at, s.items, s.order_type, s.customer->>'name' as customer_name
      from pos.sales s where ${openOrders()} order by s.created_at, s._id limit 200`, tables ? tableRows() : [], sentRows()]);
    const all = [...orders.map(kitchenOrder), ...fromTables.map(tableOrder(payFirst)), ...sent.map(sentOrder)].sort((a, b) => a.createdAt - b.createdAt);
    return ok({ enabled: true, orderScreen: on.orders, now: Date.now(), orders: all });
  }
  if (!on.kitchen) fail(409, "The kitchen screen is turned off in Settings");
  if (!recordId) {
    // Only the orders that were on the screen, never one that just arrived.
    const { ids } = kitchenActionSchema.parse(await body(request));
    await sql`update pos.sales set ready_at = coalesce(ready_at, now()), collected_at = now()
      where _id = any(${ids}::text[]) and status = 'COMPLETED' and collected_at is null`;
    // Made, but where customers pay first an unpaid order is not served yet.
    if (tables) await sql`update pos.table_orders set ready_at = coalesce(ready_at, now()), collected_at = case when ${payFirst} and status = 'ACCEPTED' then null else now() end
      where _id = any(${ids}::text[]) and status in ('ACCEPTED', 'BILLED') and collected_at is null`;
    await sql`update pos.counter_orders set ready_at = coalesce(ready_at, now()), collected_at = now()
      where _id = any(${ids}::text[]) and status in ('OPEN', 'PAID') and collected_at is null`;
    return ok(null, "Orders cleared");
  }
  const { state } = kitchenStateSchema.parse(await body(request));
  id.parse(recordId);
  const change = () => sql`
      ready_at = ${state === "waiting" ? null : sql`coalesce(ready_at, now())`},
      collected_at = ${state === "collected" ? sql`now()` : null}`;
  let [order] = await sql`update pos.sales set ${change()} where _id = ${recordId} and status = 'COMPLETED' returning _id`;
  if (!order) [order] = await sql`update pos.counter_orders set ${change()} where _id = ${recordId} and status in ('OPEN', 'PAID') returning _id`;
  if (!order && tables) [order] = await sql`update pos.table_orders set ${change()} where _id = ${recordId} and (status = 'BILLED' or (status = 'ACCEPTED' and not ${payFirst && state === "collected"})) returning _id`;
  if (!order && payFirst && (await sql`select 1 from pos.table_orders where _id = ${recordId} and status = 'ACCEPTED'`).length) fail(409, "This table has not paid yet");
  if (!order) fail(409, "This order was cancelled or refunded");
  return ok(null, "Order updated");
}

// Token numbers only: this screen faces the customers.
export async function orderBoard() {
  await requireUser();
  const { on, name, kitchen: { sayTimes } } = await shop();
  if (!on.orders) return ok({ enabled: false, name, preparing: [], ready: [] });
  const [paid, sent] = await Promise.all([sql`
    select s.token_number, s.offline, s.created_at, s.ready_at from pos.sales s
    where ${openOrders()} order by s.created_at, s._id limit 200`, sentRows()]);
  const orders = [...paid, ...sent].sort((a, b) => a.createdAt - b.createdAt)
    .map((sale) => ({ token: tokenOf(sale), readyAt: sale.readyAt }))
    .filter((order) => order.token);
  return ok({
    enabled: true,
    name,
    sayTimes,
    preparing: orders.filter((o) => !o.readyAt).map((o) => o.token),
    ready: orders.filter((o) => o.readyAt).sort((a, b) => b.readyAt - a.readyAt).map((o) => o.token),
  });
}

// The menu as a book, on a tablet the customers can pick up.
export async function menuBook() {
  await requireUser();
  const { on, name, kitchen: { menuTheme }, happyHour } = await shop();
  if (!on.menu) return ok({ enabled: false });
  return ok({ enabled: true, name, theme: menuTheme, ...(await customerMenu(happyHour)) });
}

export async function customerDisplay(request) {
  const user = await requireUser();
  const { on, name, upiId } = await shop();
  if (request.method === "POST") {
    if (!on.customer) return ok(null, "The customer display is off");
    const state = counterDisplaySchema.parse(await body(request));
    await sql`
      insert into pos.counter_displays (user_id, state) values (${String(user._id)}, ${state}::jsonb)
      on conflict (user_id) do update set state = excluded.state, updated_at = now()`;
    return ok(null, "Shown");
  }
  if (!on.customer) return ok({ enabled: false, name, counters: [], state: { phase: "idle" } });
  const wanted = new URL(request.url).searchParams.get("counter");
  const rows = await sql`
    select d.user_id, u.name, d.state, d.updated_at < now() - interval '3 minutes' as stale
    from pos.counter_displays d join pos.users u on u._id = d.user_id
    where u.active and d.updated_at > now() - interval '12 hours' order by d.updated_at desc`;
  const shown = wanted ? rows.find((row) => row.userId === wanted) : rows[0];
  return ok({
    enabled: true,
    name,
    upiId,
    counters: rows.map((row) => ({ _id: row.userId, name: row.name })).sort((a, b) => a.name.localeCompare(b.name)),
    // New sale repeats an open order every minute. Silence means it was closed.
    state: shown && !shown.stale ? shown.state : { phase: "idle" },
  });
}
