import { after } from "next/server";
import { sql, defined } from "../lib/db.js";
import { fail, requireUser } from "../lib/auth.js";
import { body, ok } from "../lib/http.js";
import { id, tableActionSchema, tableBillSchema, tableOrderSchema } from "../lib/validation.js";
import { buildSaleItems, calculateTotals, cents, money } from "../lib/calculations.js";
import { comboNames, comboParts } from "../lib/combos.js";
import { priceMoment } from "../lib/happy-hour.js";
import { normalizePayment } from "../lib/payments.js";
import { orderTypesOf, qrMenuOf, screensOn, settingsWithDefaults } from "../lib/settings-config.js";
import { CODE_LENGTH, mergeItems } from "../lib/table-orders.js";
import { createSale, menuFor, openDay, pricesChanged, publicSale, saveCustomer, withCosts } from "./sales.js";
import { transaction } from "./settings.js";
import { notifyStaff } from "./push.js";

const WAITING_LIMIT = 5, HOURLY_LIMIT = 30, UNITS_LIMIT = 60;

// ---- The customer's phone. Nobody is signed in here: it gets the menu, the
// table's name and that phone's own orders, and nothing else. ----

async function shopFor(code) {
  const [row] = typeof code === "string" && code.length === CODE_LENGTH
    ? await sql`
        select data->>'businessName' as name, data->'qrMenu' as qr_menu, data->'happyHour' as happy_hour, data->'checkout' as checkout,
          coalesce((data->>'gstEnabled')::boolean, false) as gst,
          exists (select 1 from pos.day_sessions where status = 'OPEN') as open
        from pos.settings where _id = 'shop'`
    : [];
  const qr = qrMenuOf(row), table = qr.enabled && qr.tables.find((one) => one.code === code);
  if (!table) fail(404, "This QR code is not in use. Please ask our staff");
  return { ...row, qr, table, notes: row.checkout?.allowItemNotes !== false };
}
const guestItem = (item) => ({ name: item.productName, size: item.variant?.name || "", addons: item.addons.map((addon) => addon.name), note: item.note || "", quantity: item.quantity, lineTotal: item.lineTotal });
const guestOrder = (order) => ({
  _id: order._id, status: order.status, createdAt: order.createdAt, readyAt: order.readyAt || null, collectedAt: order.collectedAt || null,
  items: order.items.map(guestItem), total: order.total, reason: order.reason || "",
});

export async function tableMenu(request, code) {
  const shop = await shopFor(code);
  if (request.method === "POST") return placeOrder(request, shop);
  const guest = new URL(request.url).searchParams.get("guest");
  if (guest) {
    if (!/^[a-f0-9-]{36}$/i.test(guest)) fail(400, "Refresh the page and try again");
    const orders = await sql`
      select * from pos.table_orders where table_id = ${shop.table.id} and guest_id = ${guest} and created_at > now() - interval '12 hours'
      order by created_at desc limit 20`;
    return ok({ orders: orders.map(guestOrder) });
  }
  const [categories, products] = await Promise.all([
    sql`select _id, name from pos.categories where active order by name`,
    sql`select _id, name, category_id, base_price, image_url, available, special, variants_enabled, addons_enabled, variants, addons, discount, combo, active
        from pos.products where active order by name, _id limit 1000`,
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
  const { today, happy } = priceMoment(shop.happyHour);
  return ok({
    shop: shop.name, table: shop.table.name, ordering: shop.qr.ordering, open: shop.open, notes: shop.notes, gst: shop.gst,
    today, happy, categories: categories.filter((category) => shown.some((product) => product.categoryId._id === category._id)), products: shown,
  });
}

async function placeOrder(request, shop) {
  const input = tableOrderSchema.parse(await body(request)), { table } = shop;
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

const staffOrder = ({ guestId: _guest, requestId: _request, ...order }) => publicSale(order);

export async function tableOrders(request, recordId) {
  const user = await requireUser();
  const by = { userId: String(user._id), name: user.name };
  if (request.method === "GET") {
    // Asked every few seconds by every signed-in device: kept small.
    if (new URL(request.url).searchParams.get("view") === "waiting") {
      const orders = await sql`select _id, table_name from pos.table_orders where status = 'NEW' order by created_at limit 100`;
      return ok({ orders });
    }
    const orders = await sql`select * from pos.table_orders where status in ('NEW', 'ACCEPTED') order by created_at limit 300`;
    return ok({ now: Date.now(), orders: orders.map(staffOrder) });
  }
  if (!recordId) return billTable(request);
  id.parse(recordId);
  const input = tableActionSchema.parse(await body(request));
  const [order] = await {
    accept: () => sql`update pos.table_orders set status = 'ACCEPTED', accepted_at = now(), handled_by = ${by}::jsonb where _id = ${recordId} and status = 'NEW' returning *`,
    decline: () => sql`update pos.table_orders set status = 'DECLINED', reason = ${input.reason}, handled_by = ${by}::jsonb where _id = ${recordId} and status in ('NEW', 'ACCEPTED') returning *`,
    ready: () => sql`update pos.table_orders set ready_at = coalesce(ready_at, now()) where _id = ${recordId} and status = 'ACCEPTED' returning *`,
    served: () => sql`update pos.table_orders set ready_at = coalesce(ready_at, now()), collected_at = coalesce(collected_at, now()) where _id = ${recordId} and status = 'ACCEPTED' returning *`,
    update: () => changeItems(recordId, input.quantities),
  }[input.action]();
  if (!order) fail(409, "Someone else already dealt with this order");
  return ok(staffOrder(order), { accept: "Order accepted", decline: "Order declined", update: "Order changed" }[input.action] || "Order updated");
}

const changeItems = (recordId, quantities) => sql.begin(async (tx) => {
  const [order] = await tx`select * from pos.table_orders where _id = ${recordId} and status in ('NEW', 'ACCEPTED') for update`;
  if (!order) return [];
  if (quantities.length !== order.items.length || quantities.some((quantity, i) => quantity > order.items[i].quantity)) fail(409, "This order changed since you opened it. Open it again");
  const items = order.items.flatMap((item, i) => (quantities[i] ? [{ ...item, quantity: quantities[i], lineTotal: money((cents(item.unitPrice) + cents(item.addonTotal || 0)) * quantities[i]) }] : []));
  if (!items.length) fail(400, "Keep at least one item, or decline the order");
  return tx`update pos.table_orders set items = ${items}::jsonb, total = ${totalOf(items)} where _id = ${recordId} returning *`;
});

// One bill for the chosen orders of a table, at the prices the customer saw.
async function billTable(request) {
  const input = tableBillSchema.parse(await body(request)), ids = [...new Set(input.ids)].sort();
  const user = await requireUser(), fingerprint = `table:${ids.join(",")}`;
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
    const items = mergeItems(orders), { loyaltyDiscount: _none, ...totals } = calculateTotals(items, { type: "fixed", value: 0 }, settings);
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
    // With no kitchen screen, nobody marks orders as served: paid is the end.
    await tx`update pos.table_orders set status = 'BILLED', sale_id = ${created._id},
      collected_at = ${screensOn(settings.kitchen).kitchen ? tx`collected_at` : tx`coalesce(collected_at, now())`} where _id = any(${ids}::text[])`;
    return created;
  });
  return ok(publicSale(sale), "Sale completed successfully", 201);
}
