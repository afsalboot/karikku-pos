// Counter orders sent to the kitchen first and paid later: tokens, kitchen and
// "Order ready" screens, payment, cancelling and lost replies, then the screens.
// Uses a disposable database and needs a production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const port = 3139, base = `http://localhost:${port}`;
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
  ]);
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(port)], { windowsHide: true, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, DATABASE_URL: database.url, JWT_SECRET: randomUUID().repeat(2) } });
  for (let i = 0; i < 80 && !(await fetch(`${base}/login`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
  const login = async (username) => (await send(null, "/auth/login", "POST", { username, password })).headers.get("set-cookie").split(";")[0];
  const [owner, anu] = await Promise.all(["owner", "anu"].map(login));
  const api = async (...args) => { const result = await send(...args); assert.ok(result.success, `${args[1]}: ${result.message}`); return result.data; };
  const juice = await api(owner, "/categories", "POST", { name: "Juice", active: true });
  const makeProduct = (value) => api(owner, "/products", "POST", { categoryId: juice._id, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [], ...value });
  const karikku = await makeProduct({ name: "Karikku", basePrice: 80, costPrice: 31 });
  const mango = await makeProduct({ name: "Mango shake", basePrice: 90 });
  const read = async () => { const { _id, createdAt, updatedAt, loyaltyEnabled, lastIssuedSequence, ...current } = await api(owner, "/settings"); return current; };
  const saveSettings = async (changes) => api(owner, "/settings", "PATCH", { ...(await read()), businessName: "Karikku Juice Shop", upiId: "shop@upi", ...changes });
  const kitchen = { tokens: true, ticket: true, autoPrint: false, screen: true, orderScreen: true, customerDisplay: false };
  const { checkout } = await read();
  check(checkout.payLater, false, "Off until chosen");

  const line = (product, quantity = 1) => ({ productId: product._id, quantity });
  const bill = (items, more) => ({ requestId: randomUUID(), items, discount: { type: "fixed", value: 0 }, ...more });
  const place = (input, who = anu) => send(who, "/counter-orders", "POST", input);
  const act = (order, input, who = anu) => send(who, `/counter-orders/${order._id}`, "PATCH", input);
  const pay = (order, shownTotal, more, who) => act(order, { action: "pay", requestId: randomUUID(), shownTotal, paymentMethod: "Cash", ...more }, who);
  const sell = (input, who = anu) => send(who, "/sales", "POST", { paymentMethod: "Cash", ...input });
  const open = async () => (await api(anu, "/counter-orders")).orders;

  await api(owner, "/day-sessions", "POST", { action: "open", openingCash: 1000 });
  check((await place(bill([line(karikku)]))).status, 409, "Not while it is off");
  await saveSettings({ kitchen, checkout: { ...checkout, payLater: true } });
  // A page opened before the update saves settings without the new switch.
  const { payLater: _new, ...older } = checkout;
  await saveSettings({ checkout: older });
  check((await read()).checkout.payLater, true, "An older page does not switch it off");
  check([(await send(null, "/counter-orders")).status, (await place(bill([]))).status, (await place(bill([line(karikku)], { shownTotal: 1 }))).status], [401, 400, 409]);

  // ---- Tokens are shared with paid bills, and sending twice makes one order ----
  const firstSale = await sell(bill([line(karikku)]));
  check(firstSale.data.tokenNumber, 1);
  const input = bill([line(karikku, 2), line(mango)], { discount: { type: "fixed", value: 10 }, shownTotal: 240, customer: { name: "Nila", phone: "9000000001" } });
  const [a, again] = await Promise.all([place(input), place(input)]);
  check([a.status, a.data._id === again.data._id, a.data.tokenNumber, a.data.total, a.data.customer.name], [201, true, 2, 240, "Nila"]);
  ok(!/unitCost|equestId|ingerprint/.test(JSON.stringify(a.data)), "Costs and request ids stay on the server");
  check((await place({ ...input, items: [line(karikku)], shownTotal: undefined })).status, 409, "A changed cart is not quietly dropped");
  check((await sell(bill([line(mango)]))).data.tokenNumber, 3, "Not given out twice");
  const [b, c] = [await place(bill([line(mango)])), await place(bill([line(karikku)]))].map((r) => r.data);
  check([b.tokenNumber, c.tokenNumber], [4, 5]);
  check((await open()).map((o) => o.tokenNumber), [2, 4, 5]);
  check((await sql`select count(*)::int as n from pos.sales`)[0].n, 2, "No bill before payment");
  check((await api(owner, "/day-sessions")).unpaid, { orders: 3, total: 410 });

  // ---- Kitchen and "Order ready" ----
  let cooking = (await api(anu, "/kitchen")).orders;
  check(cooking.map((o) => [o.token, Boolean(o.payLater)]), [["1", false], ["2", true], ["3", false], ["4", true], ["5", true]]);
  await api(anu, `/kitchen/${a.data._id}`, "PATCH", { state: "ready" });
  let board = await api(anu, "/order-board");
  check([board.preparing, board.ready], [["1", "3", "4", "5"], ["2"]]);
  await api(anu, `/kitchen/${a.data._id}`, "PATCH", { state: "collected" });
  check((await open())[0].collectedAt !== undefined, true, "Served, and still to be paid");

  // ---- Payment ----
  check([(await pay(a.data, 250)).status, (await pay(a.data, 240, { paymentMethod: "Split", payments: [{ method: "Cash", amount: 1 }, { method: "UPI", amount: 1 }] })).status], [409, 400]);
  const settings = await read();
  // The menu and the tax change in between: the customer pays what they were told.
  await api(owner, `/products/${karikku._id}`, "PATCH", { name: "Karikku", categoryId: juice._id, basePrice: 100, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [] });
  await saveSettings({ ...settings, gstEnabled: true, taxRate: 5, discountEnabled: false });
  const request = { requestId: randomUUID(), cashReceived: 500, customer: { name: "Nila", phone: "9000000001" } };
  const [p, q] = await Promise.all([pay(a.data, 240, request), pay(a.data, 240, request)]);
  check([p.status, p.data._id === q.data._id, p.data.total, p.data.tokenNumber, p.data.changeGiven, p.data.customer.name, p.data.discount.amount], [200, true, 240, 2, 260, "Nila", 10]);
  check((await pay(a.data, 240)).message, "This order has already been paid", "A second device is told");
  check((await pay(b, 90, { requestId: request.requestId })).status, 409, "One request, one bill");
  await saveSettings(settings);
  check((await sql`select items->0->>'unitCost' as cost from pos.sales where _id = ${p.data._id}`)[0].cost, "31", "Profit still counts");
  // Paid while being made: once on the kitchen screen, not twice.
  const paidB = await pay(b, 90, { paymentMethod: "UPI" });
  cooking = (await api(anu, "/kitchen")).orders;
  check(cooking.filter((o) => o.token === "4").map((o) => [o._id, o.payLater]), [[b._id, false]]);
  await api(owner, `/sales/${paidB.data._id}`, "PATCH", { status: "CANCELLED", reason: "Spilled" });
  check((await api(anu, "/kitchen")).orders.some((o) => o.token === "4"), false, "Its cancelled bill takes it off");
  check((await api(owner, "/day-sessions")).current.cashSales, 80 + 90 + 240);

  // ---- Cancel ----
  check([(await act(c, { action: "cancel", reason: "" })).status, (await act(c, { action: "cancel", reason: "Customer left" })).status, (await act(c, { action: "cancel", reason: "x" })).status, (await pay(c, 80)).message], [400, 200, 409, "This order was cancelled"]);
  check([(await open()).length, (await api(anu, "/kitchen")).orders.map((o) => o.token)], [0, ["1", "3"]]);
  check((await sql`select cancel_reason, cancelled_by->>'name' as by from pos.counter_orders where _id = ${c._id}`)[0], { cancelReason: "Customer left", by: "Anu" });

  // ---- The reply was lost and the cashier took the payment instead ----
  const lost = bill([line(mango, 2)]);
  const d = (await place(lost)).data, direct = await sell(lost);
  check([d.tokenNumber, direct.status, direct.data.tokenNumber, (await open()).length], [6, 201, 6, 0], "One order, one token, paid");
  check((await api(anu, "/kitchen")).orders.filter((o) => o.token === "6").length, 1);
  check([(await place(lost)).status, (await sell(lost)).data._id === direct.data._id], [201, true]);
  const e = bill([line(mango)]);
  await sell(e);
  check((await place(e)).message, "This sale has already been paid. Look in Sales, then clear this sale");
  const f = bill([line(mango)]), sentF = (await place(f)).data;
  await pay(sentF, 90);
  check((await sell(f)).status, 409, "Not paid twice");
  // The same, but the payment was taken offline.
  const g = bill([line(mango)]), sentG = (await place(g)).data;
  const offline = await sell({ ...g, offline: { number: "OFF-AB-0001", soldAt: new Date().toISOString(), cashierId: (await sql`select _id from pos.users where username = 'anu'`)[0]._id, token: "AB1", total: 90, items: [{ productId: mango._id, productName: "Mango shake", categoryId: juice._id, categoryName: "Juice", addons: [], unitPrice: 90 }], tax: { enabled: false, rate: 0 } } });
  check(offline.status, 201, offline.message);
  check((await sql`select status from pos.counter_orders where _id = ${sentG._id}`)[0].status, "PAID");

  // ---- Paid on another day: the new day still counts from 1 ----
  const h = (await place(bill([line(mango)]))).data;
  ok(h.tokenNumber > 6);
  await sql`update pos.day_sessions set status = 'CLOSED', closed_at = now(), business_date = '2026-01-01' where status = 'OPEN'`;
  check((await pay(h, 90)).message, "Open a business day before checkout");
  check((await place(bill([line(mango)]))).status, 409);
  await api(owner, "/day-sessions", "POST", { action: "open", openingCash: 0, openingAdjustmentReason: "test" });
  check((await pay(h, 90)).data.tokenNumber, h.tokenNumber);
  check((await sell(bill([line(mango)]))).data.tokenNumber, 1);
  check((await place(bill([line(mango)]))).data.tokenNumber, 2);
  // Turned off with one still waiting: it can be paid.
  const [waiting] = await open();
  await saveSettings({ checkout: { ...checkout, payLater: false } });
  check([(await open()).length, (await pay(waiting, 90)).status], [1, 200]);
  await sql`update pos.counter_orders set collected_at = now()`;
  await sql`update pos.sales set collected_at = now()`;
  console.log(`  API: ${checks} checks`);

  // ---- The screens ----
  await mkdir("test-results", { recursive: true });
  browser = await chromium.launch();
  const errors = [], desk = { width: 1366, height: 860 }, hand = { width: 390, height: 844 };
  const page = async (key, username, viewport) => {
    const context = await browser.newContext({ viewport, ...(viewport === hand ? { hasTouch: true } : {}) }), one = await context.newPage();
    pages[key] = one;
    one.setDefaultTimeout(15000);
    one.on("pageerror", (error) => errors.push(`${key}: ${error.message}`));
    await one.goto(`${base}/login`);
    await one.getByLabel("Username").fill(username);
    await one.locator('input[name="password"], input[type="password"]').first().fill(password);
    await one.getByRole("button", { name: /sign in|log in/i }).click();
    await one.waitForURL((url) => !url.pathname.startsWith("/login"));
    return one;
  };
  const shot = (key, name) => pages[key].screenshot({ path: `test-results/${name}.png`, animations: "disabled" });
  const fits = async (key, name) => { await pages[key].waitForFunction(() => document.documentElement.scrollWidth <= innerWidth, null, { timeout: 2000 }).catch(() => assert.fail(`Sideways scroll: ${name}`)); checks += 1; };
  const [boss, phone] = await Promise.all([page("boss", "owner", desk), page("phone", "anu", hand)]);

  await boss.goto(`${base}/settings?section=checkout`);
  const after = boss.getByRole("group", { name: "When do counter customers pay?" }).getByRole("radio", { name: /After serving/ });
  await after.check();
  await shot("boss", "later-settings");
  await boss.getByRole("button", { name: /^Save/ }).first().click();
  await boss.getByRole("region", { name: "Unsaved changes" }).waitFor({ state: "detached" });
  check((await read()).checkout.payLater, true);

  await phone.goto(`${base}/pos`);
  await phone.getByRole("button", { name: /Mango shake/ }).first().click();
  await phone.getByRole("button", { name: /^View cart/ }).click();
  const sendButton = phone.getByRole("dialog", { name: "Current Sale" }).getByRole("button", { name: "Send to kitchen, pay later" });
  await sendButton.waitFor();
  await phone.waitForTimeout(400);
  await shot("phone", "later-cart-phone");
  await sendButton.click();
  const sentBox = phone.getByRole("dialog", { name: "Sent to the kitchen" });
  await sentBox.waitFor();
  check(await sentBox.locator(".sent-token").textContent(), "3");
  await shot("phone", "later-sent-phone");
  await sentBox.getByRole("button", { name: "New sale" }).click();
  await phone.locator(".unpaid-orders").waitFor();
  await fits("phone", "New sale with an unpaid order");

  // The other device sees it, and pays it while its own sale stays open.
  await boss.goto(`${base}/pos`);
  await boss.getByRole("button", { name: /Karikku/ }).first().click();
  const banner = boss.locator(".unpaid-orders");
  await banner.waitFor();
  ok((await banner.textContent()).includes("1 order not paid · ₹90"));
  await shot("boss", "later-pos-desktop");
  await banner.click();
  const list = boss.getByRole("dialog", { name: "Not paid" });
  await list.getByText("Token 3", { exact: true }).waitFor();
  await shot("boss", "later-list-desktop");
  await list.getByRole("button", { name: /Print kitchen ticket/ }).click();
  await boss.getByRole("dialog", { name: "Kitchen ticket" }).locator(".kitchen-token").waitFor();
  ok((await boss.locator(".kitchen-ticket").textContent()).includes("Not paid yet"));
  await boss.getByRole("dialog", { name: "Kitchen ticket" }).getByRole("button", { name: "Close", exact: true }).last().click();
  await list.getByRole("button", { name: /^Take payment/ }).click();
  const payBox = boss.getByRole("dialog", { name: "Payment for Token 3" });
  await payBox.getByRole("button", { name: /^Complete sale/ }).waitFor();
  await shot("boss", "later-pay-desktop");
  await payBox.getByRole("button", { name: /^Complete sale/ }).click();
  const done = boss.getByRole("dialog", { name: "Sale complete" });
  await done.waitFor();
  await done.getByRole("button", { name: "Done", exact: true }).click();
  await banner.waitFor({ state: "detached" });
  ok(await boss.locator("#current-sale").getByText("Karikku").first().isVisible(), "The open sale is untouched");
  check((await open()).length, 0);

  // From the desktop cart; then the phone lists, opens and cancels it.
  await boss.locator("#current-sale").getByRole("button", { name: "Send to kitchen, pay later" }).click();
  await boss.getByRole("dialog", { name: "Sent to the kitchen" }).waitFor();
  await boss.getByRole("dialog", { name: "Sent to the kitchen" }).getByRole("button", { name: "New sale" }).click();
  await boss.locator("#current-sale").getByText("Nothing on this sale yet").waitFor();
  await phone.reload();
  await phone.locator(".unpaid-orders").click();
  const small = phone.getByRole("dialog", { name: "Not paid" });
  await small.getByText("Token 4", { exact: true }).waitFor();
  await shot("phone", "later-list-phone");
  await small.getByRole("button", { name: /^Take payment/ }).click();
  await phone.getByRole("dialog", { name: "Payment for Token 4" }).getByRole("button", { name: /^Complete sale/ }).waitFor();
  await shot("phone", "later-pay-phone");
  await fits("phone", "payment");
  await phone.getByRole("dialog", { name: "Payment for Token 4" }).getByRole("button", { name: "Back" }).last().click();
  // Told before the day is closed.
  await boss.goto(`${base}/day-closing`);
  await boss.locator(".unpaid-warning").waitFor();
  await shot("boss", "later-closing");
  // Kitchen
  await boss.goto(`${base}/kitchen`);
  await boss.getByRole("button", { name: "Order 4 is ready" }).click();
  await boss.getByRole("region", { name: "Ready orders" }).getByText("Not paid").waitFor();
  ok(await boss.getByRole("button", { name: "Order 4 was collected" }).isVisible(), "Can be handed over before payment");
  await shot("boss", "later-kitchen");
  await small.getByRole("button", { name: "Cancel Token 4" }).click();
  const cancel = phone.getByRole("dialog", { name: "Cancel Token 4" });
  await cancel.getByRole("button", { name: "Customer left" }).click();
  await shot("phone", "later-cancel-phone");
  await cancel.getByRole("button", { name: "Cancel order" }).click();
  await small.getByText("Everything is paid").waitFor();
  check((await open()).length, 0);
  await small.getByRole("button", { name: /close/i }).first().click();

  // No connection: nothing is lost, and the same tap again sends it once.
  await phone.getByRole("button", { name: /Mango shake/ }).first().click();
  let drop = true;
  await phone.route("**/api/counter-orders", async (route) => {
    if (route.request().method() !== "POST" || !drop) return route.continue();
    drop = false;
    await route.fetch();
    await route.abort();
  });
  const tapSend = async () => { await phone.getByRole("button", { name: /^View cart/ }).click(); await phone.getByRole("dialog", { name: "Current Sale" }).getByRole("button", { name: "Send to kitchen, pay later" }).click(); };
  await tapSend();
  await phone.getByText("No answer from the server").waitFor();
  await phone.getByRole("dialog", { name: "Current Sale" }).waitFor({ state: "detached" });
  await tapSend();
  await phone.getByRole("dialog", { name: "Sent to the kitchen" }).waitFor();
  check((await open()).length, 1, "Sent once");
  check(errors, [], "No page errors");
  console.log(`Pay later: ${checks} checks passed`);
} catch (error) {
  console.error(error);
  await mkdir("test-results", { recursive: true });
  for (const [key, page] of Object.entries(pages)) await page.screenshot({ path: `test-results/later-failure-${key}.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  await database?.stop();
}
