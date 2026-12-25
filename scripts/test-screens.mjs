// Kitchen screen, "Order ready" screen, customer display, sales forecast and
// quick cash buttons, in real browsers side by side. Uses a disposable database
// and needs a production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { businessDate } from "../src/lib/dates.js";

const port = 3133, base = `http://localhost:${port}`;
let database, server, browser, checks = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
async function send(cookie, path, method = "GET", body) {
  const response = await fetch(`${base}/api${path}`, { method, headers: { "Content-Type": "application/json", Origin: base, ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, headers: response.headers, ...(await response.json()) };
}
const pages = {};
try {
  database = await startTestDatabase();
  const { sql } = database, password = randomUUID().slice(0, 12), passwordHash = await bcrypt.hash(password, 10);
  await insertRows(sql, "users", [
    { name: "Owner", username: "owner", passwordHash, role: "ADMIN", active: true },
    { name: "Anu", username: "anu", passwordHash, role: "CASHIER", active: true },
    { name: "Ravi", username: "ravi", passwordHash, role: "CASHIER", active: true },
    { name: "Screens", username: "screens", passwordHash, role: "CASHIER", active: true },
  ]);
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(port)], { windowsHide: true, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, DATABASE_URL: database.url, JWT_SECRET: randomUUID().repeat(2) } });
  for (let i = 0; i < 80 && !(await fetch(`${base}/login`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
  const login = async (username) => (await send(null, "/auth/login", "POST", { username, password })).headers.get("set-cookie").split(";")[0];
  const [owner, anu, ravi, tv] = await Promise.all(["owner", "anu", "ravi", "screens"].map(login));
  const api = async (...args) => { const result = await send(...args); assert.ok(result.success, `${args[1]}: ${result.message}`); return result.data; };
  const category = await api(owner, "/categories", "POST", { name: "Juice", active: true });
  const makeProduct = (value) => api(owner, "/products", "POST", { categoryId: category._id, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [], ...value });
  const karikku = await makeProduct({ name: "Karikku", basePrice: 80 });
  const mango = await makeProduct({ name: "Mango", basePrice: 80, variantsEnabled: true, variants: [{ name: "Large", price: 100 }], addonsEnabled: true, addons: [{ name: "Nuts", price: 20 }] });
  const saveSettings = async (changes) => {
    const { _id, createdAt, updatedAt, loyaltyEnabled, lastIssuedSequence, ...current } = await api(owner, "/settings");
    return api(owner, "/settings", "PATCH", { ...current, businessName: "Karikku Juice Shop", upiId: "shop@upi", ...changes });
  };
  const bill = (items, changes = {}) => ({ requestId: randomUUID(), items: items.map(([product, quantity, extra]) => ({ productId: product._id, quantity, ...extra })), discount: { type: "fixed", value: 0 }, paymentMethod: "UPI", ...changes });
  const sell = (cookie, body) => api(cookie, "/sales", "POST", body);
  const day = await api(owner, "/day-sessions", "POST", { action: "open", openingCash: 100 });

  // Off until chosen, and signed-out visitors see nothing
  check([(await send(null, "/kitchen")).status, (await send(null, "/order-board")).status, (await send(null, "/customer-display")).status], [401, 401, 401]);
  await sell(anu, bill([[karikku, 1]]));
  check((await api(tv, "/kitchen")), { enabled: false, orders: [] });
  check((await api(tv, "/order-board")).enabled, false);
  check((await api(tv, "/customer-display")).enabled, false);
  await api(anu, "/customer-display", "POST", { phase: "idle" });
  check((await sql`select count(*)::int as n from pos.counter_displays`)[0].n, 0, "Nothing is stored while it is off");
  await saveSettings({ kitchen: { tokens: false, ticket: false, autoPrint: true, screen: true, orderScreen: true, customerDisplay: true } });
  check((await api(tv, "/order-board")).enabled, false, "No token numbers, no order screen");
  check((await api(tv, "/kitchen")).orders[0].token, "", "Works with bill numbers too");
  await saveSettings({ kitchen: { tokens: true, ticket: false, autoPrint: true } });
  check((await api(owner, "/settings")).kitchen, { tokens: true, ticket: false, autoPrint: true, screen: true, orderScreen: true, customerDisplay: true, sayTimes: 1, menuBook: false, menuTheme: "standard" }, "An older Settings page keeps the screens");
  await api(tv, "/kitchen", "POST", { ids: (await api(tv, "/kitchen")).orders.map((o) => o._id) });
  check((await api(tv, "/kitchen")).orders, []);

  // What reaches the kitchen
  const one = await sell(anu, bill([[mango, 2, { variantId: mango.variants[0]._id, addonIds: [mango.addons[0]._id], note: "Less ice" }]], { customer: { name: "Fathima", phone: "9876543210" } }));
  const two = await sell(anu, bill([[karikku, 1]]));
  let orders = (await api(tv, "/kitchen")).orders;
  check(orders.map((o) => [o.token, o.items, o.customerName, o.readyAt]), [
    ["1", [{ name: "Mango", size: "Large", combo: [], addons: ["Nuts"], note: "Less ice", quantity: 2 }], "Fathima", null],
    ["2", [{ name: "Karikku", size: "", combo: [], addons: [], note: "", quantity: 1 }], "", null],
  ]);
  ok(!/9876543210|total|price|payment/i.test(JSON.stringify(orders)), "No prices or phone numbers in the kitchen");
  const state = (sale, value) => send(tv, `/kitchen/${sale._id}`, "PATCH", { state: value });
  check((await state(one, "ready")).status, 200);
  check(await api(tv, "/order-board"), { enabled: true, name: "Karikku Juice Shop", sayTimes: 1, preparing: ["2"], ready: ["1"] });
  await state(two, "ready");
  check((await api(tv, "/order-board")).ready, ["2", "1"], "Newest first");
  await state(one, "waiting");
  check((await api(tv, "/order-board")).preparing, ["1"], "Undo");
  await state(two, "collected");
  check((await api(tv, "/order-board")).ready, []);
  await api(owner, `/sales/${one._id}`, "PATCH", { status: "CANCELLED", reason: "Changed mind" });
  check((await api(tv, "/kitchen")).orders, [], "A cancelled bill leaves the kitchen");
  check((await state(one, "ready")).status, 409);
  check((await state(two, "eaten")).status, 400);
  const old = await sell(anu, bill([[karikku, 1]]));
  await sql`update pos.sales set ready_at = now() - interval '16 minutes' where _id = ${old._id}`;
  check((await api(tv, "/order-board")).ready, [], "A forgotten one leaves by itself");
  await sql`update pos.sales set ready_at = null, created_at = now() - interval '5 hours' where _id = ${old._id}`;
  check((await api(tv, "/kitchen")).orders, []);
  // Offline bills: shown when sent soon after, not when sent hours later
  await sql`update pos.day_sessions set opened_at = now() - interval '3 hours'`;
  const anuId = (await api(anu, "/auth/me"))._id;
  const offline = (n, minutes) => { const body = bill([[karikku, 1]]); return { ...body, offline: { number: `OFF-KM-000${n}`, token: `KM${n}`, soldAt: new Date(Date.now() - minutes * 60000).toISOString(), cashierId: anuId, total: 80, tax: { enabled: false, rate: 0 }, items: [{ productId: karikku._id, productName: "Karikku", categoryId: category._id, categoryName: "Juice", addons: [], unitPrice: 80 }] } }; };
  const fresh = await sell(anu, offline(1, 5));
  await sell(anu, offline(2, 90));
  check((await api(tv, "/kitchen")).orders.map((o) => o.token), ["KM1"]);
  await state(fresh, "collected");

  // The customer display follows a counter
  const shown = (total) => ({ phase: "cart", items: [{ name: "Karikku", detail: "", quantity: 1, total }], lines: [], total });
  await api(anu, "/customer-display", "POST", shown(80));
  await api(ravi, "/customer-display", "POST", shown(50));
  const raviId = (await api(ravi, "/auth/me"))._id;
  check((await api(tv, "/customer-display")).state.total, 50, "The latest counter");
  check((await api(tv, `/customer-display?counter=${anuId}`)).state.total, 80);
  check((await api(tv, "/customer-display")).counters.map((c) => c.name), ["Anu", "Ravi"]);
  check((await send(anu, "/customer-display", "POST", { phase: "cart", upiId: "someone@else" })).status, 400, "The UPI ID only comes from Settings");
  await sql`update pos.counter_displays set updated_at = now() - interval '4 minutes' where user_id = ${raviId}`;
  check((await api(tv, `/customer-display?counter=${raviId}`)).state, { phase: "idle" });
  await sql`delete from pos.counter_displays`;

  // ---- Browsers ----
  await mkdir("test-results", { recursive: true });
  browser = await chromium.launch({ headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
  const errors = [];
  const open = async (key, cookie, path, viewport) => {
    const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
    context.setDefaultTimeout(15000);
    const [name, value] = cookie.split("=");
    await context.addCookies([{ name, value, url: base }]);
    const page = pages[key] = await context.newPage();
    page.on("pageerror", (error) => errors.push(`${key}: ${error.message}`));
    await page.goto(base + path);
    return page;
  };
  const tablet = { width: 1280, height: 800 };
  const [pos, kitchen, board, display] = await Promise.all([
    open("pos", anu, "/pos", tablet), open("kitchen", tv, "/kitchen", tablet),
    open("board", tv, "/orders-ready", { width: 1920, height: 1080 }), open("display", tv, "/customer-display", tablet),
  ]);
  const shot = (key, file) => pages[key].screenshot({ path: `test-results/${file}.png` });
  const fits = async (key, message) => ok(await pages[key].evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `No sideways scroll: ${message}`);
  await kitchen.getByText("Nothing to make").waitFor();
  await board.getByText("Your number shows here").waitFor();
  await display.getByText("Welcome! Your order shows here.").waitFor();
  await shot("display", "screen-customer-idle");
  await kitchen.getByRole("button", { name: "Turn sound on" }).click();
  await kitchen.getByRole("button", { name: "Turn sound off" }).waitFor();

  const tile = (product) => pos.locator(".pos-product-card", { hasText: product }).getByRole("button").first();
  const cart = pos.locator("#current-sale"), payment = pos.getByRole("dialog", { name: "Payment", exact: true }), success = pos.getByRole("dialog", { name: "Sale complete" });
  await tile("Karikku").click();
  await display.getByRole("region", { name: "Your order" }).waitFor();
  await display.locator(".customer-total").getByText("₹80.00").waitFor();
  await tile("Karikku").click();
  await tile("Mango").click();
  const options = pos.getByRole("dialog", { name: /Mango/ });
  await options.getByText("Large").first().click();
  await options.getByText("Nuts").first().click();
  await options.getByRole("button", { name: /^Add/ }).last().click();
  await display.locator(".customer-total").getByText("₹280.00").waitFor();
  await display.getByText("Large · + Nuts").waitFor();
  await shot("display", "screen-customer-cart");
  await cart.getByRole("button", { name: /^Charge/ }).click();
  await payment.getByRole("button", { name: /Cash/ }).first().click();
  await display.getByText("Please pay in cash").waitFor();
  check(await payment.getByRole("region", { name: "Cash" }).locator("button").allTextContents(), ["Exact ₹280", "₹300", "₹400", "₹500"], "Quick cash amounts");
  await shot("pos", "quick-cash");
  await payment.getByRole("button", { name: /UPI/ }).first().click();
  await display.getByRole("img", { name: "UPI QR code for ₹280.00" }).waitFor();
  const box = await display.getByRole("img", { name: /UPI QR/ }).boundingBox();
  ok(box.width >= 220 && box.y >= 0 && box.y + box.height <= 800, `The whole QR code is on the screen: ${JSON.stringify(box)}`);
  await shot("display", "screen-customer-upi");
  await payment.getByRole("button", { name: /Cash/ }).first().click();
  await payment.getByRole("button", { name: "₹500.00" }).click();
  await payment.getByRole("button", { name: /^Complete sale/ }).click();
  const token = (await success.locator(".sale-token p").last().textContent()).trim();
  await display.locator(".customer-token").getByText(token, { exact: true }).waitFor();
  await display.getByText("Change").getByText("₹220.00").waitFor();
  await shot("display", "screen-customer-paid");
  const card = kitchen.locator(".kitchen-order");
  await card.getByText(token, { exact: true }).waitFor();
  await board.getByRole("region", { name: "Being made" }).getByText(token, { exact: true }).waitFor();
  await success.getByRole("button", { name: "New sale" }).click();

  // A full kitchen with waiting times
  await sell(anu, bill([[mango, 1, { variantId: mango.variants[0]._id, addonIds: [], note: "No sugar, extra cold" }], [karikku, 3]], { customer: { name: "Fathima", phone: "9876543210" } }));
  await sell(anu, bill([[karikku, 1]]));
  await sell(anu, bill([[karikku, 2]]));
  await sql`update pos.sales set created_at = now() - interval '12 minutes' where token_number = ${Number(token)}`;
  await sql`update pos.sales set created_at = now() - interval '6 minutes' where token_number = ${Number(token) + 1}`;
  await card.nth(3).waitFor();
  await kitchen.getByText("12 min").waitFor();
  await kitchen.getByRole("button", { name: `Order ${token} is ready` }).click();
  await kitchen.getByRole("button", { name: `Order ${Number(token) + 2} is ready` }).click();
  await kitchen.getByRole("region", { name: "Ready orders" }).getByText(token, { exact: true }).waitFor();
  const readyList = board.getByRole("region", { name: "Ready to collect" });
  await readyList.getByText(token, { exact: true }).waitFor();
  await readyList.getByText(String(Number(token) + 2), { exact: true }).waitFor();
  await Promise.all([shot("kitchen", "screen-kitchen"), shot("board", "screen-orders-ready")]);
  await kitchen.getByRole("button", { name: `Order ${token} was collected` }).click();
  await readyList.getByText(token, { exact: true }).waitFor({ state: "detached" });
  await kitchen.setViewportSize({ width: 360, height: 780 });
  await board.setViewportSize({ width: 390, height: 844 });
  await display.setViewportSize({ width: 390, height: 844 });
  await fits("kitchen", "kitchen on a phone");
  await fits("board", "orders on a phone");
  await Promise.all([shot("kitchen", "screen-kitchen-phone"), shot("board", "screen-orders-phone")]);
  await tile("Karikku").click();
  await cart.getByRole("button", { name: /^Charge/ }).click();
  await payment.getByRole("button", { name: /UPI/ }).first().click();
  await display.getByRole("img", { name: "UPI QR code for ₹80.00" }).waitFor();
  await fits("display", "customer display on a phone");
  const small = await display.getByRole("img", { name: /UPI QR/ }).boundingBox();
  ok(small.y + small.height <= 844, "The QR code fits an upright screen");
  await shot("display", "screen-customer-phone");
  await kitchen.getByRole("button", { name: "Clear all" }).click();
  await kitchen.getByRole("alertdialog").getByRole("button", { name: "Clear", exact: true }).click();
  await kitchen.getByText("Nothing to make").waitFor();

  // Leaving New sale empties the customer's screen; a held bill never thanks the last customer
  await payment.getByRole("button", { name: /Back to cart/ }).click();
  await cart.getByRole("button", { name: /Hold/ }).first().click();
  await display.getByText("Welcome! Your order shows here.").waitFor();
  await tile("Karikku").click();
  await display.locator(".customer-total").waitFor();
  await pos.goto(`${base}/sales`);
  await display.getByText("Welcome! Your order shows here.").waitFor();
  // The same through the app's own menu
  await pos.goto(`${base}/pos`);
  await display.locator(".customer-total").waitFor();
  await pos.getByRole("link", { name: "Sales", exact: true }).click();
  await display.getByText("Welcome! Your order shows here.").waitFor();
  checks += 2;
  // A lost connection says so and recovers
  await kitchen.context().setOffline(true);
  await kitchen.evaluate(() => window.dispatchEvent(new Event("online")));
  await kitchen.getByText("No connection. Trying again…").waitFor();
  await kitchen.context().setOffline(false);
  await kitchen.getByText("No connection. Trying again…").waitFor({ state: "detached" });
  // Signed out: back to the same screen after signing in
  await kitchen.context().clearCookies();
  await kitchen.goto(`${base}/kitchen`);
  check(new URL(kitchen.url()).searchParams.get("next"), "/kitchen");

  // Settings: the order screen waits for what it needs; menus list what is on
  const admin = await open("admin", owner, "/settings?section=screens", { width: 1280, height: 1100 });
  const toggle = (name) => admin.getByRole("switch", { name, exact: true });
  await toggle("Kitchen screen").click();
  ok(await toggle("“Order ready” screen").isDisabled());
  await toggle("Kitchen screen").click();
  await toggle("“Order ready” screen").scrollIntoViewIfNeeded();
  await shot("admin", "screen-settings");
  await toggle("Customer display").click();
  await admin.getByRole("button", { name: "Save changes" }).click();
  await admin.getByText("Settings saved successfully").first().waitFor();
  check((await sql`select data->'kitchen'->'customerDisplay' as v from pos.settings`)[0].v, false);
  await admin.getByLabel("Profile options").click();
  await admin.getByRole("link", { name: "Kitchen screen", exact: true }).waitFor();
  await admin.getByRole("link", { name: "Customer display" }).waitFor({ state: "detached" });
  checks += 2;
  await display.getByText("The customer display is off").waitFor();

  // Forecast: none, an early guess, then a real one
  const now = businessDate(), ago = (n) => new Date(Date.parse(`${now}T12:00:00+05:30`) - n * 86400000);
  check((await send(anu, "/reports?view=forecast")).status, 403);
  check((await api(owner, "/reports?view=forecast")).ready, false);
  const past = (n) => Array.from({ length: n }, (_, i) => i + 1).map((i) => {
    const total = ago(i).getUTCDay() === 0 ? 4000 : 2000;
    return { invoiceNumber: `PAST-${n}-${i}`, requestId: `past-${n}-${i}`, daySessionId: day._id, cashier: { userId: anuId, name: "Anu" }, items: [{ productId: karikku._id, productName: "Karikku", categoryId: category._id, categoryName: "Juice", quantity: total / 100, unitPrice: 80, lineTotal: total }], subtotal: total, total, discount: { amount: 0 }, tax: { amount: 0 }, paymentMethod: "Cash", payments: [{ method: "Cash", amount: total }], createdAt: ago(i) };
  });
  await insertRows(sql, "sales", past(5));
  await admin.goto(`${base}/reports`);
  const tab = () => admin.getByRole("tab", { name: "Forecast" }).or(admin.getByRole("button", { name: "Forecast", exact: true })).first().click();
  await tab();
  await admin.getByText("An early guess").waitFor();
  await sql`delete from pos.sales where invoice_number like 'PAST-%'`;
  await insertRows(sql, "sales", past(42));
  const forecast = await api(owner, "/reports?view=forecast");
  const sunday = forecast.days.find((d) => new Date(d.date).getUTCDay() === 0), other = forecast.days.find((d) => new Date(d.date).getUTCDay() === 3);
  ok(sunday.expected > 3300 && other.expected < 2400, JSON.stringify([sunday.expected, other.expected]));
  check([sunday.products[0].name, sunday.products[0].quantity > 33], ["Karikku", true]);
  await admin.reload();
  await tab();
  await admin.locator(".report-forecast").getByRole("button", { name: /Tomorrow/ }).waitFor();
  await admin.locator(".report-forecast li button").nth(2).click();
  check(await admin.locator(".report-forecast li button").nth(2).getAttribute("aria-pressed"), "true");
  await admin.locator(".report-forecast-products").getByText("Karikku").waitFor();
  await shot("admin", "report-forecast");
  await admin.setViewportSize({ width: 360, height: 1100 });
  await fits("admin", "forecast on a phone");
  await shot("admin", "report-forecast-phone");
  check(errors, []);
  console.log(`PASS: ${checks} checks: kitchen, order and customer screens, quick cash, forecast.`);
} catch (error) {
  console.error(`TEST FAILED after ${checks} checks:`, error);
  await Promise.all(Object.entries(pages).map(([key, page]) => page.screenshot({ path: `test-results/screens-failure-${key}.png` }).catch(() => {})));
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  await database?.stop();
}
