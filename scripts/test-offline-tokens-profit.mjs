// Tokens, kitchen ticket, product costs and offline billing: the API, then a
// real browser with its connection cut. Uses a disposable database and needs a
// production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const port = 3106, base = `http://localhost:${port}`;
let database, server, browser, checks = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
async function send(cookie, path, method = "GET", body) {
  const response = await fetch(`${base}/api${path}`, { method, headers: { "Content-Type": "application/json", Origin: base, ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, headers: response.headers, ...(await response.json()) };
}
const startServer = async () => {
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(port)], { windowsHide: true, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, DATABASE_URL: database.url, JWT_SECRET: secret } });
  for (let i = 0; i < 80; i++) {
    if (await fetch(`${base}/login`).then((r) => r.ok, () => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("The server did not start");
};
const stopServer = () => new Promise((resolve) => { server.once("exit", resolve); server.kill(); });
const secret = randomUUID().repeat(2);
try {
  database = await startTestDatabase();
  const { sql } = database, password = randomUUID().slice(0, 12), passwordHash = await bcrypt.hash(password, 10);
  await insertRows(sql, "users", [
    { name: "Owner", username: "owner", passwordHash, role: "ADMIN", active: true },
    { name: "Anu", username: "anu", passwordHash, role: "CASHIER", active: true },
    { name: "Ravi", username: "ravi", passwordHash, role: "CASHIER", active: true },
  ]);
  await startServer();
  const login = async (username) => (await send(null, "/auth/login", "POST", { username, password })).headers.get("set-cookie").split(";")[0];
  const [owner, anu, ravi] = await Promise.all(["owner", "anu", "ravi"].map(login));
  const api = async (...args) => { const result = await send(...args); assert.ok(result.success, `${args[1]}: ${result.message}`); return result.data; };
  const anuId = (await api(anu, "/auth/me"))._id;
  const category = await api(owner, "/categories", "POST", { name: "Juice", active: true });
  const makeProduct = (value) => api(owner, "/products", "POST", { categoryId: category._id, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [], ...value });
  const karikku = await makeProduct({ name: "Karikku", basePrice: 60, costPrice: 25 });
  const lime = await makeProduct({ name: "Lime", basePrice: 30 });
  const mango = await makeProduct({ name: "Mango", basePrice: 80, variantsEnabled: true, variants: [{ name: "Large", price: 100, cost: 40 }], addonsEnabled: true, addons: [{ name: "Nuts", price: 20, cost: 8 }] });
  const saveSettings = async (changes) => {
    const { _id, createdAt, updatedAt, loyaltyEnabled, lastIssuedSequence, ...current } = await api(owner, "/settings");
    return api(owner, "/settings", "PATCH", { ...current, ...changes });
  };
  const bill = (items, changes = {}) => ({ requestId: randomUUID(), items: items.map(([product, quantity, extra]) => ({ productId: product._id, quantity, ...extra })), discount: { type: "fixed", value: 0 }, paymentMethod: "UPI", ...changes });
  const sell = (cookie, body) => api(cookie, "/sales", "POST", body);

  // Tokens are off until chosen, then count from 1 for the business day
  check((await api(owner, "/settings")).kitchen, { tokens: false, ticket: false, autoPrint: true, screen: false, orderScreen: false, customerDisplay: false, sayTimes: 1, menuBook: false, menuOrder: true });
  check((await send(anu, "/sales", "POST", bill([[lime, 1]]))).reason, "DAY_CLOSED");
  const day1 = await api(owner, "/day-sessions", "POST", { action: "open", openingCash: 100 });
  check((await sell(anu, bill([[lime, 1]]))).tokenNumber, undefined);
  await saveSettings({ kitchen: { tokens: true, ticket: true, autoPrint: false } });
  check((await api(anu, "/settings")).kitchen.tokens, true);
  const many = await Promise.all([1, 2, 3, 4].map(() => sell(anu, bill([[lime, 1]]))));
  check(many.map((s) => s.tokenNumber).sort(), [1, 2, 3, 4], "Tokens never repeat, even at the same moment");
  const again = bill([[lime, 1]]);
  check([(await sell(anu, again)).tokenNumber, (await sell(anu, again)).tokenNumber], [5, 5], "A retried checkout keeps its token");

  // Costs: hidden from the counter, copied to each sale, and used in Reports
  const seen = JSON.stringify([await api(anu, "/products?view=pos"), await api(anu, `/products/${mango._id}`), await api(owner, "/products?view=pos")]);
  ok(!/cost/i.test(seen), "The counter never receives costs");
  check((await api(owner, `/products/${mango._id}`)).variants[0].cost, 40);
  const costed = await sell(anu, bill([[karikku, 2], [mango, 1, { variantId: mango.variants[0]._id, addonIds: [mango.addons[0]._id] }]], { discount: { type: "percentage", value: 10 } }));
  ok(!/unitCost/.test(JSON.stringify([costed, await api(anu, `/sales/${costed._id}`), await api(anu, "/sales")])), "Bills do not show costs");
  await api(owner, `/products/${karikku._id}`, "PATCH", { name: "Karikku", categoryId: category._id, basePrice: 60, costPrice: 50, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [] });
  let profit = Object.fromEntries((await api(owner, "/reports")).productProfit.map((p) => [p.name, p]));
  check([profit.Karikku.sales, profit.Karikku.cost, profit.Karikku.profit], [108, 50, 58], "After the 10% bill discount, at the cost when it was sold");
  check([profit.Mango.sales, profit.Mango.cost, profit.Mango.profit], [108, 48, 60]);
  check([profit.Lime.profit, profit.Lime.cost, profit.Lime.uncostedQuantity, profit.Lime.uncostedSales], [0, 0, 6, 180], "No cost is never shown as profit");
  check((await send(anu, "/reports")).status, 403);
  check((await send(owner, `/products/${karikku._id}`, "PATCH", { ...karikku, costPrice: -1 })).status, 400);

  // Offline bills
  const offline = (body, { number = "OFF-KM-0001", token = "KM1", soldAt = new Date().toISOString(), cashierId = anuId, price = 30, product = lime, total } = {}) => ({
    ...body, offline: { number, token, soldAt, cashierId, total: total ?? price * body.items[0].quantity, tax: { enabled: false, rate: 0 }, items: [{ productId: product._id, productName: product.name, categoryId: category._id, categoryName: "Juice", addons: [], unitPrice: price }] },
  });
  const minutes = (n) => new Date(Date.now() - n * 60000).toISOString();
  await sql`update pos.day_sessions set opened_at = now() - interval '3 hours'`;
  const first = offline(bill([[lime, 2]], { paymentMethod: "Cash", cashReceived: 100 }), { soldAt: minutes(50) });
  const saved = await sell(anu, first);
  check([saved.total, saved.changeGiven, saved.offline.token, saved.tokenNumber, saved.createdAt, saved.offline.warnings], [60, 40, "KM1", undefined, first.offline.soldAt, []]);
  check((await sell(anu, first))._id, saved._id, "Sent twice, saved once");
  check((await api(anu, "/sales?q=OFF-KM-0001")).total, 1, "Found by the number on the customer's copy");
  check((await sell(anu, bill([[lime, 1]]))).tokenNumber, 7, "Offline tokens do not use up counter tokens");
  check((await send(ravi, "/sales", "POST", offline(bill([[lime, 1]])))).status, 403, "Another cashier cannot send it");
  const byOwner = await sell(owner, offline(bill([[lime, 1]]), { number: "OFF-KM-0002" }));
  check([byOwner.cashier.name, byOwner.offline.sentBy.name], ["Anu", "Owner"]);
  ok((await sell(anu, offline(bill([[lime, 1]]), { number: "OFF-KM-0003", price: 25 }))).offline.warnings[0].includes("₹25.00; the menu price was ₹30.00"));
  check((await send(anu, "/sales", "POST", offline(bill([[lime, 1]]), { total: 5 }))).status, 400);
  check((await send(anu, "/sales", "POST", offline(bill([[lime, 1]]), { soldAt: new Date(Date.now() - 40 * 86400000).toISOString() }))).status, 400);
  ok(Date.parse((await sell(anu, offline(bill([[lime, 1]]), { number: "OFF-KM-0004", soldAt: new Date(Date.now() + 86400000).toISOString() }))).createdAt) <= Date.now() + 1000, "A fast device clock cannot bill in the future");
  // The payment arrived but its reply was lost: the offline copy joins that sale
  const lost = bill([[lime, 3]]), original = await sell(anu, lost), before = (await api(anu, "/sales")).total;
  const joined = await sell(anu, offline(lost, { number: "OFF-KM-0005", token: "KM5" }));
  check([joined._id, joined.offline.number, joined.invoiceNumber, (await api(anu, "/sales")).total], [original._id, "OFF-KM-0005", original.invoiceNumber, before]);
  check((await send(anu, "/sales", "POST", offline({ ...lost, items: [{ productId: lime._id, quantity: 9 }] }))).status, 409);
  // The day it was sold in is closed by the time it is sent
  const current = (await api(owner, "/day-sessions")).current;
  await api(owner, "/day-sessions", "POST", { action: "close", sessionId: day1._id, actualCash: current.expectedCash, cashRemovedAtClosing: 0 });
  const late = offline(bill([[lime, 1]], { paymentMethod: "Cash" }), { number: "OFF-KM-0006", soldAt: minutes(30) });
  const day2 = await api(owner, "/day-sessions", "POST", { action: "open", openingCash: current.expectedCash });
  const lateSale = await sell(anu, late);
  check(lateSale.daySessionId, day1._id);
  ok(lateSale.offline.warnings.some((w) => w.includes("register was closed")));
  check((await api(owner, "/day-sessions")).current.expectedCash, current.expectedCash, "Today's drawer is not changed by yesterday's cash");
  check((await sell(anu, bill([[lime, 1]]))).tokenNumber, 9, "Opening the counter again on the same date carries tokens on");
  await saveSettings({ kitchen: { tokens: true, ticket: true, autoPrint: false }, checkout: { ...(await api(owner, "/settings")).checkout } });

  // ---- Browser ----
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  context.setDefaultTimeout(12000);
  const [name, value] = anu.split("=");
  await context.addCookies([{ name, value, url: base }]);
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mkdir("test-results", { recursive: true });
  const shot = (file) => page.screenshot({ path: `test-results/${file}.png` });
  const cart = page.locator("#current-sale"), success = page.getByRole("dialog", { name: "Sale complete" });
  const tile = (product) => page.locator(".pos-product-card", { hasText: product }).getByRole("button").first();
  const pay = async (method = /UPI/) => {
    await cart.getByRole("button", { name: /^Charge/ }).click();
    const payment = page.getByRole("dialog", { name: "Payment", exact: true });
    await payment.getByRole("button", { name: method }).first().click();
    await payment.getByRole("button", { name: /^Complete sale/ }).click();
  };
  // Polls by hand: waitForFunction takes an async check's promise as true.
  const until = async (test) => {
    for (let i = 0; i < 80; i++) {
      if (await page.evaluate(test)) return;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`Timed out: ${test}`);
  };
  const count = async () => (await sql`select count(*)::int as n from pos.sales`)[0].n;
  await page.goto(`${base}/pos`);
  await tile("Karikku").click();
  await pay();
  await success.locator(".sale-token").getByText("10", { exact: true }).waitFor();
  await success.getByRole("button", { name: "Print kitchen ticket" }).waitFor();
  const ticketText = await success.locator(".kitchen-ticket").first().textContent();
  ok(/Karikku/.test(ticketText) && !/₹|60/.test(ticketText.replace(/JS-\d+.*?[ap]m/i, "")), "The ticket has no prices");
  await shot("token-success");
  await success.getByRole("button", { name: "New sale" }).click();

  // The New sale page is saved, then the server goes away completely
  await until(async () => Boolean(await (await caches.open("karikku-pages")).match("/pos")));
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
  const online = await count();
  await stopServer();
  await tile("Karikku").click();
  await tile("Lime").click();
  await cart.getByRole("button", { name: "Add note for Lime" }).click();
  await cart.getByRole("textbox", { name: "Note for Lime" }).fill("No sugar");
  await pay(/Cash/);
  await success.getByText("Saved on this device.", { exact: true }).waitFor();
  const token = await success.locator(".sale-token p").last().textContent();
  ok(/^[A-Z]{2}1$/.test(token), `Offline token ${token}`);
  await shot("offline-success");
  await success.getByRole("button", { name: "New sale" }).click();
  await page.getByText("1 offline bill waiting to be sent").waitFor();

  // Now the device itself loses its network, and the page is opened again
  await context.setOffline(true);
  await page.goto(`${base}/pos`);
  await page.getByText("No connection. You can keep billing.").waitFor();
  await tile("Lime").click();
  await pay();
  await success.locator(".sale-token").getByText(token.replace("1", "2"), { exact: true }).waitFor();
  await success.getByRole("button", { name: "New sale" }).click();
  await page.locator(".offline-bar").getByRole("button", { name: "View" }).click();
  const list = page.getByRole("dialog", { name: "Offline bills" });
  check(await list.locator("li").count(), 2);
  await shot("offline-bills");
  ok(await list.getByRole("button", { name: "Send now" }).isDisabled());
  await list.locator("footer").getByRole("button", { name: "Close" }).click();
  await page.setViewportSize({ width: 360, height: 780 });
  await tile("Karikku").click();
  await page.getByRole("button", { name: /^View cart/ }).click();
  await page.locator(".mobile-cart-sheet").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".mobile-cart-sheet").waitFor({ state: "detached" });
  await shot("offline-phone");
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "No sideways scroll");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${base}/sales`);
  await page.getByRole("link", { name: "Open New sale" }).waitFor();
  await page.goto(`${base}/`);
  await page.waitForURL(`${base}/pos`);
  await page.getByText("No connection. You can keep billing.").waitFor();
  check(await count(), online, "Nothing reached the server while offline");

  // Back online: sent by itself, once each, with the prices charged
  await sql`update pos.products set base_price = 35 where name = 'Lime'`;
  await startServer();
  await context.setOffline(false);
  await until(() => !document.querySelector(".offline-bar"));
  const sent = await sql`select total, offline, items, cashier from pos.sales where offline->>'number' like ${`OFF-${token.slice(0, 2)}-%`} order by created_at`;
  check(sent.map((s) => [s.total, s.offline.token, s.cashier.name]), [[90, `${token}`, "Anu"], [30, token.replace("1", "2"), "Anu"]]);
  check(sent[0].items[1].note, "No sugar");
  ok(sent[1].offline.warnings[0].includes("₹35.00"));
  check(await count(), online + 2);

  // A payment that reaches the server but whose reply is lost
  let lostReply = true;
  await page.unroute("**/api/sales").catch(() => {});
  await context.route("**/api/sales", async (route) => {
    if (route.request().method() !== "POST" || !lostReply) return route.continue();
    lostReply = false;
    await route.fetch();
    await route.abort();
  });
  if (await cart.locator(".pos-cart-item").count()) { await cart.getByRole("button", { name: /Clear/ }).first().click(); await page.getByRole("button", { name: "Clear", exact: true }).last().click(); }
  await page.reload();
  await tile("Karikku").click();
  await pay();
  await success.getByText("Saved on this device.", { exact: true }).waitFor();
  await success.getByRole("button", { name: "New sale" }).click();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForFunction(() => !document.querySelector(".offline-bar"));
  check(await count(), online + 3, "Never billed twice");

  // Closing the day waits for unsent bills; logging out warns about them
  await context.route("**/api/sales", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.reload();
  await tile("Karikku").click();
  await pay();
  await success.getByText("Saved on this device.", { exact: true }).waitFor();
  await success.getByRole("button", { name: "New sale" }).click();
  await page.getByLabel("Profile options").click();
  await page.getByRole("button", { name: "Log out" }).click();
  await page.getByText("1 offline bill has not been sent yet").waitFor();
  ok(page.url().endsWith("/pos"));
  await page.getByRole("button", { name: "Log out anyway" }).click();
  await page.waitForURL(/\/login/);
  check(await page.evaluate(() => caches.has("karikku-pages")), false, "Signing out removes the saved page");

  // Someone else signs in: they cannot send Anu's bill, an admin can
  const signIn = async (cookie) => { await context.clearCookies(); const [n, v] = cookie.split("="); await context.addCookies([{ name: n, value: v, url: base }]); };
  await context.unroute("**/api/sales");
  await signIn(ravi);
  await page.goto(`${base}/pos`);
  await page.locator(".offline-bar").getByRole("button", { name: "View" }).click();
  await list.getByText("Sent when Anu or an admin signs in on this device.").waitFor();
  const beforeOwner = await count();
  await signIn(owner);
  await page.goto(`${base}/pos`);
  await page.locator(".pos-product-card").first().waitFor();
  await page.waitForFunction(() => !document.querySelector(".offline-bar"));
  for (let i = 0; i < 40 && (await count()) === beforeOwner; i++) await new Promise((r) => setTimeout(r, 250));
  check(await count(), beforeOwner + 1);

  // Settings, product costs, Reports and Sales
  await page.goto(`${base}/settings?section=kitchen`);
  const toggle = page.getByRole("switch", { name: "Token numbers" });
  await toggle.click();
  await shot("kitchen-settings");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByText("Settings saved successfully").first().waitFor();
  check((await sql`select data->'kitchen' as k from pos.settings`)[0].k, { tokens: false, ticket: true, autoPrint: false, screen: false, orderScreen: false, customerDisplay: false, sayTimes: 1, menuBook: false, menuOrder: true });
  check((await sell(await login("anu"), bill([[lime, 1]]))).tokenNumber, undefined, "Turned off again");
  await page.goto(`${base}/products/${mango._id}/edit`);
  await page.getByLabel("variant 1 cost in rupees").waitFor();
  check(await page.getByLabel("variant 1 cost in rupees").inputValue(), "40");
  await page.getByLabel("variant 1 cost in rupees").scrollIntoViewIfNeeded();
  await shot("product-cost");
  await page.goto(`${base}/reports`);
  await page.getByRole("tab", { name: "Products" }).or(page.getByRole("button", { name: "Products", exact: true })).first().click();
  const report = page.locator(".report-profit");
  await report.getByRole("cell", { name: "Karikku" }).waitFor();
  await report.getByText(/Not counted/).waitFor();
  await report.scrollIntoViewIfNeeded();
  await shot("product-profit");
  await page.goto(`${base}/sales`);
  await page.getByRole("button", { name: /^Actions for/ }).first().click();
  await page.getByRole("menuitem", { name: /Kitchen ticket/ }).click();
  await page.getByRole("dialog", { name: "Kitchen ticket" }).waitFor();
  await shot("kitchen-ticket");
  await page.getByRole("dialog", { name: "Kitchen ticket" }).locator("footer").getByRole("button", { name: "Close" }).click();

  // On a phone the bill number and token are never cut off, even with long ones
  await sql`update pos.sales set invoice_number = 'KARIKKU-2026-000123', customer = ${sql.json({ name: "Muhammed Abdul Rahman Kunhippa", phone: "9000000001" })} where _id = (select _id from pos.sales where token_number is not null and status = 'COMPLETED' order by created_at desc limit 1)`;
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 1400 });
    await page.goto(`${base}/sales`);
    await page.locator(".sale-refs").getByText("KARIKKU-2026-000123", { exact: true }).waitFor();
    const clipped = await page.evaluate(() => [...document.querySelectorAll(".sale-refs, .sale-refs *")].filter((el) => {
      const row = el.closest(".sales-invoice").firstElementChild.getBoundingClientRect(), box = el.getBoundingClientRect();
      return getComputedStyle(el).textOverflow === "ellipsis" || el.scrollWidth > Math.ceil(box.width) + 1 && getComputedStyle(el).display !== "inline" || box.right > row.right + 1;
    }).map((el) => el.textContent));
    check(clipped, [], `Bill numbers and tokens fit at ${width}px`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "No sideways scroll");
    await shot(`sales-phone-${width}`);
  }
  await page.setViewportSize({ width: 1280, height: 900 });

  // Automatic printing: one job with the receipt, then the ticket on its own page
  const latest = await api(owner, "/settings");
  await saveSettings({ kitchen: { tokens: true, ticket: true, autoPrint: true }, checkout: { ...latest.checkout, autoPrint: true } });
  await context.addInitScript(() => {
    window.print = () => {
      const parts = [...document.querySelectorAll(".receipt")];
      window.top.printed = [...(window.top.printed || []), parts.map((part) => [part.classList.contains("kitchen-ticket"), getComputedStyle(part.parentElement).breakBefore, part.textContent])];
    };
  });
  await page.goto(`${base}/pos`);
  await tile("Karikku").click();
  await pay();
  await until(() => window.printed?.length === 1);
  const printed = await page.evaluate(() => window.printed[0]);
  check(printed.map(([ticket, breakBefore]) => [ticket, breakBefore]), [[false, "auto"], [true, "page"]]);
  ok(printed.every(([, , text]) => /Karikku/.test(text)) && /TOKEN/.test(printed[0][2]));
  await success.getByRole("button", { name: "Print kitchen ticket" }).click();
  await until(() => window.printed.length === 2);
  check((await page.evaluate(() => window.printed[1])).map(([ticket]) => ticket), [true], "The ticket button prints only the ticket");
  check(day2.status, "OPEN");
  check(errors, []);
  console.log(`PASS: ${checks} checks: tokens, kitchen ticket, costs and profit, offline billing.`);
} catch (error) {
  console.error(`TEST FAILED after ${checks} checks:`, error);
  await browser?.contexts()[0]?.pages()[0]?.screenshot({ path: "test-results/offline-failure.png" }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  await database?.stop();
}
