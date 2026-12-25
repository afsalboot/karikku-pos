// Every dropdown is the shop's own one and looks the same. Uses a disposable
// database and needs a production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const port = 3156, base = `http://localhost:${port}`;
let database, server, browser, page;
try {
  database = await startTestDatabase();
  const { sql } = database, password = randomUUID().slice(0, 12), passwordHash = await bcrypt.hash(password, 10);
  await insertRows(sql, "users", [{ name: "Owner", username: "owner", passwordHash, role: "ADMIN", active: true }]);
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(port)], { windowsHide: true, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, DATABASE_URL: database.url, JWT_SECRET: randomUUID().repeat(2) } });
  for (let i = 0; i < 80 && !(await fetch(`${base}/login`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
  let cookie = "";
  const api = async (path, method = "GET", body) => {
    const response = await fetch(`${base}/api${path}`, { method, headers: { "Content-Type": "application/json", Origin: base, Cookie: cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const result = await response.json();
    assert.ok(result.success, `${path}: ${result.message}`);
    if (path === "/auth/login") cookie = response.headers.get("set-cookie").split(";")[0];
    return result.data;
  };
  await api("/auth/login", "POST", { username: "owner", password });
  const juice = await api("/categories", "POST", { name: "Juice", active: true });
  const product = { basePrice: 80, categoryId: juice._id, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [] };
  const first = await api("/products", "POST", { ...product, name: "Karikku" });
  const { _id, createdAt, updatedAt, loyaltyEnabled, lastIssuedSequence, ...settings } = await api("/settings");
  await api("/settings", "PATCH", { ...settings, kitchen: { ...settings.kitchen, menuBook: true, customerDisplay: true }, qrMenu: { ...settings.qrMenu, enabled: true, ordering: true, tables: [{ id: "aaaaaaa1", name: "Table 1", code: "tableonecode" }] } });
  await api("/day-sessions", "POST", { action: "open", openingCash: 500 });
  await api("/sales", "POST", { requestId: randomUUID(), items: [{ productId: first._id, quantity: 1 }], discount: { type: "fixed", value: 0 }, paymentMethod: "Cash" });
  await insertRows(sql, "products", Array.from({ length: 30 }, (_, i) => ({ ...product, name: `Juice ${i}` })));

  await mkdir("test-results", { recursive: true });
  browser = await chromium.launch({ headless: true });
  const looks = {}, seen = new Set(), dead = [];
  const look = async (where, size) => {
    const found = await page.evaluate(() => [...document.querySelectorAll("select")].filter((el) => el.getClientRects().length).map((el) => {
      const s = getComputedStyle(el), arrow = el.parentElement.querySelector("svg"), a = arrow?.getBoundingClientRect(), b = el.getBoundingClientRect();
      return {
        name: el.getAttribute("aria-label") || el.labels[0]?.firstChild?.textContent.trim() || el.id || "?",
        own: Boolean(el.closest(".picker-select")),
        style: [s.height, s.fontSize, s.fontWeight, s.fontFamily.split(",")[0], s.color, s.backgroundColor, s.borderTopWidth, s.borderTopColor, s.borderTopLeftRadius, s.paddingLeft, s.appearance, a ? `arrow ${a.width} at ${Math.round(b.right - a.right)}` : "no arrow"].join(" | "),
      };
    }));
    for (const one of found) {
      const id = `${where} › ${one.name}`;
      seen.add(id);
      if (!one.own) dead.push(id);
      ((looks[size] ||= {})[one.style] ||= new Set()).add(id);
    }
  };
  for (const [size, viewport] of [["phone", { width: 390, height: 800 }], ["desktop", { width: 1280, height: 900 }]]) {
    const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
    context.setDefaultTimeout(10000);
    const [name, value] = cookie.split("=");
    await context.addCookies([{ name, value, url: base }]);
    page = await context.newPage();
    const visit = async (path) => { await page.goto(base + path); await page.waitForLoadState("load"); await page.waitForTimeout(700); };
    const tap = async (locator) => { if (await locator.count()) { await locator.first().click(); await page.waitForTimeout(400); return true; } return false; };
    for (const path of ["/dashboard", "/sales", "/orders", "/products", "/products/add", "/customers", "/expenses", "/expenses?add=1", "/reports", "/day-closing", "/users", "/customer-display", ...["invoice", "checkout", "ordertypes", "payments", "discounts", "tables", "kitchen", "screens", "loyalty", "notifications", "printing", "data"].map((one) => `/settings?section=${one}`)]) {
      await visit(path);
      await look(path, size);
      if (["/sales", "/expenses", "/users", "/customers", "/products"].includes(path) && (await tap(page.getByRole("button", { name: /^(More filters|Filters?)/ })))) await look(`${path} filters`, size);
      if (path === "/users") { await visit(path); if (await tap(page.getByRole("button", { name: /^(Add|New) (user|staff)/i }))) await look("/users add", size); }
      if (path === "/reports") for (const tab of await page.getByRole("tab").all()) { await tab.click(); await page.waitForTimeout(300); await look(`/reports ${await tab.textContent()}`, size); }
      if (path.endsWith("=loyalty")) for (const more of await page.locator(".settings-modern .sm-content button[aria-expanded=false]").all()) { await more.click().catch(() => {}); await page.waitForTimeout(150); await look(path, size); }
    }
    // The menu book's order, on the shop's tablet
    await visit("/menu-book");
    for (let i = 0; i < 8 && !(await page.getByRole("button", { name: /^View your order/ }).count()); i++) {
      if (!(await tap(page.locator("button:visible", { hasText: /Karikku|Juice \d/ })))) await tap(page.getByRole("button", { name: "Next page" }));
    }
    await page.getByRole("button", { name: /^View your order/ }).click();
    const table = page.getByLabel("Where are you sitting?");
    await table.waitFor();
    await look("menu book order", size);
    await table.click();
    await page.locator(".select-panel").getByRole("option", { name: "Table 1" }).waitFor();
    await page.screenshot({ path: `test-results/dropdown-table-${size}.png` });
    await page.locator(".select-panel").getByRole("option", { name: "Table 1" }).click();
    assert.equal(await table.inputValue(), "aaaaaaa1");
    await page.screenshot({ path: `test-results/dropdown-table-chosen-${size}.png` });
    await context.close();
  }
  console.log([...seen].sort().join("\n"));
  for (const [size, all] of Object.entries(looks)) { console.log(`\n== ${size}`); for (const [style, names] of Object.entries(all)) console.log(style, "\n    ", [...names].join("; ")); }
  assert.deepEqual(dead, [], "Plain browser dropdowns");
  for (const [size, all] of Object.entries(looks)) assert.equal(Object.keys(all).length, 1, `One look on ${size}`);
  console.log(`Dropdowns: ${seen.size} checked, all the same`);
} catch (error) {
  console.error(error);
  await page?.screenshot({ path: "test-results/dropdowns-failure.png" }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  await database?.stop();
}
