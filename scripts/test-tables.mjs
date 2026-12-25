// The QR menu: a customer's phone with no sign-in, staff accepting and billing,
// the kitchen screen and the printed codes. Uses a disposable database and
// needs a production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const port = 3135, base = `http://localhost:${port}`;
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
  await new Promise((done) => google.listen(3136, done));
  database = await startTestDatabase();
  const { sql } = database, password = randomUUID().slice(0, 12), passwordHash = await bcrypt.hash(password, 10);
  await insertRows(sql, "users", [
    { name: "Owner", username: "owner", passwordHash, role: "ADMIN", active: true },
    { name: "Anu", username: "anu", passwordHash, role: "CASHIER", active: true },
  ]);
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(port)], { windowsHide: true, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, DATABASE_URL: database.url, JWT_SECRET: randomUUID().repeat(2), FCM_ENDPOINT: "http://localhost:3136", FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: "shop-test", client_email: "push@shop-test", token_uri: "http://localhost:3136/token", private_key: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }) }) } });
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

  // ---- What a phone can see ----
  check([(await menuOf(one)).status, (await send(null, "/table-orders")).status], [404, 401], "Off until turned on; staff list needs a sign-in");
  await saveSettings({ qrMenu: qr(), kitchen: { tokens: true, ticket: true, autoPrint: false, screen: true } });
  check([(await send(null, "/table/wrongcode123")).status, (await send(null, "/table/x")).status, (await send(null, "/settings")).status], [404, 404, 401]);
  const first = await menuOf(one), menu = first.data, raw = JSON.stringify(first);
  check([first.status, menu.table, menu.open, menu.ordering, menu.categories.map((c) => c.name)], [200, "Table 1", false, true, ["Juice", "Packs"]]);
  check(menu.products.map((p) => [p.name, p.available]), [["Family pack", false], ["Karikku", true], ["Lime soda", false], ["Mango shake", true]], "A pack with something sold out is sold out");
  ok(!/cost|shop@upi|gardencode|Hidden/i.test(raw), "No costs, UPI ID, other tables or hidden products");
  check((await api(anu, "/settings")).qrMenu, { enabled: true, ordering: true, calls: false, payFirst: false, tables: [] }, "Codes are for admins");

  // ---- Ordering ----
  const large = mango.variants[1]._id, guest = randomUUID(), other = randomUUID();
  const order = (changes) => ({ requestId: randomUUID(), guest, name: "Nila", note: "", shownTotal: 310, items: [{ productId: karikku._id, quantity: 2, note: "no ice" }, { productId: mango._id, variantId: large, addonIds: [mango.addons[0]._id], quantity: 1 }], ...changes });
  const place = (body, table = one) => send(null, `/table/${table.code}`, "POST", body);
  check((await place(order())).status, 409, "The register is closed");
  await api(owner, "/day-sessions", "POST", { action: "open", openingCash: 1000 });
  // Two phones are signed in, one of them no longer has the app
  const phoneA = "phone-a:".padEnd(60, "x"), phoneGone = "gone-b:".padEnd(60, "y");
  check((await send(null, "/push-devices", "POST", { token: phoneA })).status, 401);
  check((await send(anu, "/push-devices", "POST", { token: "short" })).status, 400);
  await api(anu, "/push-devices", "POST", { token: phoneA });
  await api(anu, "/push-devices", "POST", { token: phoneA });
  await api(owner, "/push-devices", "POST", { token: phoneGone });
  const same = order(), [a, b] = await Promise.all([place(same), place(same)]);
  check([a.data._id === b.data._id, a.data.total, a.data.status], [true, 310, "NEW"], "Sent twice, taken once");
  for (let i = 0; i < 40 && (pushes.length < 2 || (await sql`select 1 from pos.push_devices`).length > 1); i++) await new Promise((r) => setTimeout(r, 100));
  const pushed = pushes.find((message) => message.token === phoneA);
  const { id: pushId, at, ...pushData } = pushed.data;
  check([typeof pushId, Math.abs(Date.now() - Number(at)) < 60000, pushed.android.ttl], ["string", true, "14400s"], "Says which order it is, and waits four hours for a phone without a connection");
  check([pushes.length, pushed.notification, pushData, pushed.android.priority, pushed.url, pushed.bearer], [2, { title: "New order from Table 1", body: "2 × Karikku, 1 × Mango shake · ₹310" }, { path: "/tables" }, "HIGH", "/v1/projects/shop-test/messages:send", "Bearer test-access"], "One notification for each phone, though the order came twice");
  check((await sql`select token from pos.push_devices`).map((row) => row.token), [phoneA], "A phone without the app is forgotten");
  // Signed out: no more notifications there.
  await sql`update pos.push_devices set token_version = token_version - 1`;
  pushes.length = 0;
  check((await place({ ...same, guest: other })).status, 409);
  const wrong = await place(order({ shownTotal: 1 }));
  check([wrong.status, wrong.reason], [409, "PRICES_CHANGED"], "Never another price than was shown");
  check((await place(order({ items: [{ productId: lime._id, quantity: 1 }], shownTotal: 40 }))).status, 409, "Sold out");
  check((await place(order({ items: [{ productId: karikku._id, quantity: 61 }], shownTotal: 4880 }))).status, 400, "Too many");
  check((await place(order({ price: 1 }))).status, 400);
  const mine = (await menuOf(one, `?guest=${guest}`)).data.orders;
  check([mine.length, mine[0].items[1].addons, (await menuOf(one, `?guest=${other}`)).data.orders.length, (await menuOf(two, `?guest=${guest}`)).data.orders.length], [1, ["Ice cream"], 0, 1], "Only your own orders, at any table");
  ok(!/cost|handledBy|requestId|guest/i.test(JSON.stringify(mine)), "Nothing private in an order");
  const small = (changes) => order({ items: [{ productId: karikku._id, quantity: 1 }], shownTotal: 80, ...changes });
  const many = await Promise.all(Array.from({ length: 7 }, () => place(small(), two)));
  check(many.map((r) => r.status).sort(), [201, 201, 201, 201, 201, 429, 429], "At most five waiting for each table");
  await new Promise((r) => setTimeout(r, 300));
  check(pushes.length, 0, "Nothing to a signed-out phone");
  await sql`delete from pos.table_orders where table_id = ${two.id}`;

  // ---- Staff ----
  const act = (id, body) => send(anu, `/table-orders/${id}`, "PATCH", body);
  const list = await api(anu, "/table-orders");
  check([list.orders.length, list.orders[0].items[0].unitCost, list.orders[0].guestId], [1, undefined, undefined]);
  check((await api(anu, "/kitchen")).orders.length, 0, "Not in the kitchen before it is accepted");
  const billing = (ids, shownTotal, changes) => ({ requestId: randomUUID(), ids, shownTotal, paymentMethod: "Cash", ...changes });
  check((await send(anu, "/table-orders", "POST", billing([a.data._id], 310))).status, 409, "Accept it first");
  const accepts = await Promise.all([act(a.data._id, { action: "accept" }), act(a.data._id, { action: "accept" })]);
  check(accepts.map((r) => r.status).sort(), [200, 409], "Accepted once");
  const cooking = (await api(anu, "/kitchen")).orders;
  check([cooking.length, cooking[0].invoiceNumber, cooking[0].customerName, cooking[0].items[0].note], [1, "Table 1", "Nila", "no ice"]);
  await api(anu, `/kitchen/${a.data._id}`, "PATCH", { state: "ready" });
  ok((await menuOf(one, `?guest=${guest}`)).data.orders[0].readyAt, "The phone hears it is ready");
  check((await act(a.data._id, { action: "update", quantities: [5, 1] })).status, 409, "Only fewer");
  check((await act(a.data._id, { action: "update", quantities: [0, 0] })).status, 400);
  check((await act(a.data._id, { action: "update", quantities: [1, 1] })).data.total, 230);
  const c = await place(small({ guest: other, name: "Ravi", items: [{ productId: karikku._id, quantity: 1, note: "no ice" }] })), d = await place(small({ guest: other }));
  await act(c.data._id, { action: "accept" });
  check((await act(d.data._id, { action: "decline", reason: "Sold out" })).status, 200);
  check((await menuOf(one, `?guest=${other}`)).data.orders.map((o) => [o.status, o.reason]), [["DECLINED", "Sold out"], ["ACCEPTED", ""]]);
  // The agreed price stays when the menu changes.
  await sql`update pos.products set base_price = 95 where _id = ${karikku._id}`;
  const e = await place(small({ shownTotal: 95 }), two);
  await act(e.data._id, { action: "accept" });
  check((await send(anu, "/table-orders", "POST", billing([a.data._id, e.data._id], 325))).status, 400, "One table at a time");
  check((await send(anu, "/table-orders", "POST", billing([a.data._id, c.data._id], 300))).status, 409);
  const pay = billing([a.data._id, c.data._id], 310, { cashReceived: 500, customer: { name: "Nila", phone: "9876543210" } });
  const [sold, again] = await Promise.all([send(anu, "/table-orders", "POST", pay), send(anu, "/table-orders", "POST", pay)]);
  check([sold.status, sold.data._id === again.data._id, sold.data.total, sold.data.tableName, sold.data.changeGiven, sold.data.tokenNumber], [201, true, 310, "Table 1", 190, undefined], "Billed once");
  check(sold.data.items.map((i) => [i.productName, i.quantity]), [["Karikku", 2], ["Mango shake", 1]], "Two orders, one line");
  const [saved] = await sql`select items->1->>'unitCost' as cost from pos.sales where _id = ${sold.data._id}`;
  check(Number(saved.cost), 54, "Costs are kept for the profit report");
  check([(await sql`select count(*) as n from pos.sales`)[0].n, (await api(owner, "/day-sessions")).current.expectedCash], [1, 1310]);
  check((await act(c.data._id, { action: "decline", reason: "x" })).status, 409, "Paid orders are closed");
  check((await api(anu, "/kitchen")).orders.map((o) => o.invoiceNumber).sort(), ["Garden", "Table 1", "Table 1"], "Paid first is still made, and the bill itself is not listed twice");
  await api(owner, `/sales/${sold.data._id}`, "PATCH", { status: "CANCELLED", reason: "Wrong table" });
  check((await api(anu, "/kitchen")).orders.map((o) => o.invoiceNumber), ["Garden"], "A cancelled bill is not made");
  await api(anu, "/kitchen", "POST", { ids: [e.data._id] });
  check((await api(anu, "/kitchen")).orders.length, 0);
  await saveSettings({ qrMenu: qr({ ordering: false }) });
  check([(await place(small({ shownTotal: 95 }))).status, (await menuOf(one)).data.ordering], [409, false], "Menu only");
  await saveSettings({ qrMenu: qr({ tables: [{ ...one, code: "newtablecode" }, two] }) });
  check((await menuOf(one)).status, 404, "An old code stops working");
  await sql`update pos.products set available = true, base_price = case when _id = ${karikku._id} then 80 else base_price end`;
  await sql`delete from pos.table_orders`;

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

  // Settings: turn it on, add a table, print
  await saveSettings({ qrMenu: { enabled: false, ordering: true, tables: [] } });
  const admin = await open("admin", owner, "/settings?section=tables", desk);
  // The phone's bottom bar: Tables while customers can order there, otherwise Products.
  const bar = (page) => page.locator(".bottom-bar a").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  const more = (page) => page.locator("#more-panel a").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
  check(await bar(admin), ["/dashboard", "/sales", "/pos", "/products"], "Products without table orders");
  // Like an Android phone: no Arial, so the font's stand-in cannot load.
  const noArial = await admin.evaluate(async () => {
    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-outfit"), style = document.createElement("style");
    style.textContent = `@font-face { font-family: ${family.split(",").pop()}; src: local("No Such Font"); }`;
    document.head.append(style);
    return document.fonts.load(`700 80px ${family}`).then(() => "", (error) => error.message);
  });
  ok(noArial, "The font check fails here as it does on Android");
  await admin.getByRole("switch", { name: "QR menu" }).click();
  for (let i = 0; i < 3; i++) await admin.getByRole("button", { name: "Add a table" }).click();
  await admin.getByLabel("Table 3 name").fill("Garden");
  ok(await admin.getByRole("button", { name: "Download all" }).isDisabled(), "Unsaved codes are not given out");
  await admin.getByRole("button", { name: /^Save/ }).last().click();
  await admin.getByText("All changes saved").waitFor();
  await admin.getByLabel("Table 1 name").evaluate((field) => { window.field = field; field.scrollIntoView({ block: "center" }); });
  await admin.getByRole("link", { name: "Tables" }).first().waitFor();
  ok(await admin.evaluate(() => window.field.isConnected), "Turning it on does not rebuild the page");
  await shot("admin", "tables-settings");
  const { tables } = (await api(owner, "/settings")).qrMenu;
  check(tables.map((t) => t.name), ["Table 1", "Table 2", "Garden"]);
  // Download one card, and all of them
  const save = async (press, name, file) => {
    const [download] = await Promise.all([admin.waitForEvent("download"), press()]);
    check(download.suggestedFilename(), name);
    await download.saveAs(`test-results/${file}`);
    return readFile(`test-results/${file}`);
  };
  await admin.getByRole("button", { name: "QR code of Table 2" }).click();
  const picture = admin.getByRole("dialog", { name: "QR code for Table 2" });
  await picture.locator(".qr-picture").waitFor();
  await shot("admin", "tables-qr-modal");
  const png = await save(() => picture.getByRole("button", { name: "Download" }).click(), "QR Table 2.png", "tables-qr-card.png");
  check([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 1800]);
  await picture.getByRole("button", { name: /^Close/ }).click();
  const bundle = await save(() => admin.getByRole("button", { name: "Download all" }).click(), "Table QR codes.zip", "tables-qr-codes.zip");
  check(bundle.readUInt16LE(bundle.length - 12), 3, "Three pictures");
  await writeFile("test-results/tables-qr-link.txt", `${base}/t/${tables[1].code}`);

  await admin.setViewportSize(hand);
  await fits("admin", "settings on a phone");

  // Staff are told on any page
  const staff = await open("staff", anu, "/pos", desk);
  await staff.getByRole("link", { name: "Tables" }).waitFor();
  const phone = await open("phone", null, `/t/${tables[1].code}`, hand);
  await phone.locator(".table-name", { hasText: "Table 2" }).waitFor();
  await phone.waitForTimeout(400);
  await shot("phone", "tables-menu");
  await fits("phone", "the menu");
  const row = (name) => phone.locator(".table-product", { hasText: name });
  await row("Karikku").first().getByRole("button", { name: "Add Karikku" }).click();
  await row("Karikku").first().getByRole("button", { name: "One more Karikku" }).click();
  await row("Mango shake").getByRole("button", { name: "Add Mango shake" }).click();
  const sheet = phone.getByRole("dialog", { name: "Mango shake" });
  await sheet.getByText("Large").click();
  await sheet.getByText("Ice cream").click();
  await sheet.getByRole("button", { name: /Add to cart/ }).click();
  await phone.reload();
  await phone.locator(".table-cart", { hasText: "₹310" }).click();
  const cart = phone.getByRole("dialog", { name: "Your order" });
  await cart.locator(".table-cart-line").first().getByRole("button", { name: "Add a note" }).click();
  await cart.getByLabel("Note for Karikku").fill("no ice");
  await cart.getByLabel("Your name (optional)").fill("Nila");
  await shot("phone", "tables-cart");
  // The price changes while they choose: told, never charged silently.
  await sql`update pos.products set base_price = 85 where _id = ${karikku._id}`;
  await cart.getByRole("button", { name: "Send order" }).click();
  await cart.getByText("A price just changed").waitFor();
  await cart.getByText("₹320", { exact: true }).waitFor();
  // The reply is lost: sending again does not order twice.
  let lost = false;
  await phone.route("**/api/table/*", async (route) => {
    if (route.request().method() !== "POST" || lost) return route.continue();
    lost = true;
    await route.fetch();
    await route.abort();
  });
  await cart.getByRole("button", { name: "Send order" }).click();
  await cart.getByText("Unable to reach the server").waitFor();
  await cart.getByRole("button", { name: "Add more" }).click();
  await phone.locator(".table-cart").click();
  await cart.getByRole("button", { name: "Send order" }).click();
  await phone.locator(".table-order", { hasText: "Waiting for our staff to accept" }).waitFor();
  check((await sql`select count(*) as n from pos.table_orders`)[0].n, 1, "One order");
  await shot("phone", "tables-sent");
  await staff.getByText("New order from Table 2").waitFor();
  await staff.locator(".tables-waiting").first().waitFor();
  await admin.setViewportSize(hand);
  check(await bar(admin), ["/dashboard", "/sales", "/pos", "/tables"], "Tables with table orders");
  await admin.locator(".bottom-bar a[href='/tables'] .tables-waiting", { hasText: "1" }).waitFor();
  await admin.locator(".bottom-bar").getByRole("button", { name: "More" }).click();
  const links = await more(admin);
  check([links[0], links.includes("/tables")], ["/products", false], "Products moves to More");
  await fits("admin", "the bottom bar and More");
  await shot("admin", "tables-more-phone");
  const panel = admin.locator("#more-panel"), backToMore = admin.getByRole("button", { name: "Back to More" });
  check(await panel.evaluate((element) => element.scrollHeight <= element.clientHeight), true, "Everything in More without scrolling");
  // The new-order message lies over the top of the page for its 20 seconds.
  await admin.addStyleTag({ content: "[data-sonner-toaster] { display: none; }" });
  await shot("admin", "more-phone");
  await panel.getByRole("button", { name: "Close More" }).click();
  await panel.waitFor({ state: "detached" });
  await admin.locator(".bottom-bar").getByRole("button", { name: "More" }).click();
  for (const [name, path] of [["Customers", "customers"], ["Your account", "account"], ["Settings", "settings"]]) {
    await panel.getByRole("link", { name }).click();
    await admin.waitForURL(`**/${path}`);
    await panel.waitFor({ state: "detached" });
    await backToMore.waitFor();
    await fits("admin", `${name} with its way back`);
    if (name === "Customers") await shot("admin", "more-back-phone");
    if (name === "Settings") {
      await admin.getByRole("button", { name: "Checkout", exact: true }).click();
      await backToMore.waitFor({ state: "hidden" });
      await admin.getByRole("button", { name: "All settings" }).click();
    }
    await backToMore.click();
    await panel.locator("[aria-current=page]").waitFor();
    // The page already underneath: tapping it just closes More.
    await panel.locator("[aria-current=page]").click();
    await panel.waitFor({ state: "detached" });
    await backToMore.click();
  }
  // The phone's Back button returns to the menu, not to the page before it.
  await admin.goto(`${base}/dashboard`);
  await admin.addStyleTag({ content: "[data-sonner-toaster] { display: none; }" });
  const openMore = () => admin.locator(".bottom-bar").getByRole("button", { name: "More" }).click();
  for (const [name, path] of [["Products", "products"], ["Advance orders", "orders"], ["Customers", "customers"], ["Cash register", "day-closing"], ["Expenses", "expenses"], ["Reports", "reports"], ["Settings", "settings"], ["Users and roles", "users"], ["Your account", "account"]]) {
    if (!(await panel.count())) await openMore();
    await panel.getByRole("link", { name }).click();
    await admin.waitForURL(`**/${path}`);
    await panel.waitFor({ state: "detached" });
    await admin.goBack();
    await admin.waitForURL("**/dashboard");
    await panel.waitFor({ timeout: 5000 }).catch(() => assert.fail(`Back from ${name} did not open More`));
    checks += 1;
  }
  // Two pages from the menu, one after the other, with a refresh: one Back is enough.
  await panel.getByRole("link", { name: "Customers" }).click();
  await admin.waitForURL("**/customers");
  await backToMore.click();
  await panel.getByRole("link", { name: "Expenses" }).click();
  await admin.waitForURL("**/expenses");
  await admin.reload();
  await admin.addStyleTag({ content: "[data-sonner-toaster] { display: none; }" });
  await backToMore.waitFor();
  await admin.goBack();
  await admin.waitForURL("**/dashboard");
  await panel.waitFor();
  await panel.getByRole("button", { name: "Close More" }).click();
  // A page opened another way goes back the usual way.
  await admin.locator(".bottom-bar a[href='/sales']").click();
  await admin.waitForURL("**/sales");
  await admin.goBack();
  await admin.waitForURL("**/dashboard");
  check(await panel.count(), 0);
  await openMore();
  await admin.locator("#more-panel").getByRole("link", { name: "Products" }).click();
  await admin.waitForURL("**/products");
  await admin.locator(".bottom-bar a[href='/tables']").click();
  await admin.waitForURL("**/tables");
  await admin.locator(".bottom-bar a[href='/tables'][aria-current=page]").waitFor();
  await shot("admin", "tables-bar-phone");
  await shot("staff", "tables-toast");
  await staff.getByRole("button", { name: "Open", exact: true }).click();
  const card = staff.locator(".table-card", { hasText: "Table 2" });
  await card.getByText("no ice").waitFor();
  await shot("staff", "tables-staff-new");
  await card.getByRole("button", { name: /^Accept/ }).click();
  await card.getByText("Being made").waitFor();
  await phone.locator(".table-order", { hasText: "Accepted. We are making it" }).waitFor();
  const kitchen = await open("kitchen", anu, "/kitchen", desk);
  await kitchen.locator(".kitchen-order", { hasText: "Table 2" }).waitFor();
  await shot("kitchen", "tables-kitchen");
  await kitchen.getByRole("button", { name: "Order Table 2 is ready" }).click();
  await card.getByRole("button", { name: "Ready" }).waitFor({ state: "detached" });
  await phone.locator(".table-order", { hasText: "Ready" }).waitFor();
  await card.getByRole("button", { name: "Print kitchen ticket" }).click();
  await staff.locator(".kitchen-ticket").getByText("Table 2").waitFor();
  await staff.getByRole("dialog", { name: "Kitchen ticket" }).getByRole("button", { name: "Close", exact: true }).click();
  await staff.setViewportSize(hand);
  await fits("staff", "Tables on a phone");
  await shot("staff", "tables-staff-phone");
  await staff.setViewportSize(desk);
  await card.getByRole("button", { name: /^Bill Table 2/ }).click();
  const box = staff.getByRole("dialog", { name: "Bill Table 2" });
  await shot("staff", "tables-bill");
  await box.getByRole("button", { name: "Complete sale · ₹320.00" }).click();
  await staff.getByText("Sale complete").first().waitFor();
  await staff.locator(".receipt-table", { hasText: "Table 2" }).first().waitFor({ state: "attached" });
  await staff.getByRole("button", { name: "Done" }).click();
  await staff.getByText("Nothing from the tables").waitFor();
  await staff.goto(`${base}/sales`);
  await staff.getByText("Table 2").first().waitFor();
  await shot("staff", "tables-sales");
  await phone.setViewportSize({ width: 820, height: 1100 });
  await fits("phone", "the menu on a tablet");
  const bad = await open("bad", null, "/t/wrongcode123", hand);
  await bad.getByText("This QR code is not in use").waitFor();
  check(errors, [], "No page errors");
  console.log(`Tables: ${checks} checks passed`);
} catch (error) {
  console.error(error);
  await mkdir("test-results", { recursive: true });
  for (const [key, page] of Object.entries(pages)) await page.screenshot({ path: `test-results/tables-failure-${key}.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  google.close();
  await database?.stop();
}
