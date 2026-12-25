import { after } from "next/server";
import { sql, defined } from "../lib/db.js";
import { fail, requireUser } from "../lib/auth.js";
import { body, ok } from "../lib/http.js";
import { id, tableActionSchema, tableBillSchema, tableCallSchema, tableCancelSchema, tableMoveSchema, bookOrderSchema, tableOrderSchema } from "../lib/validation.js";
import { buildSaleItems, calculateTotals, cents, money } from "../lib/calculations.js";
import { chargeFor } from "../lib/charges.js";
import { comboNames, comboParts } from "../lib/combos.js";
import { priceMoment } from "../lib/happy-hour.js";
import { normalizePayment } from "../lib/payments.js";
import { bookOrdersOn, orderTypesOf, qrMenuOf, screensOn, settingsWithDefaults } from "../lib/settings-config.js";
import { CODE_LENGTH, COUNTER, counterId, mergeItems, ofQuantity } from "../lib/table-orders.js";
import { createSale, menuFor, openDay, pricesChanged, publicSale, saveCustomer, withCosts } from "./sales.js";
import { getSettings, transaction } from "./settings.js";
import { notifyStaff } from "./push.js";

const WAITING_LIMIT = 5, HOURLY_LIMIT = 30, UNITS_LIMIT = 60, CALLS_LIMIT = 12, CALL_HOURS = 2;
// A call nobody closed is old news after this.
const openCall = () => sql`done_at is null and created_at > now() - make_interval(hours => ${CALL_HOURS})`;

// ---- The customer's phone. Nobody is signed in here: it gets the menu, the
// table's name and that phone's own orders, and nothing else. ----

const shopRow = () => sql`
  select data->>'businessName' as name, data->'qrMenu' as qr_menu, data->'happyHour' as happy_hour, data->'checkout' as checkout, data->'kitchen' as kitchen,
    coalesce((data->>'gstEnabled')::boolean, false) as gst,
    exists (select 1 from pos.day_sessions where status = 'OPEN') as open
  from pos.settings where _id = 'shop'`;
const takesNotes = (row) => row.checkout?.allowItemNotes !== false;
async function shopFor(code) {
  const [row] = typeof code === "string" && code.length === CODE_LENGTH ? await shopRow() : [];
  const qr = qrMenuOf(row), table = qr.enabled && qr.tables.find((one) => one.code === code);
  if (!table) fail(404, "This QR code is not in use. Please ask our staff");
  return { ...row, qr, table, notes: takesNotes(row) };
}
const guestItem = (item) => ({ name: item.productName, size: item.variant?.name || "", addons: item.addons.map((addon) => addon.name), note: item.note || "", quantity: item.quantity, lineTotal: item.lineTotal });
const guestOrder = (order) => ({
  _id: order._id, status: order.status, createdAt: order.createdAt, readyAt: order.readyAt || null, collectedAt: order.collectedAt || null,
  items: order.items.map(guestItem), total: order.total, reason: order.reason || "",
});

export async function tableMenu(request, code) {
  const shop = await shopFor(code);
  if (request.method === "PATCH") return cancelOwnOrder(request);
  if (request.method === "POST") {
    const input = await body(request);
    return input?.call ? callStaff(input, shop) : placeOrder(input, shop);
  }
  const guest = new URL(request.url).searchParams.get("guest");
  if (guest) {
    if (!/^[a-f0-9-]{36}$/i.test(guest)) fail(400, "Refresh the page and try again");
    // By phone, not by table: staff may have moved the order to another one.
    const [orders, calls] = await Promise.all([
      sql`select * from pos.table_orders where guest_id = ${guest} and created_at > now() - interval '12 hours' order by created_at desc limit 20`,
      shop.qr.calls ? sql`select kind from pos.table_calls where table_id = ${shop.table.id} and ${openCall()}` : [],
    ]);
    return ok({ orders: orders.map(guestOrder), calls: calls.map((call) => call.kind), payFirst: shop.qr.payFirst });
  }
  return ok({
    shop: shop.name, table: shop.table.name, ordering: shop.qr.ordering, calls: shop.qr.calls, payFirst: shop.qr.payFirst, open: shop.open, notes: shop.notes, gst: shop.gst,
    ...(await customerMenu(shop.happyHour)),
  });
}

