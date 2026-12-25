// Customers cancelling and calling staff, moved and split table bills, packing
// and delivery charges, the menu's order and labels, spoken numbers, the
// owner's notifications and the table report. Uses a disposable database and
// needs a production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const port = 3137, base = `http://localhost:${port}`;
// Stands in for Google: hands out an access token and keeps what was sent.
const pushes = [], google = createServer((request, response) => {
  let text = "";
  request.on("data", (part) => (text += part)).on("end", () => {
    response.setHeader("Content-Type", "application/json");
    if (request.url === "/token") return response.end(JSON.stringify({ access_token: "test-access", expires_in: 3600 }));
    const { message } = JSON.parse(text);
    pushes.push({ ...message, url: request.url, bearer: request.headers.authorization });
    if (!message.token.startsWith("gone")) return response.end("{}");
    response.statusCode = 404;
    response.end(JSON.stringify({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }));
  });
});
let database, server, browser, checks = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
async function send(cookie, path, method = "GET", body) {
  const response = await fetch(`${base}/api${path}`, { method, headers: { "Content-Type": "application/json", Origin: base, ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, headers: response.headers, ...(await response.json()) };
}
const pages = {};
try {
  await new Promise((done) => google.listen(3138, done));
  database = await startTestDatabase();
  const { sql } = database, password = randomUUID().slice(0, 12), passwordHash = await bcrypt.hash(password, 10);
  await insertRows(sql, "users", [
    { name: "Owner", username: "owner", passwordHash, role: "ADMIN", active: true },
    { name: "Anu", username: "anu", passwordHash, role: "CASHIER", active: true },
  ]);
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(port)], { windowsHide: true, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, DATABASE_URL: database.url, JWT_SECRET: randomUUID().repeat(2), FCM_ENDPOINT: "http://localhost:3138", FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: "shop-test", client_email: "push@shop-test", token_uri: "http://localhost:3138/token", private_key: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }) }) } });
  for (let i = 0; i < 80 && !(await fetch(`${base}/login`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
  const login = async (username) => (await send(null, "/auth/login", "POST", { username, password })).headers.get("set-cookie").split(";")[0];
  const [owner, anu] = await Promise.all(["owner", "anu"].map(login));
  const api = async (...args) => { const result = await send(...args); assert.ok(result.success, `${args[1]}: ${result.message}`); return result.data; };
  const juice = await api(owner, "/categories", "POST", { name: "Juice", active: true });
  const packs = await api(owner, "/categories", "POST", { name: "Packs", active: true });
  const makeProduct = (value) => api(owner, "/products", "POST", { categoryId: juice._id, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [], ...value });
  const karikku = await makeProduct({ name: "Karikku", basePrice: 80, costPrice: 31 });
  const mango = await makeProduct({ name: "Mango shake", basePrice: 90, variantsEnabled: true, addonsEnabled: true, variants: [{ name: "Regular", price: 90, cost: 32 }, { name: "Large", price: 120, cost: 43 }], addons: [{ name: "Ice cream", price: 30, cost: 11 }] });
  const lime = await makeProduct({ name: "Lime soda", basePrice: 40 });
  await makeProduct({ name: "Hidden thing", basePrice: 10, active: false });
  await makeProduct({ name: "Family pack", categoryId: packs._id, basePrice: 200, combo: [{ productId: karikku._id, variantId: null, quantity: 2 }, { productId: lime._id, variantId: null, quantity: 1 }] });
  await sql`update pos.products set available = false where _id = ${lime._id}`;
  const saveSettings = async (changes) => {
    const { _id, createdAt, updatedAt, loyaltyEnabled, lastIssuedSequence, ...current } = await api(owner, "/settings");
    return api(owner, "/settings", "PATCH", { ...current, businessName: "Karikku Juice Shop", upiId: "shop@upi", ...changes });
  };
  const one = { id: "aaaaaaa1", name: "Table 1", code: "tableonecode" }, two = { id: "aaaaaaa2", name: "Garden", code: "gardencode22" };
  const qr = (changes) => ({ enabled: true, ordering: true, tables: [one, two], ...changes });
  const menuOf = (table, more = "") => send(null, `/table/${table.code}${more}`);

  // ---- Staff called from the table, and an order the customer takes back ----
  const day = await api(owner, "/day-sessions", "POST", { action: "open", openingCash: 1000 });
  const guest = randomUUID(), other = randomUUID();
  const call = (kind, table = one, from = guest) => send(null, `/table/${table.code}`, "POST", { call: kind, guest: from });
  await saveSettings({ qrMenu: qr() });
  check([(await menuOf(one)).data.calls, (await call("STAFF")).status], [false, 409], "Off until turned on");
  // A page opened before the update saves settings without the new switches.
  await saveSettings({ qrMenu: qr({ calls: true }) });
  await saveSettings({ qrMenu: qr() });
  check((await menuOf(one)).data.calls, true, "An older page does not switch it off");
  const phoneA = "phone-a:".padEnd(60, "x"), phoneOwner = "phone-o:".padEnd(60, "y"), phoneBoss = "phone-b:".padEnd(60, "z");
  await api(anu, "/push-devices", "POST", { token: phoneA });
  const sentTo = async (count) => { for (let i = 0; i < 40 && pushes.length < count; i++) await new Promise((r) => setTimeout(r, 100)); await new Promise((r) => setTimeout(r, 250)); return pushes.splice(0); };
  const taps = await Promise.all([call("STAFF"), call("STAFF"), call("BILL")]);
  check(taps.map((r) => r.status), [201, 201, 201]);
  check((await sentTo(2)).map((p) => [p.notification.title, p.android.notification.channel_id]).sort(), [["Table 1 is calling", "table-orders"], ["Table 1 wants the bill", "table-orders"]], "Tapped twice, told once");
  check((await menuOf(one, `?guest=${guest}`)).data.calls.sort(), ["BILL", "STAFF"]);
  let list = await api(anu, "/table-orders");
  check([list.calls.length, list.tables, /code|guest/i.test(JSON.stringify(list))], [2, [{ id: one.id, name: "Table 1" }, { id: two.id, name: "Garden" }], false], "Names for staff, never codes");
  check((await api(anu, "/table-orders?view=waiting")).calls.length, 2);
  for (const { _id } of list.calls) await api(anu, `/table-calls/${_id}`, "PATCH", {});
  check((await menuOf(one, `?guest=${guest}`)).data.calls, []);
  check([(await send(null, `/table-calls/${list.calls[0]._id}`, "PATCH", {})).status, (await call("COFFEE")).status], [401, 400]);
  await sql`insert into pos.table_calls (table_id, table_name, kind, guest_id, created_at) values (${two.id}, 'Garden', 'BILL', 'x', now() - interval '3 hours')`;
  check([(await api(anu, "/table-orders")).calls.length, (await call("BILL", two)).status, (await api(anu, "/table-orders")).calls.length], [0, 201, 1], "An old call is dropped");
  for (let i = 0; i < 10; i++) { await sql`update pos.table_calls set done_at = now()`; await call("STAFF", two); }
  await sql`update pos.table_calls set done_at = now()`;
  await call("STAFF", two); await sql`update pos.table_calls set done_at = now()`;
  check((await call("STAFF", two)).status, 429, "Not all evening");
  await sql`delete from pos.table_calls`;
  await sentTo(99999 && pushes.length);

  const place = async (items, shownTotal, table = one, from = guest, name = "Nila") => api(null, `/table/${table.code}`, "POST", { requestId: randomUUID(), guest: from, name, note: "", shownTotal, items });
  const k = (quantity) => ({ productId: karikku._id, quantity });
  const m = (quantity) => ({ productId: mango._id, variantId: mango.variants[0]._id, addonIds: [], quantity });
  const act = (id, action) => send(anu, `/table-orders/${id}`, "PATCH", action);
  const cancel = (id, from = guest) => send(null, `/table/${one.code}`, "PATCH", { guest: from, cancel: id });
  const a = await place([k(1)], 80);
  check((await cancel(a._id, other)).status, 409, "Only your own");
  check([(await cancel(a._id)).data.status, (await cancel(a._id)).data.status], ["CANCELLED", "CANCELLED"], "Sent twice after a lost reply");
  const late = await act(a._id, { action: "accept" });
  check([late.status, late.message], [409, "The customer cancelled this order"]);
  const b = await place([k(3), m(1)], 330);
  await act(b._id, { action: "accept" });
  check((await cancel(b._id)).status, 409, "Too late once accepted");

  // ---- Another table ----
  const c = await place([k(1)], 80, two, other, "Ravi");
  await act(c._id, { action: "accept" });
  const move = (ids, to) => send(anu, "/table-orders/move", "PATCH", { ids, to });
  check([(await move([b._id], "zzzzzzz9")).status, (await move([b._id, a._id], two.id)).status], [409, 409], "All of them or none");
  check((await sql`select table_name from pos.table_orders where _id = ${b._id}`)[0].tableName, "Table 1");
  check((await move([b._id], two.id)).status, 200);
  check((await api(anu, "/table-orders")).orders.map((o) => o.tableName), ["Garden", "Garden"], "Joined");
  check((await menuOf(one, `?guest=${guest}`)).data.orders.length, 2, "The phone still sees its orders");

  // ---- Friends pay apart ----
  const bill = (ids, shownTotal, more) => send(anu, "/table-orders", "POST", { requestId: randomUUID(), ids, shownTotal, paymentMethod: "Cash", ...more });
  const part = { requestId: randomUUID(), quantities: { [b._id]: [2, 0] } };
  check((await bill([b._id], 160, { quantities: { [b._id]: [4, 0] } })).status, 409, "Not more than was ordered");
  check((await bill([b._id], 0, { quantities: { [b._id]: [0, 0] } })).status, 400);
  const [p1, p2] = await Promise.all([bill([b._id], 160, part), bill([b._id], 160, part)]);
  check([p1.status, p1.data._id === p2.data._id, p1.data.items.length], [201, true, 1], "Sent twice, paid once");
  let [left] = (await api(anu, "/table-orders")).orders.filter((o) => o._id === b._id);
  check([left.paid, left.status, left.total], [[2, 0], "ACCEPTED", 330]);
  check([(await act(b._id, { action: "decline", reason: "x" })).message, (await act(b._id, { action: "update", quantities: [1, 1] })).status], ["Part of this order is paid. Take off only what is left", 409]);
  check((await bill([b._id, c._id], 330)).status, 409, "Not at the full price again");
  check((await bill([b._id, c._id], 170, { quantities: { [b._id]: [1, 1], [c._id]: [0] } })).status, 201);
  check((await api(anu, "/table-orders")).orders.map((o) => o._id), [c._id], "Fully paid leaves the list");
  check((await bill([c._id], 80)).status, 201);
  const [sums] = await sql`select sum(total) as total, count(*) as n from pos.sales`;
  check([sums.total, sums.n], [410, 3], "Every drink once");
  const f = await place([k(2), m(1)], 250);
  await act(f._id, { action: "accept" });
  await bill([f._id], 80, { quantities: { [f._id]: [1, 0] } });
  check((await act(f._id, { action: "update", quantities: [1, 0] })).data.status, "BILLED", "Nothing left to pay");

  // ---- Packing and delivery ----
  const orderTypes = { enabled: true, types: ["Counter", "Takeaway", "Delivery"], charges: [{ type: "Takeaway", label: "Packing charge", amount: 5, per: "ITEM" }, { type: "Delivery", label: "Delivery charge", amount: 40, per: "BILL" }] };
  await saveSettings({ orderTypes });
  const { charges: _charges, ...older } = orderTypes;
  await saveSettings({ orderTypes: older });
  check((await api(anu, "/settings")).orderTypes.charges.length, 2, "Kept when an older page saves");
  const sell = (changes) => send(anu, "/sales", "POST", { requestId: randomUUID(), items: [k(2)], discount: { type: "fixed", value: 0 }, paymentMethod: "Cash", ...changes });
  const packed = await sell({ orderType: "Takeaway", shownTotal: 170 });
  check([packed.status, packed.data.charge, packed.data.total], [201, { label: "Packing charge", per: "ITEM", each: 5, amount: 10 }, 170]);
  check((await sell({ orderType: "Takeaway", shownTotal: 160 })).reason, "PRICES_CHANGED");
  check((await sell({ orderType: "Takeaway", shownTotal: 160, skipCharge: true })).data.charge, undefined);
  const due = new Date(Date.now() + 86400000).toISOString(), customer = { name: "Nila", phone: "9876543210" };
  const later = await api(anu, "/advance-orders", "POST", { requestId: randomUUID(), dueAt: due, customer, items: [k(2)], discount: { type: "fixed", value: 0 }, orderType: "Takeaway", shownTotal: 170 });
  const edit = async (changes) => (await api(anu, `/advance-orders/${later._id}`, "PATCH", { action: "update", dueAt: due, customer, orderType: "Takeaway", note: "", quantities: [3], ...changes })).order;
  check((await edit()).total, 255, "Packing for three");
  check((await edit({ orderType: "Delivery" })).total, 280);
  const none = await edit({ orderType: "Counter" });
  check([none.total, none.charge], [240, undefined]);
  await edit({ orderType: "Delivery" });
  check((await api(anu, `/advance-orders/${later._id}`, "PATCH", { action: "bill", balance: 280, paymentMethod: "Cash" })).sale.charge.amount, 40);
  const g = await place([k(1)], 80);
  await act(g._id, { action: "accept" });
  check([(await bill([g._id], 80, { orderType: "Takeaway" })).status, (await bill([g._id], 85, { orderType: "Takeaway" })).data.charge.amount], [409, 5]);

  // ---- The owner's phone ----
  await insertRows(sql, "users", [{ name: "Boss", username: "boss", passwordHash, role: "ADMIN", active: true }]);
  const boss = await login("boss");
  await api(owner, "/push-devices", "POST", { token: phoneOwner });
  await api(boss, "/push-devices", "POST", { token: phoneBoss });
  await sentTo(0);
  const giveBack = (id, body) => api(owner, `/sales/${id}`, "PATCH", body);
  await giveBack(p1.data._id, { status: "CANCELLED", reason: "Wrong table" });
  check((await sentTo(0)).length, 0, "Off until turned on");
  await saveSettings({ ownerAlerts: { refunds: true, cash: true } });
  const returned = await giveBack(packed.data._id, { requestId: randomUUID(), items: [{ line: 0, quantity: 1 }], reason: "Spilled", billTotal: 170 });
  check([returned.total, returned.charge.amount], [85, 5], "Packing of the returned one goes back");
  let told = await sentTo(1);
  check(told.map((p) => [p.token, p.notification, p.data.path, p.android.notification.channel_id, p.android.notification.tag.startsWith("owner-")]), [[phoneBoss, { title: `₹85 given back on ${returned.invoiceNumber}`, body: "1 × Karikku · Spilled · Owner" }, `/sales/${returned._id}`, "owner-alerts", true]], "The other admin only: not staff, not the person who did it");
  await giveBack(returned._id, { status: "REFUNDED", reason: "All of it" });
  check((await sentTo(1)).map((p) => p.notification.title), [`Bill ${returned.invoiceNumber} refunded · ₹85`]);
  const now = (await api(owner, "/day-sessions")).current;
  await api(owner, "/day-sessions", "POST", { action: "close", sessionId: day._id, actualCash: now.expectedCash - 20, differenceReason: "Unknown" }).catch(async () => {
    const { differenceReasons } = await import("../src/lib/day-closing.js");
    return api(owner, "/day-sessions", "POST", { action: "close", sessionId: day._id, actualCash: now.expectedCash - 20, differenceReason: differenceReasons[0] });
  });
  told = await sentTo(1);
  check([told.length, told[0].notification.title, told[0].data.path], [1, "Cash short by ₹20", "/day-closing"]);
  check((await call("STAFF")).status, 409, "The shop is closed");
  await api(owner, "/day-sessions", "POST", { action: "open", openingCash: (now.expectedCash - 20) });

  // ---- Reports ----
  const report = await api(owner, "/reports?view=insights").catch(() => api(owner, "/reports"));
  const garden = report.tables.find((row) => row.name === "Garden"), first = report.tables.find((row) => row.name === "Table 1");
  check([garden.sales, garden.bills, garden.orders, first.cancelled, typeof garden.acceptSeconds], [250, 2, 2, 1, "number"], "A cancelled bill does not count");
  check(report.salesExtras.charges, 45);

  // ---- The menu's own order and labels ----
  const labelled = { name: "Lime soda", categoryId: juice._id, basePrice: 40, active: true, available: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [] };
  check((await send(owner, `/products/${lime._id}`, "PATCH", { ...labelled, labels: ["New", "new"] })).status, 400);
  await api(owner, `/products/${lime._id}`, "PATCH", { ...labelled, labels: ["No sugar", "Spicy"] });
  await api(owner, `/products/${lime._id}`, "PATCH", labelled);
  const names = async () => { const { data } = await menuOf(one); return [data.categories.map((x) => x.name), data.products.map((x) => x.name)]; };
  check(await names(), [["Juice", "Packs"], ["Family pack", "Karikku", "Lime soda", "Mango shake"]], "By name at first");
  const family = (await menuOf(one)).data.products[0];
  check((await send(anu, "/products/order", "PATCH", { categories: [], products: [] })).status, 403);
  await api(owner, "/products/order", "PATCH", { categories: [packs._id, juice._id], products: [family._id, mango._id, lime._id] });
  check(await names(), [["Packs", "Juice"], ["Family pack", "Mango shake", "Lime soda", "Karikku"]], "New things go last");
  check((await menuOf(one)).data.products.find((p) => p.name === "Lime soda").labels, ["No sugar", "Spicy"], "Kept when an older page saves the product");
  check((await api(anu, "/products?view=pos&limit=100")).items.map((p) => p.name), ["Family pack", "Mango shake", "Lime soda", "Karikku"]);
  check((await api(anu, "/categories")).map((x) => x.name), ["Packs", "Juice"]);

  // ---- Paid before serving, or after ----
  const eater = randomUUID(), kitchenOn = { tokens: false, ticket: false, autoPrint: false, screen: true, orderScreen: false };
  const taken = async (quantity = 1) => { const order = await place([k(quantity)], 80 * quantity, one, eater); await act(order._id, { action: "accept" }); return order._id; };
  const onPage = async () => (await api(anu, "/table-orders")).orders.map((o) => [o._id, o.status]);
  const kitchenHas = async (id) => (await api(anu, "/kitchen")).orders.find((o) => o._id === id);
  const x = await taken();
  check((await act(x, { action: "served" })).status, 200, "After serving: served while unpaid");
  check([(await bill([x], 80)).status, await onPage()], [201, []], "Then paid, and gone from the page");
  await saveSettings({ qrMenu: qr({ payFirst: true }) });
  await saveSettings({ qrMenu: qr() });
  check((await api(anu, "/settings")).qrMenu.payFirst, true, "Kept when an older page saves");
  const y = await taken(2);
  const early = await act(y, { action: "served" });
  check([early.status, early.message], [409, "Take the payment first, then serve"]);
  check((await act(y, { action: "ready" })).status, 200, "It can be made");
  await bill([y], 80, { quantities: { [y]: [1] } });
  check((await act(y, { action: "served" })).status, 409, "Part paid is not paid");
  await bill([y], 80, { quantities: { [y]: [1] } });
  check(await onPage(), [[y, "BILLED"]], "Paid stays on the page until served");
  check([(await bill([y], 160)).status, (await act(y, { action: "decline", reason: "x" })).status], [409, 409], "Paid once, and not cancelled after");
  check([(await move([y], two.id)).status, (await api(anu, "/table-orders")).orders[0].tableName], [200, "Garden"], "Paid customers can change seats");
  check([(await act(y, { action: "served" })).status, await onPage()], [200, []]);
  check((await menuOf(one, `?guest=${eater}`)).data.orders[0].status, "BILLED");
  await saveSettings({ kitchen: kitchenOn });
  const z = await taken();
  check((await kitchenHas(z)).unpaid, true);
  await api(anu, `/kitchen/${z}`, "PATCH", { state: "ready" });
  const handed = await send(anu, `/kitchen/${z}`, "PATCH", { state: "collected" });
  check([handed.status, handed.message], [409, "This table has not paid yet"]);
  await api(anu, "/kitchen", "POST", { ids: [z] });
  check(await onPage(), [[z, "ACCEPTED"]]);
  check((await sql`select collected_at from pos.table_orders where _id = ${z}`)[0].collectedAt, undefined, "Clearing the kitchen does not serve it");
  const { data: zSale } = await bill([z], 80);
  check([(await kitchenHas(z)).unpaid, await onPage()], [false, [[z, "BILLED"]]]);
  await api(owner, `/sales/${zSale._id}`, "PATCH", { status: "CANCELLED", reason: "Left" });
  check(await onPage(), [], "A cancelled bill has nothing to serve");
  const w = await taken();
  await bill([w], 80);
  await api(anu, "/kitchen", "POST", { ids: [w] });
  check(await onPage(), [], "Handed over in the kitchen");
  await saveSettings({ qrMenu: qr({ payFirst: false }), kitchen: { ...kitchenOn, screen: false } });
  await sql`delete from pos.push_devices`;

  // ---- Browsers ----
  await mkdir("test-results", { recursive: true });
  browser = await chromium.launch({ headless: true });
  const errors = [];
  const open = async (key, cookie, path, viewport) => {
    const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
    context.setDefaultTimeout(15000);
    if (cookie) { const [name, value] = cookie.split("="); await context.addCookies([{ name, value, url: base }]); }
    const page = pages[key] = await context.newPage();
    page.on("pageerror", (error) => errors.push(`${key}: ${error.message}`));
    await page.goto(base + path);
    return page;
  };
  const shot = (key, file) => pages[key].screenshot({ path: `test-results/${file}.png` });
  const fits = async (key, message) => {
    // A size change lays the page out again first; then name what sticks out.
    await pages[key].waitForFunction(() => document.documentElement.scrollWidth <= innerWidth + 1, null, { timeout: 2000 }).catch(() => {});
    check(await pages[key].evaluate(() => (document.documentElement.scrollWidth <= innerWidth + 1 ? [] : [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map((e) => e.outerHTML.slice(0, 160)))), [], `No sideways scroll: ${message}`);
  };
  const desk = { width: 1280, height: 900 }, hand = { width: 360, height: 780 };


  // Arrange the menu, on a phone
  const admin = await open("admin", owner, "/products", hand);
  await admin.getByRole("button", { name: "Arrange the menu" }).click();
  const arrange = admin.getByRole("dialog", { name: "Arrange the menu" });
  await arrange.getByRole("button", { name: "Arrange Juice" }).click();
  for (let i = 0; i < 2; i++) await arrange.getByRole("button", { name: "Move Karikku up" }).click();
  await shot("admin", "service-arrange");
  // Drag it by its handle, over the one above
  const rows = arrange.locator(".menu-order-row"), order = () => rows.locator("span.truncate").allTextContents();
  check((await order()).slice(0, 3), ["Mango shake", "Karikku", "Lime soda"]);
  await admin.waitForTimeout(400);
  const from = await rows.nth(1).locator("[aria-hidden=true]").first().boundingBox(), to = await rows.nth(0).boundingBox();
  await admin.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await admin.mouse.down();
  for (let i = 1; i <= 12; i++) { await admin.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + ((to.y - from.y - 6) * i) / 12); await admin.waitForTimeout(30); }
  await admin.mouse.up();
  check((await order()).slice(0, 3), ["Karikku", "Mango shake", "Lime soda"], "Dragged to the top");
  await fits("admin", "Arrange the menu");
  await arrange.getByRole("button", { name: "Save order" }).click();
  await admin.getByText("Menu order saved").waitFor();
  check(await names(), [["Packs", "Juice"], ["Family pack", "Karikku", "Mango shake", "Lime soda"]]);
  // Labels in the product form
  await admin.goto(`${base}/products?edit=${karikku._id}`);
  const form = admin.getByRole("dialog", { name: "Edit product" });
  await form.getByRole("button", { name: "Bestseller" }).click();
  await form.getByLabel("Your own label").fill("Fresh today");
  await form.getByLabel("Your own label").press("Enter");
  await form.locator(".label-picker").scrollIntoViewIfNeeded();
  await shot("admin", "service-labels");
  await fits("admin", "the product form");
  await form.getByRole("button", { name: "Save changes" }).click();
  await admin.getByText("Product updated").waitFor();
  check((await sql`select labels from pos.products where _id = ${karikku._id}`)[0].labels, ["Bestseller", "Fresh today"]);
  // Settings
  await admin.goto(`${base}/settings?section=ordertypes`);
  await admin.getByLabel("Charge for Takeaway").fill("7");
  await admin.getByLabel("Order type 2").fill("Parcel");
  await admin.getByLabel("Charge for Parcel").scrollIntoViewIfNeeded();
  await shot("admin", "service-charges");
  await fits("admin", "settings");
  await admin.getByRole("button", { name: /^Save/ }).last().click();
  await admin.getByRole("region", { name: "Unsaved changes" }).waitFor({ state: "detached" });
  check((await api(owner, "/settings")).orderTypes.charges[0], { type: "Parcel", label: "Packing charge", amount: 7, per: "ITEM" }, "The charge follows the new name");
  await admin.goto(`${base}/settings?section=tables`);
  await admin.getByRole("switch", { name: "Call staff buttons" }).scrollIntoViewIfNeeded();
  await shot("admin", "service-calls-setting");
  await admin.getByRole("radio", { name: /^Before serving/ }).check();
  await admin.getByText("When do customers pay?").scrollIntoViewIfNeeded();
  await shot("admin", "service-pay-setting");
  await fits("admin", "the payment choice");
  await admin.getByRole("button", { name: /^Save changes/ }).click();
  await admin.getByRole("region", { name: "Unsaved changes" }).waitFor({ state: "detached" });
  check((await api(owner, "/settings")).qrMenu.payFirst, true);
  await saveSettings({ qrMenu: qr({ payFirst: false }) });
  await saveSettings({ orderTypes });

  // The customer's phone: call, order, cancel
  const staff = await open("staff", anu, "/pos", desk);
  await staff.getByRole("link", { name: "Orders" }).first().waitFor();
  const phone = await open("phone", null, `/t/${one.code}`, hand);
  await phone.locator(".product-labels", { hasText: "Bestseller" }).waitFor();
  await phone.getByRole("button", { name: "Bring the bill" }).click();
  await phone.getByRole("button", { name: "The bill is coming" }).waitFor();
  await staff.getByText("Table 1: bring the bill").waitFor();
  await shot("phone", "service-menu");
  await fits("phone", "the menu with buttons");
  const row = (name) => phone.locator(".table-product", { hasText: name }).filter({ hasNotText: name === "Family pack" ? "nothing" : "Family pack" });
  const send1 = async (count) => {
    await row("Lime soda").getByRole("button", { name: "Add Lime soda" }).click();
    for (let i = 1; i < count; i++) await row("Lime soda").getByRole("button", { name: "One more Lime soda" }).click();
    await phone.locator(".table-cart").click();
    await phone.getByRole("button", { name: "Send order" }).click();
    await phone.locator(".table-order", { hasText: "Waiting for our staff to accept" }).waitFor();
  };
  await sql`update pos.products set available = true`;
  await phone.reload();
  await send1(1);
  await phone.getByRole("button", { name: "Cancel order" }).click();
  await shot("phone", "service-cancel");
  await phone.getByRole("button", { name: "Yes, cancel" }).click();
  await phone.locator(".table-order", { hasText: "You cancelled this order" }).waitFor();
  await send1(3);
  await staff.goto(`${base}/orders`);
  const card = staff.locator(".table-card", { hasText: "Table 1" });
  await card.getByText("Wants the bill").waitFor();
  await shot("staff", "service-tables");
  await card.locator(".table-call").getByRole("button", { name: "Done" }).click();
  await card.locator(".table-call").waitFor({ state: "detached" });
  await phone.getByRole("button", { name: "Bring the bill" }).waitFor();
  await card.getByRole("button", { name: /^Accept/ }).click();
  await card.getByText("Being made").waitFor();
  // Move it to the garden
  await card.getByRole("button", { name: "Move or join Table 1" }).click();
  const moving = staff.getByRole("dialog", { name: "Move Table 1" });
  await moving.getByRole("button", { name: "Garden" }).click();
  await shot("staff", "service-move");
  await moving.getByRole("button", { name: "Move to Garden" }).click();
  const garden2 = staff.locator(".table-card", { hasText: "Garden" });
  await staff.setViewportSize(hand);
  await garden2.getByRole("button", { name: /^Bill Garden/ }).click();
  let box = staff.getByRole("dialog", { name: "Bill Garden" });
  await box.getByRole("button", { name: "Split between friends" }).click();
  await box.getByRole("button", { name: "One more Lime soda" }).click();
  await box.getByRole("button", { name: "Delivery", exact: true }).click();
  await shot("staff", "service-split-table");
  await fits("staff", "splitting a table's bill");
  await box.getByRole("button", { name: "Complete sale · ₹80.00" }).click();
  await staff.getByRole("button", { name: "Next person" }).click();
  box = staff.getByRole("dialog", { name: "Bill Garden" });
  await box.getByRole("button", { name: "One bill for all" }).click();
  await box.getByRole("button", { name: "Delivery", exact: true }).click();
  await box.getByLabel("Delivery charge").uncheck();
  await box.getByRole("button", { name: "Complete sale · ₹80.00" }).click();
  await staff.getByRole("button", { name: "Done" }).click();
  await staff.getByText("No orders right now").waitFor();
  await staff.setViewportSize(desk);

  // New sale: packing by itself, then three friends
  await staff.goto(`${base}/pos`);
  const sale = staff.locator("#current-sale"), tile = (name) => staff.locator(".pos-product-card", { hasText: name }).filter({ hasNotText: "Family pack" });
  await tile("Karikku").waitFor();
  check((await staff.locator(".pos-product-card").allTextContents()).map((text) => ["Family pack", "Karikku", "Mango shake", "Lime soda"].find((name) => text.includes(name))), ["Family pack", "Karikku", "Mango shake", "Lime soda"], "New sale follows the menu order");
  await tile("Karikku").click();
  await sale.getByText("Karikku").first().waitFor();
  await tile("Karikku").click();
  await tile("Lime soda").click();
  await sale.getByRole("button", { name: "Delivery", exact: true }).click();
  await sale.getByRole("button", { name: "Charge ₹240.00" }).waitFor();
  await sale.getByRole("button", { name: "Take off Delivery charge" }).click();
  await sale.getByRole("button", { name: "Charge ₹200.00" }).waitFor();
  await sale.getByRole("button", { name: "Add Delivery charge" }).click();
  await sale.getByRole("button", { name: "Split bill" }).click();
  let splitting = staff.getByRole("dialog", { name: "Split the bill" });
  await splitting.getByRole("button", { name: "One more Karikku" }).click();
  await splitting.getByText("₹120.00").waitFor();
  await shot("staff", "service-split");
  await splitting.getByRole("button", { name: "Take this part" }).click();
  await sale.getByText("One part of a split bill").waitFor();
  await sale.getByRole("button", { name: "Undo split" }).click();
  await sale.getByRole("button", { name: "Charge ₹240.00" }).waitFor();
  await sale.getByRole("button", { name: "Split bill" }).click();
  await splitting.getByRole("button", { name: "One more Karikku" }).click();
  await splitting.getByRole("button", { name: "Take this part" }).click();
  await sale.getByText("One part of a split bill").waitFor();
  await shot("staff", "service-split-cart");
  await staff.reload();
  await sale.getByRole("button", { name: "Charge ₹120.00" }).click();
  const payment = staff.getByRole("dialog", { name: "Payment" });
  await payment.getByText("Delivery charge").waitFor();
  await payment.getByRole("button", { name: /^Complete sale/ }).click();
  await staff.locator(".receipt-total", { hasText: "Delivery charge" }).first().waitFor({ state: "attached" });
  await shot("staff", "service-receipt");
  await staff.getByRole("button", { name: "Next person" }).click();
  await sale.getByRole("button", { name: "Charge ₹120.00" }).click();
  await payment.getByRole("button", { name: /^Complete sale/ }).click();
  await staff.getByRole("button", { name: "New sale", exact: true }).last().click();
  await sale.getByText("Nothing on this sale yet").waitFor();
  check((await sql`select total, charge->>'amount' as charge from pos.sales order by created_at desc limit 2`).map((x) => [x.total, x.charge]), [[120, undefined], [120, "40"]], "Delivery is paid once");

  // Reports and the spoken numbers
  await admin.goto(`${base}/reports?tab=sales`);
  if (!(await admin.locator(".report-tables").count())) await admin.getByRole("tab", { name: "Sales" }).or(admin.getByRole("button", { name: "Sales", exact: true })).first().click().catch(() => {});
  await admin.locator(".report-tables").scrollIntoViewIfNeeded();
  await shot("admin", "service-report");
  await fits("admin", "the table report");
  await saveSettings({ kitchen: { tokens: true, ticket: false, autoPrint: false, screen: true, orderScreen: true } });
  const { data: token } = await sell({ shownTotal: 160 });
  const screen = await open("screen", anu, "/orders-ready", desk);
  await screen.evaluate(() => { window.said = []; window.speechSynthesis.speak = (words) => window.said.push(words.text); });
  await screen.getByRole("button", { name: "Say the numbers aloud" }).click();
  await screen.getByText(String(token.tokenNumber), { exact: true }).first().waitFor();
  await api(anu, `/kitchen/${token._id}`, "PATCH", { state: "ready" });
  await screen.waitForFunction((n) => window.said.includes(`Token ${n} is ready`), token.tokenNumber);
  check((await screen.evaluate(() => window.said)).length, 2, "Said once");
  await screen.getByRole("button", { name: `Call token ${token.tokenNumber} again` }).click();
  await screen.waitForFunction(() => window.said.length === 3);
  await saveSettings({ kitchen: { tokens: true, ticket: false, autoPrint: false, screen: true, orderScreen: true, sayTimes: 3 } });
  const { data: thrice } = await sell({ shownTotal: 160 });
  await screen.getByText(String(thrice.tokenNumber), { exact: true }).first().waitFor();
  await api(anu, `/kitchen/${thrice._id}`, "PATCH", { state: "ready" });
  await screen.waitForFunction(() => window.said.length >= 6);
  check((await screen.evaluate(() => window.said)).slice(3), Array(3).fill(`Token ${thrice.tokenNumber} is ready`), "Said three times when chosen");
  await shot("screen", "service-voice");
  // Paid first, on the Orders page and the customer's phone
  await saveSettings({ qrMenu: qr({ payFirst: true }), kitchen: { ...kitchenOn, screen: false } });
  await place([k(2)], 160, one, await phone.evaluate(() => JSON.parse(localStorage.getItem("karikku:table-guest")).id));
  await phone.reload();
  await phone.getByText("Order here, then pay at the counter").waitFor();
  await staff.setViewportSize(hand);
  await staff.goto(`${base}/orders`);
  const table1 = staff.locator(".table-card", { hasText: "Table 1" });
  await table1.getByRole("button", { name: /^Accept/ }).click();
  await table1.getByText("Not paid").waitFor();
  check(await table1.getByRole("button", { name: "Served" }).count(), 0, "Not offered before payment");
  await shot("staff", "service-pay-first");
  await fits("staff", "an unpaid order");
  await phone.getByText("Accepted. Please pay at the counter").waitFor();
  await shot("phone", "service-pay-phone");
  await table1.getByRole("button", { name: /^Bill Table 1/ }).click();
  await staff.getByRole("dialog", { name: "Bill Table 1" }).getByRole("button", { name: /^Complete sale/ }).click();
  await staff.getByRole("button", { name: "Done", exact: true }).click();
  await table1.getByText("Paid", { exact: true }).waitFor();
  check(await table1.getByRole("button", { name: /^Bill/ }).count(), 0);
  await phone.getByText("Paid. We are making it").waitFor();
  await shot("staff", "service-paid");
  await table1.getByRole("button", { name: "Served" }).click();
  await table1.waitFor({ state: "detached" });
  await phone.getByText("Paid. Thank you!").first().waitFor();
  check(errors, [], "No page errors");
  console.log(`Service: ${checks} checks passed`);
} catch (error) {
  console.error(error);
  await mkdir("test-results", { recursive: true });
  for (const [key, page] of Object.entries(pages)) await page.screenshot({ path: `test-results/service-failure-${key}.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  google.close();
  await database?.stop();
}
