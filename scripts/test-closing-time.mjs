// The closing-time reminder on every staff screen. Uses a disposable database
// and needs a production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const port = 3155, base = `http://localhost:${port}`;
let database, server, browser, page, checks = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };
const indiaTime = (minutes) => new Date(Date.now() + (330 + minutes) * 60000).toISOString().slice(11, 16);
async function send(cookie, path, method = "GET", body) {
  const response = await fetch(`${base}/api${path}`, { method, headers: { "Content-Type": "application/json", Origin: base, ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, headers: response.headers, ...(await response.json()) };
}
try {
  database = await startTestDatabase();
  const { sql } = database, password = randomUUID().slice(0, 12), passwordHash = await bcrypt.hash(password, 10);
  await insertRows(sql, "users", [{ name: "Owner", username: "owner", passwordHash, role: "ADMIN", active: true }, { name: "Anu", username: "anu", passwordHash, role: "CASHIER", active: true }]);
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(port)], { windowsHide: true, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, DATABASE_URL: database.url, JWT_SECRET: randomUUID().repeat(2) } });
  for (let i = 0; i < 80 && !(await fetch(`${base}/login`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
  const login = async (username) => (await send(null, "/auth/login", "POST", { username, password })).headers.get("set-cookie").split(";")[0];
  const owner = await login("owner");
  const api = async (...args) => { const result = await send(...args); assert.ok(result.success, `${args[1]}: ${result.message}`); return result.data; };
  const juice = await api(owner, "/categories", "POST", { name: "Juice", active: true });
  await api(owner, "/products", "POST", { name: "Karikku", basePrice: 80, categoryId: juice._id, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [] });
  const save = async (changes) => { const { _id, createdAt, updatedAt, loyaltyEnabled, lastIssuedSequence, ...current } = await api(owner, "/settings"); return api(owner, "/settings", "PATCH", { ...current, ...changes }); };
  const { kitchen } = await api(owner, "/settings");
  await save({ kitchen: { ...kitchen, tokens: true, screen: true, customerDisplay: true, menuBook: true } });
  await api(owner, "/day-sessions", "POST", { action: "open", openingCash: 500 });
  await sql`update pos.day_sessions set opened_at = now() - interval '3 hours'`;
  const view = () => api(owner, "/day-sessions?view=closing");

  // Off until chosen
  check(Object.keys(await view()), ["now"]);
  const roles = await send(await login("anu"), "/day-sessions?view=closing");
  const allowed = roles.status === 200;

  await mkdir("test-results", { recursive: true });
  browser = await chromium.launch({ headless: true });
  const open = async (cookie, viewport) => {
    const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
    context.setDefaultTimeout(15000);
    const [name, value] = cookie.split("=");
    await context.addCookies([{ name, value, url: base }]);
    return context;
  };
  const context = await open(owner, { width: 1280, height: 900 }), errors = [];
  page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  const button = page.locator(".closing-reminder"), shot = (file) => page.screenshot({ path: `test-results/${file}.png` });
  const asked = (from = page) => from.waitForResponse((r) => r.url().includes("view=closing"));
  const visit = async (path) => { const reply = asked(); await page.goto(base + path); await reply; };
  // Nothing that can be tapped lies under it
  const over = (selector) => page.evaluate((one) => {
    const a = document.querySelector(".closing-reminder").getBoundingClientRect();
    return [...document.querySelectorAll(one)].filter((el) => { const b = el.getBoundingClientRect(); return b.width && b.left < a.right && b.right > a.left && b.top < a.bottom && b.bottom > a.top; }).length;
  }, selector);

  // The owner sets it in Settings, and it shows at once
  await visit("/settings?section=notifications");
  check(await button.count(), 0);
  check(await page.getByLabel("Closing time", { exact: true }).count(), 0, "The time is asked only when it is on");
  await page.getByRole("switch", { name: "Remind to close the cash register" }).click();
  await page.getByLabel("Closing time", { exact: true }).fill(indiaTime(-2));
  await shot("closing-settings");
  await page.getByRole("button", { name: "Save changes" }).click();
  await button.waitFor();
  await button.getByText(/^Closing time was /).waitFor();
  checks += 2;
  check((await view()).openedOn.length, 10);

  // Every staff screen, wide and on a phone
  for (const [size, viewport] of [["desktop", { width: 1280, height: 900 }], ["tablet", { width: 900, height: 1100 }], ["phone", { width: 360, height: 780 }]]) {
    await page.setViewportSize(viewport);
    for (const path of ["/dashboard", "/sales", "/orders", "/products", "/customers", "/expenses", "/reports", "/settings", "/users", "/account", "/kitchen", "/pos"]) {
      await page.goto(base + path);
      await button.waitFor();
      const box = await button.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height && box.height >= 44, `${path} on ${size}: ${JSON.stringify(box)}`);
      check(await over(".bottom-bar, #shop-navigation, .sm-savebar"), 0, `${path} on ${size}`);
      if (path === "/kitchen") await shot(`closing-kitchen-${size}`);
    }
    await page.getByRole("button", { name: /Karikku/ }).first().click();
    if (viewport.width < 1024) await page.locator(".pos-mobile-summary").waitFor();
    check(await over(".pos-mobile-summary, .bottom-bar, .cart-panel"), 0, `Cart on ${size}`);
    await shot(`closing-pos-${size}`);
  }
  // An open window covers the button, not the other way round
  await page.locator(".pos-mobile-summary").click();
  await page.waitForTimeout(500);
  await shot("closing-cart-phone");
  check(await page.evaluate(() => { const b = document.querySelector(".closing-reminder").getBoundingClientRect(); return Boolean(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2).closest(".closing-reminder")); }), false);
  await page.keyboard.press("Escape");
  // On a phone also over the More menu
  await page.getByRole("button", { name: "More", exact: true }).click();
  check(await button.isVisible(), true);
  check(await over("#more-panel a, #more-panel button"), 0, "Nothing in More is covered");
  await shot("closing-more-phone");
  await page.getByRole("button", { name: "Close More" }).click();

  // Settings on a wide screen: the end of the menu can be scrolled free
  await page.setViewportSize({ width: 1280, height: 700 });
  await visit("/settings");
  await button.waitFor();
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(400);
  await shot("closing-settings-end");
  check(await over(".sm-side-nav"), 0, "Settings menu");
  // Not for customers
  for (const path of ["/customer-display", "/menu-book", "/orders-ready"]) {
    await page.goto(base + path);
    await page.waitForLoadState("load");
    await page.waitForTimeout(700);
    check(await button.count(), 0, path);
  }

  // A tap opens the register, where it is not needed
  await visit("/sales");
  await button.click();
  await page.waitForURL(`${base}/day-closing`);
  await page.getByRole("heading", { name: "Cash register", exact: true }).waitFor();
  check(await button.count(), 0);
  // A day left open from before
  await sql`update pos.day_sessions set opened_at = now() - interval '2 days', business_date = '2026-12-01'`;
  await visit("/sales");
  await button.getByText("Still open from 1 Dec 2026").waitFor();

  // Before closing time nothing shows; then it does by itself, even with the connection gone
  await sql`update pos.day_sessions set opened_at = now() - interval '3 hours'`;
  await save({ closing: { remind: true, time: indiaTime(4) } });
  const later = await context.newPage();
  await later.clock.install();
  const reply = asked(later);
  await later.goto(`${base}/sales`);
  await reply;
  await later.waitForTimeout(500);
  check(await later.locator(".closing-reminder").count(), 0);
  await context.setOffline(true);
  await later.clock.runFor(6 * 60000);
  await later.locator(".closing-reminder").waitFor();
  checks += 1;
  await context.setOffline(false);
  await later.close();

  // Someone whose role cannot use the register gets no button
  await save({ closing: { remind: true, time: indiaTime(-2) } });
  const staff = await open(await login("anu"), { width: 1280, height: 900 }), other = await staff.newPage();
  await other.goto(`${base}/pos`);
  if (allowed) await other.locator(".closing-reminder").waitFor();
  else {
    await other.getByRole("button", { name: /Karikku/ }).first().waitFor();
    await other.waitForTimeout(1000);
    check(await other.locator(".closing-reminder").count(), 0);
  }
  await staff.close();

  // Closed: gone everywhere
  await visit("/sales");
  await button.waitFor();
  await sql`update pos.day_sessions set status = 'CLOSED', closed_at = now()`;
  await visit("/sales");
  await page.waitForTimeout(300);
  check(await button.count(), 0);
  check(Object.keys(await view()), ["now"]);
  check(errors, []);
  console.log(`Closing time: ${checks} checks passed (cashier may use the register: ${allowed})`);
} catch (error) {
  console.error(error);
  await page?.screenshot({ path: "test-results/closing-failure.png" }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  await database?.stop();
}