// The menu as a book, on the shop's own tablet, signed in like the other
// screens. What customers choose in it arrives with the tables' orders.
export async function menuBook(request) {
  await requireUser();
  const [row] = await shopRow(), qr = qrMenuOf(row);
  const on = screensOn(row?.kitchen).menu, ordering = on && bookOrdersOn(row), tables = qr.enabled ? qr.tables : [];
  if (request.method === "POST") {
    if (!ordering) fail(409, "Please order at the counter");
    const { table: tableId, ...input } = bookOrderSchema.parse(await body(request));
    const table = tableId ? tables.find((one) => one.id === tableId) : { id: counterId(input.requestId), name: COUNTER };
    if (!table) fail(409, "That table is not in use. Choose another one");
    if (!tableId && !input.name) fail(400, "Write your name, so we can call you");
    return placeOrder(input, { ...row, qr: { ...qr, ordering }, table, notes: takesNotes(row) });
  }
  if (!on) return ok({ enabled: false });
  return ok({
    enabled: true, name: row.name || "", ordering, open: row.open, notes: takesNotes(row), gst: row.gst, payFirst: qr.payFirst,
    tables: ordering ? tables.map(({ id: one, name }) => ({ id: one, name })) : [],
    ...(await customerMenu(row.happyHour)),
  });
}

// The menu as customers see it: on their phone and in the menu book.
export async function customerMenu(happyHour) {
  const [categories, products] = await Promise.all([
    sql`select _id, name from pos.categories where active order by sort_order nulls last, name`,
    sql`select _id, name, category_id, base_price, image_url, available, special, variants_enabled, addons_enabled, variants, addons, discount, combo, labels, active
        from pos.products where active order by sort_order nulls last, name, _id limit 1000`,
  ]);
  const named = new Map(categories.map((category) => [category._id, category])), byId = new Map(products.map((product) => [product._id, product]));
  const shown = products.filter((product) => named.has(product.categoryId)).map(({ combo, active: _active, ...product }) => {
    let inside = {};
    if (combo?.length) {
      try { inside = { combo, comboItems: comboNames(comboParts({ ...product, combo }, (part) => byId.get(part))) }; }
      catch { inside = { combo, comboItems: [], available: false }; }
    }
    // Costs are the shop's business.
    const plain = (options) => options.map(({ _id, name, price }) => ({ _id, name, price }));
    return { ...product, ...inside, variants: plain(product.variants), addons: plain(product.addons), categoryId: named.get(product.categoryId) };
  });
  return { ...priceMoment(happyHour), categories: categories.filter((category) => shown.some((product) => product.categoryId._id === category._id)), products: shown };
}

// Only what this phone sent, and only while nobody has started on it.
async function cancelOwnOrder(request) {
  const { guest, cancel } = tableCancelSchema.parse(await body(request));
  const [order] = await sql`
    update pos.table_orders set status = 'CANCELLED' where _id = ${cancel} and guest_id = ${guest} and status = 'NEW' returning *`;
  if (order) return ok(guestOrder(order), "Order cancelled");
  const [now] = await sql`select * from pos.table_orders where _id = ${cancel} and guest_id = ${guest}`;
  if (now?.status === "CANCELLED") return ok(guestOrder(now), "Order cancelled");
  fail(409, "Our staff already took this order. Please ask them");
}

