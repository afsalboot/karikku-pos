// The Orders page: tables, the menu book, pay-later and paid counter orders and
// advance orders in one place. Uses a disposable database and needs a
// production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const port = 3154, base = `http://localhost:${port}`;
let database, server, browser, page, checks = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };
async function send(cookie, path, method = "GET", body) {
  const response = await fetch(`${base}/api${path}`, { method, headers: { "Content-Type": "application/json", Origin: base, ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { headers: response.headers, ...(await response.json()) };
}
try {
  database = await startTestDatabase();
  const { sql } = database, password = randomUUID().slice(0, 12), passwordHash = await bcrypt.hash(password, 10);
  await insertRows(sql, "users", [{ name: "Owner", username: "owner", passwordHash, role: "ADMIN", active: true }, { name: "Anu", username: "anu", passwordHash, role: "CASHIER", active: true }]);
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(port)], { windowsHide: true, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, DATABASE_URL: database.url, JWT_SECRET: randomUUID().repeat(2) } });
  for (let i = 0; i < 80 && !(await fetch(`${base}/login`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
  const login = async (username) => (await send(null, "/auth/login", "POST", { username, password })).headers.get("set-cookie").split(";")[0];
  const owner = await login("owner"), anu = await login("anu");
  const api = async (...args) => { const result = await send(...args); assert.ok(result.success, `${args[1]}: ${result.message}`); return result.data; };
  const juice = await api(owner, "/categories", "POST", { name: "Juice", active: true });
  const karikku = await api(owner, "/products", "POST", { name: "Karikku", basePrice: 80, categoryId: juice._id, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [] });
  const save = async (changes) => { const { _id, createdAt, updatedAt, loyaltyEnabled, lastIssuedSequence, ...current } = await api(owner, "/settings"); return api(owner, "/settings", "PATCH", { ...current, ...changes }); };
  const { checkout, kitchen } = await api(owner, "/settings");
  await save({ checkout: { ...checkout, payLater: true }, kitchen: { ...kitchen, tokens: true, screen: true, menuBook: true }, qrMenu: { enabled: true, ordering: true, calls: true, tables: [{ id: "aaaaaaa1", name: "Table 1", code: "tableonecode" }] } });
  await api(owner, "/day-sessions", "POST", { action: "open", openingCash: 500 });
  const items = [{ productId: karikku._id, quantity: 1 }], bill = (more) => ({ requestId: randomUUID(), items, discount: { type: "fixed", value: 0 }, ...more });
  const guest = (more) => ({ requestId: randomUUID(), guest: randomUUID(), note: "", shownTotal: 80, items: [{ ...items[0], note: "" }], ...more });

  await mkdir("test-results", { recursive: true });
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), errors = [];
  context.setDefaultTimeout(15000);
  const [name, value] = anu.split("=");
  await context.addCookies([{ name, value, url: base }]);
  page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  const shot = (file) => page.screenshot({ path: `test-results/${file}.png` });
  const quiet = () => page.addStyleTag({ content: "[data-sonner-toaster] { display: none; }" });
  const views = () => page.getByRole("group", { name: "Which orders" }).getByRole("button").allTextContents();
  const part = (title) => page.getByRole("region", { name: title, exact: true });

  // The old address still works, and says so when there is nothing
  await page.goto(`${base}/tables`);
  await page.waitForURL(`${base}/orders`);
  await page.getByText("No orders right now").waitFor();
  check(await views(), ["All", "Tables", "Counter", "Advance"]);

  await api(null, "/table/tableonecode", "POST", guest({ name: "Nila" }));
  await api(anu, "/menu-book", "POST", guest({ name: "Fathima", table: "" }));
  await api(anu, "/counter-orders", "POST", bill({ shownTotal: 80 }));
  await api(anu, "/sales", "POST", bill({ paymentMethod: "Cash" }));
  await api(anu, "/advance-orders", "POST", bill({ dueAt: new Date(Date.now() + 86400000).toISOString(), customer: { name: "Beena", phone: "9876543210" }, note: "" }));
  await page.reload();
  await quiet();
  await page.getByRole("button", { name: "All · 5" }).waitFor();
  check(await views(), ["All · 5", "Tables · 1", "Counter · 3", "Advance · 1"], "Every kind of order, counted once");
  await part("Tables").getByText("Nila").waitFor();
  await part("Counter").getByRole("region", { name: "Counter · Fathima" }).waitFor();
  await part("Counter").locator(".unpaid-order", { hasText: "Token 1" }).waitFor();
  await part("Counter").locator(".paid-order", { hasText: "Token 2" }).getByText("Being made").waitFor();
  await part("Advance orders").locator(".order-row", { hasText: "Beena" }).waitFor();
  await page.locator("#shop-navigation a[href='/orders'] .tables-waiting", { hasText: "2" }).waitFor();
  check(await page.locator("#shop-navigation a[href='/tables']").count(), 0);
  await shot("all-orders-desktop");

  // On a phone
  await page.setViewportSize({ width: 360, height: 780 });
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "No sideways scroll");
  await shot("all-orders-phone");
  await page.getByRole("button", { name: "Counter · 3" }).click();
  check([await part("Tables").count(), await part("Advance orders").count(), await part("Counter").count()], [0, 0, 1], "One kind at a time");
  await shot("all-orders-counter-phone");

  // Paid order: ready, then served, then gone
  await page.getByRole("button", { name: "Token 2 is ready" }).click();
  await page.locator(".paid-order").getByText("Ready", { exact: true }).first().waitFor();
  await page.getByRole("button", { name: "Token 2 was served" }).click();
  await page.locator(".paid-order").waitFor({ state: "detached" });
  // The menu book's order: accepted and billed here
  const book = page.getByRole("region", { name: "Counter · Fathima" });
  await book.getByRole("button", { name: /^Accept/ }).click();
  await book.getByRole("button", { name: /^Bill Counter · Fathima/ }).waitFor();
  checks += 2;
  await api(anu, `/table-orders/${(await api(anu, "/table-orders")).orders.find((order) => order.customerName === "Fathima")._id}`, "PATCH", { action: "decline", reason: "Left" });
  await book.waitFor({ state: "detached" });

  // The last one is paid: its receipt stays open though the list is empty
  await page.getByRole("button", { name: /^Take payment for Token 1/ }).click();
  await page.getByRole("dialog", { name: "Payment for Token 1" }).getByRole("button", { name: /^Complete sale/ }).click();
  const done = page.getByRole("dialog", { name: "Sale complete" });
  await done.waitFor();
  // Paid but not served: it moves to the paid ones until the kitchen is done.
  await page.locator(".paid-order", { hasText: "Token 1" }).waitFor({ state: "attached" });
  await api(anu, `/kitchen/${(await api(anu, "/kitchen")).orders.find((order) => order.token)._id}`, "PATCH", { state: "collected" });
  await page.locator(".paid-order").waitFor({ state: "detached" });
  check(await done.isVisible(), true, "The receipt does not vanish with the last order");
  await done.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByText("Nothing waiting at the counter").waitFor();

  // A table's last order, the same
  await page.getByRole("button", { name: "Tables · 1" }).click();
  const table = page.getByRole("region", { name: "Table 1" });
  await table.getByRole("button", { name: /^Accept/ }).click();
  await table.getByRole("button", { name: /^Bill Table 1/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /^(Complete sale|Take|Bill)/ }).last().click();
  await done.waitFor();
  await table.waitFor({ state: "detached" });
  check(await done.isVisible(), true);
  await done.getByRole("button", { name: "Done", exact: true }).click();

  // Advance orders keep their lists
  await page.getByRole("button", { name: "Advance · 1" }).click();
  await page.locator(".order-row", { hasText: "Beena" }).waitFor();
  await page.getByRole("button", { name: "Billed" }).click();
  await page.getByText("No billed orders yet").waitFor();
  await page.getByRole("button", { name: "All · 1" }).or(page.getByRole("button", { name: "All", exact: true })).first().click();
  await page.locator(".order-row", { hasText: "Beena" }).waitFor();
  checks += 2;
  // Without tables or a kitchen screen
  await save({ qrMenu: { enabled: false, ordering: true, tables: [] }, kitchen: { ...kitchen, screen: false, menuBook: false } });
  await page.reload();
  await page.getByRole("button", { name: "All · 1" }).waitFor();
  check(await views(), ["All · 1", "Counter", "Advance · 1"]);
  check(errors, []);
  console.log(`All orders: ${checks} checks passed`);
} catch (error) {
  console.error(error);
  await page?.screenshot({ path: "test-results/all-orders-failure.png" }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  await database?.stop();
}