async function callStaff(value, shop) {
  const { call: kind, guest } = tableCallSchema.parse(value), { table } = shop;
  if (!shop.qr.calls) fail(409, "Please come to the counter");
  if (!shop.open) fail(409, "The shop is closed right now");
  const fresh = await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`table:${table.id}`}))`;
    await tx`update pos.table_calls set done_at = now() where table_id = ${table.id} and done_at is null and created_at <= now() - make_interval(hours => ${CALL_HOURS})`;
    const [open] = await tx`select _id from pos.table_calls where table_id = ${table.id} and kind = ${kind} and done_at is null`;
    if (open) return null;
    const [{ recent }] = await tx`select count(*) as recent from pos.table_calls where table_id = ${table.id} and created_at > now() - interval '1 hour'`;
    if (recent >= CALLS_LIMIT) fail(429, "Our staff have been called many times. Please come to the counter");
    return (await tx`insert into pos.table_calls ${tx({ tableId: table.id, tableName: table.name, kind, guestId: guest })} returning *`)[0];
  });
  if (fresh)
    after(() => notifyStaff({
      title: kind === "BILL" ? `${table.name} wants the bill` : `${table.name} is calling`,
      text: kind === "BILL" ? "Please bring the bill to the table" : "Please go to the table",
      path: "/tables",
      tag: fresh._id,
    }, CALL_HOURS));
  return ok({ kind }, "Our staff know", 201);
}

async function placeOrder(value, shop) {
  const input = tableOrderSchema.parse(value), { table } = shop;
  if (!shop.qr.ordering) fail(409, "Please order at the counter");
  if (input.items.reduce((sum, item) => sum + item.quantity, 0) > UNITS_LIMIT) fail(400, "That is a big order! Please order it at the counter");
  let fresh = false;
  const order = await sql.begin(async (tx) => {
    // One order at a time for each table, so the limits below hold.
    await tx`select pg_advisory_xact_lock(hashtext(${`table:${table.id}`}))`;
    const [existing] = await tx`select * from pos.table_orders where request_id = ${input.requestId}`;
    if (existing) {
      if (existing.guestId !== input.guest) fail(409, "Refresh the page and try again");
      return existing;
    }
    if (!shop.open) fail(409, "We are not taking orders right now. Please ask our staff");
    const [{ waiting, recent }] = await tx`
      select count(*) filter (where status = 'NEW') as waiting, count(*) filter (where created_at > now() - interval '1 hour') as recent
      from pos.table_orders where table_id = ${table.id}`;
    if (waiting >= WAITING_LIMIT || recent >= HOURLY_LIMIT) fail(429, "This table has many orders waiting. Please ask our staff");
    const { products, categories } = await menuFor(tx, input.items);
    let items;
    try {
      const { today, happy } = priceMoment(shop.happyHour);
      items = withCosts(buildSaleItems(input.items.map((item) => ({ ...item, note: shop.notes ? item.note : "" })), products, categories, today, happy), input.items, products);
    } catch {
      pricesChanged("The menu just changed. Check your order and send it again");
    }
    const total = totalOf(items);
    if (cents(total) !== cents(input.shownTotal)) pricesChanged("A price just changed. Check the new total and send it again");
    const [created] = await tx`insert into pos.table_orders ${tx({
      requestId: input.requestId, guestId: input.guest, tableId: table.id, tableName: table.name, customerName: input.name, note: input.note, items, total,
    })} returning *`;
    fresh = true;
    return created;
  });
  if (fresh)
    after(() => notifyStaff({
      title: `New order from ${order.tableName}`,
      text: `${order.items.map((item) => `${item.quantity} × ${item.productName}`).join(", ").slice(0, 160)} · ₹${order.total}`,
      path: "/tables",
      tag: order._id,
    }));
  return ok(guestOrder(order), "Order sent", 201);
}
const totalOf = (items) => money(items.reduce((sum, item) => sum + cents(item.lineTotal), 0));

// ---- Staff ----

// Paid before serving: a paid order stays on the page until it is served.
const PAID_HOURS = 4;
const payFirstOn = async () => qrMenuOf((await sql`select data->'qrMenu' as qr_menu from pos.settings where _id = 'shop'`)[0]).payFirst;
const toServe = () => sql`status = 'BILLED' and collected_at is null and accepted_at > now() - make_interval(hours => ${PAID_HOURS})
  and not exists (select 1 from pos.sales s where s._id = table_orders.sale_id and s.status <> 'COMPLETED')`;
const staffOrder = ({ guestId: _guest, requestId: _request, ...order }) => publicSale(order);

export async function tableOrders(request, recordId) {
  const user = await requireUser();
  const by = { userId: String(user._id), name: user.name };
  if (request.method === "GET") {
    // Asked every few seconds by every signed-in device: kept small.
    if (new URL(request.url).searchParams.get("view") === "waiting") {
      const [orders, calls] = await Promise.all([
        sql`select _id, table_name from pos.table_orders where status = 'NEW' order by created_at limit 100`,
        sql`select _id, table_name, kind from pos.table_calls where ${openCall()} order by created_at limit 100`,
      ]);
      return ok({ orders, calls });
    }
    const [orders, calls, [shop]] = await Promise.all([
      sql`select * from pos.table_orders where status in ('NEW', 'ACCEPTED')
        or ((select data->'qrMenu'->>'payFirst' from pos.settings where _id = 'shop') = 'true' and ${toServe()}) order by created_at limit 300`,
      sql`select _id, table_id, table_name, kind, created_at from pos.table_calls where ${openCall()} order by created_at limit 100`,
      sql`select data->'qrMenu' as qr_menu from pos.settings where _id = 'shop'`,
    ]);
    // Names only: the codes in the QR are for admins.
    return ok({ now: Date.now(), orders: orders.map(staffOrder), calls, tables: qrMenuOf(shop).tables.map(({ id: tableId, name }) => ({ id: tableId, name })) });
  }
  if (!recordId) return billTable(request);
  if (recordId === "move") return moveOrders(request);
  id.parse(recordId);
  const input = tableActionSchema.parse(await body(request));
  const payFirst = input.action === "served" && (await payFirstOn());
  const [order] = await {
    accept: () => sql`update pos.table_orders set status = 'ACCEPTED', accepted_at = now(), handled_by = ${by}::jsonb where _id = ${recordId} and status = 'NEW' returning *`,
    decline: () => sql`update pos.table_orders set status = 'DECLINED', reason = ${input.reason}, handled_by = ${by}::jsonb where _id = ${recordId} and status in ('NEW', 'ACCEPTED') and paid is null returning *`,
    ready: () => sql`update pos.table_orders set ready_at = coalesce(ready_at, now()) where _id = ${recordId} and status in ('ACCEPTED', 'BILLED') returning *`,
    served: () => sql`update pos.table_orders set ready_at = coalesce(ready_at, now()), collected_at = coalesce(collected_at, now()) where _id = ${recordId} and (status = 'BILLED' or (status = 'ACCEPTED' and not ${payFirst})) returning *`,
    update: () => changeItems(recordId, input.quantities),
  }[input.action]();
  if (!order) {
    const [now] = await sql`select status, paid from pos.table_orders where _id = ${recordId}`;
    if (input.action === "decline" && now?.status === "ACCEPTED" && now.paid) fail(409, "Part of this order is paid. Take off only what is left");
    if (payFirst && now?.status === "ACCEPTED") fail(409, "Take the payment first, then serve");
    fail(409, now?.status === "CANCELLED" ? "The customer cancelled this order" : "Someone else already dealt with this order");
  }
  return ok(staffOrder(order), { accept: "Order accepted", decline: "Order declined", update: "Order changed" }[input.action] || "Order updated");
}

// Customers changed seats, or two tables want one bill.
async function moveOrders(request) {
  const { ids, to } = tableMoveSchema.parse(await body(request));
  const table = qrMenuOf(await getSettings()).tables.find((one) => one.id === to);
  if (!table) fail(409, "That table was removed in Settings. Choose another one");
  const wanted = [...new Set(ids)];
  await sql.begin(async (tx) => {
    const moved = await tx`update pos.table_orders set table_id = ${table.id}, table_name = ${table.name} where _id = any(${wanted}::text[]) and (status in ('NEW', 'ACCEPTED') or (${toServe()})) returning _id`;
    if (moved.length !== wanted.length) fail(409, "These orders changed since you opened them. Open the table again");
  });
  return ok({ table: table.name }, "Orders moved");
}

export async function tableCalls(request, recordId) {
  const user = await requireUser();
  id.parse(recordId);
  await sql`update pos.table_calls set done_at = now(), handled_by = ${{ userId: String(user._id), name: user.name }}::jsonb where _id = ${recordId} and done_at is null`;
  return ok(null, "Done");
}

const changeItems = (recordId, quantities) => sql.begin(async (tx) => {
  const [order] = await tx`select * from pos.table_orders where _id = ${recordId} and status in ('NEW', 'ACCEPTED') for update`;
  if (!order) return [];
  if (quantities.length !== order.items.length || quantities.some((quantity, i) => quantity > order.items[i].quantity)) fail(409, "This order changed since you opened it. Open it again");
  if (quantities.some((quantity, i) => quantity < (order.paid?.[i] || 0))) fail(409, "Part of this order is paid. Take off only what is left");
  const items = order.items.flatMap((item, i) => (quantities[i] ? [ofQuantity(item, quantities[i])] : []));
  if (!items.length) fail(400, "Keep at least one item, or decline the order");
  const paid = order.paid && order.paid.filter((_, i) => quantities[i]);
  const settled = paid && items.every((item, i) => item.quantity === paid[i]);
  const settings = settled && (await getSettings()), served = settled && !screensOn(settings.kitchen).kitchen && !qrMenuOf(settings).payFirst;
  return tx`update pos.table_orders set items = ${items}::jsonb, total = ${totalOf(items)}, paid = ${paid ? tx`${paid}::jsonb` : null}
    ${settled ? tx`, status = 'BILLED'` : tx``}${served ? tx`, collected_at = coalesce(collected_at, now())` : tx``} where _id = ${recordId} returning *`;
});

// One bill for the chosen orders of a table, at the prices the customer saw.
// With `quantities` it takes only those, and the rest stays for the next one.
async function billTable(request) {
  const input = tableBillSchema.parse(await body(request)), ids = [...new Set(input.ids)].sort(), part = input.quantities;
  const user = await requireUser(), fingerprint = `table:${ids.join(",")}${part ? `:${JSON.stringify(ids.map((one) => part[one]))}` : ""}`;
  const sale = await transaction(async (tx, settings) => {
    const [existing] = await tx`select * from pos.sales where request_id = ${input.requestId}`;
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) fail(409, "This request was already used for a different bill");
      return existing;
    }
    const day = await openDay(tx);
    const orders = await tx`select * from pos.table_orders where _id = any(${ids}::text[]) order by created_at for update`;
    if (orders.length !== ids.length || orders.some((order) => order.status !== "ACCEPTED")) fail(409, "These orders changed since you opened them. Open the table again");
    if (new Set(orders.map((order) => order.tableId)).size !== 1) fail(400, "Bill one table at a time");
    const { checkout } = settingsWithDefaults(settings);
    if (checkout.customerPrompt === "REQUIRED" && !input.customer) fail(400, "Customer details are required at checkout");
    if (input.orderType && !orderTypesOf(settings).includes(input.orderType)) fail(400, "The order types changed in Settings. Refresh the page and choose again");
    const taken = orders.map((order) => {
      const left = order.items.map((item, i) => item.quantity - (order.paid?.[i] || 0)), take = part ? part[order._id] : left;
      if (take?.length !== left.length || take.some((quantity, i) => quantity > left[i])) fail(409, "These orders changed since you opened them. Open the table again");
      return { order, take, settled: take.every((quantity, i) => quantity === left[i]) };
    });
    const items = mergeItems(taken.map(({ order, take }) => ({ items: order.items.flatMap((item, i) => (take[i] ? [ofQuantity(item, take[i])] : [])) })));
    if (!items.length) fail(400, "Choose what this person pays for");
    const { loyaltyDiscount: _none, ...totals } = calculateTotals(items, { type: "fixed", value: 0 }, settings, null, 0, chargeFor(settings, input.orderType, items, input.skipCharge));
    if (cents(totals.total) !== cents(input.shownTotal)) fail(409, "These orders changed since you opened them. Open the table again");
    let payment;
    try { payment = normalizePayment(input, totals.total, settings.paymentMethods); } catch (error) { fail(400, error.message); }
    const customer = await saveCustomer(tx, input.customer), now = new Date();
    const created = await createSale({
      tx, settings, day, actor: user, cashier: user, customer, items, totals: { ...totals, loyaltyDiscount: 0 }, payment,
      // The kitchen already has the orders themselves, under the table's name.
      token: false,
      fields: defined({ requestId: input.requestId, requestFingerprint: fingerprint, orderType: input.orderType, tableName: orders.at(-1).tableName, readyAt: now, collectedAt: now }),
    });
    // Paid first: it still has to be served. Otherwise, with no kitchen screen,
    // nobody marks orders as served: paid is the end.
    const settled = taken.filter((row) => row.settled).map((row) => row.order._id);
    if (settled.length) await tx`update pos.table_orders set status = 'BILLED', sale_id = ${created._id},
      collected_at = ${screensOn(settings.kitchen).kitchen || qrMenuOf(settings).payFirst ? tx`collected_at` : tx`coalesce(collected_at, now())`} where _id = any(${settled}::text[])`;
    for (const { order, take, settled: done } of taken)
      if (!done && take.some(Boolean)) await tx`update pos.table_orders set paid = ${take.map((quantity, i) => quantity + (order.paid?.[i] || 0))}::jsonb where _id = ${order._id}`;
    return created;
  });
  return ok(publicSale(sale), "Sale completed successfully", 201);
}
