// Hold a bill and cart recovery, in a real browser against a disposable
// database. Needs a production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const base = "http://localhost:3105";
let database, server, browser, cookie;
async function api(path, method = "GET", body) {
  const response = await fetch(`${base}/api${path}`, { method, headers: { "Content-Type": "application/json", Origin: base, ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const result = await response.json();
  assert.ok(response.ok, result.message);
  return { ...result, response };
}
try {
  database = await startTestDatabase();
  const { sql } = database, password = randomUUID();
  await insertRows(sql, "users", { name: "Hold Tester", username: "holdtester", passwordHash: await bcrypt.hash(password, 10), role: "ADMIN", active: true });
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "3105"], { windowsHide: true, stdio: "ignore", env: { ...process.env, DATABASE_URL: database.url, JWT_SECRET: randomUUID().repeat(2) } });
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${base}/login`).then((r) => r.ok, () => false)) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  cookie = (await api("/auth/login", "POST", { username: "holdtester", password })).response.headers.get("set-cookie").split(";")[0];
  const category = (await api("/categories", "POST", { name: "Juice", active: true })).data;
  const made = {};
  for (const [name, basePrice] of [["Karikku", 60], ["Mango", 80], ["Lime", 30]])
    made[name] = (await api("/products", "POST", { name, categoryId: category._id, basePrice, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [] })).data;
  await api("/day-sessions", "POST", { action: "open", openingCash: 0 });

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  context.setDefaultTimeout(10000);
  const [name, value] = cookie.split("=");
  await context.addCookies([{ name, value, url: base }]);
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await mkdir("test-results", { recursive: true });
  const cart = page.locator("#current-sale"), dialog = page.getByRole("dialog", { name: "Bills on hold" });
  const tile = (product) => page.locator(".pos-product-card", { hasText: product }).getByRole("button").first();
  const heldButton = (count) => page.getByRole("button", { name: `Bills on hold, ${count}`, exact: true });
  const charge = (total) => cart.getByRole("button", { name: `Charge ₹${total}.00`, exact: true }).waitFor();
  const lines = () => cart.locator(".pos-cart-item").count();

  await page.goto(`${base}/pos`);
  await tile("Karikku").click();
  await tile("Karikku").click();
  await charge(120);
  await cart.getByRole("button", { name: "Add note for Karikku" }).click();
  await cart.getByRole("textbox", { name: "Note for Karikku" }).fill("Less ice");

  // A refresh, and a look at another page, keep the cart
  await page.reload();
  await charge(120);
  assert.equal(await cart.getByRole("textbox", { name: "Note for Karikku" }).inputValue(), "Less ice");
  await page.goto(`${base}/sales`);
  await page.goto(`${base}/pos`);
  await charge(120);
  const other = await context.newPage();
  await other.goto(`${base}/pos`);
  await other.locator(".pos-product-card").first().waitFor();
  assert.equal(await other.locator("#current-sale .pos-cart-item").count(), 0, "Another tab starts empty");
  await other.close();

  // Hold, serve the next customer, swap
  await cart.getByRole("button", { name: "Hold this sale" }).click();
  await heldButton(1).waitFor();
  assert.equal(await lines(), 0);
  await tile("Mango").click();
  await charge(80);
  await heldButton(1).click();
  await dialog.getByText("2 × Karikku").waitFor();
  await page.screenshot({ path: "test-results/held-bills-desktop.png" });
  await dialog.getByRole("button", { name: /^Open Bill/ }).click();
  await charge(120);
  assert.equal(await cart.getByRole("textbox", { name: "Note for Karikku" }).inputValue(), "Less ice");
  await heldButton(1).waitFor();
  await page.reload();
  await charge(120);
  await heldButton(1).click();
  await dialog.getByText("1 × Mango").waitFor();

  // Remove, then undo
  await dialog.getByRole("button", { name: /^Remove/ }).click();
  await dialog.getByText("No bills on hold").waitFor();
  await dialog.getByRole("button", { name: "Close Bills on hold" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await heldButton(1).waitFor();

  // Menu changes while on hold
  await tile("Lime").click();
  await charge(150);
  await cart.getByRole("button", { name: "Hold this sale" }).click();
  await heldButton(2).waitFor();
  const edit = (product, changes) => api(`/products/${made[product]._id}`, "PATCH", { name: product, categoryId: category._id, basePrice: made[product].basePrice, active: true, available: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [], ...changes });
  await edit("Karikku", { basePrice: 70 });
  await edit("Lime", { available: false });
  await page.reload();
  await page.locator(".pos-product-card", { hasText: "₹70" }).waitFor();
  await heldButton(2).click();
  await dialog.locator("li", { hasText: "Karikku" }).getByRole("button", { name: /^Open/ }).click();
  await charge(140);
  await page.getByText(/Lime is no longer available and was left out\. Prices were updated/).waitFor();

  // The payment is saved but the reply is lost: the bill waits on the device
  // and joins the saved sale when it is sent
  let lost = true;
  await page.route("**/api/sales", async (route) => {
    if (route.request().method() !== "POST" || !lost) return route.continue();
    lost = false;
    await route.fetch();
    await route.abort();
  });
  const pay = async () => {
    await cart.getByRole("button", { name: /^Charge/ }).click();
    const payment = page.getByRole("dialog", { name: "Payment", exact: true });
    await payment.getByRole("button", { name: /UPI/ }).first().click();
    await payment.locator("footer button, .modal-footer button").last().click();
  };
  await pay();
  await page.getByText("Saved on this device.", { exact: true }).waitFor();
  await page.getByRole("button", { name: "New sale", exact: true }).last().click();
  await page.locator(".offline-bar").waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.locator(".offline-bar").waitFor({ state: "detached" });
  assert.equal((await sql`select count(*)::int as n from pos.sales`)[0].n, 1, "Lost reply never bills twice");
  await page.reload();
  await heldButton(1).waitFor();
  assert.equal(await lines(), 0, "A paid cart does not come back");

  // Phone: hold from the cart sheet; the button row fits
  await page.setViewportSize({ width: 360, height: 780 });
  await tile("Karikku").click();
  await page.getByRole("button", { name: /^View cart/ }).click();
  const sheet = page.locator(".mobile-cart-sheet");
  await sheet.getByRole("button", { name: "Hold this sale" }).waitFor();
  await page.screenshot({ path: "test-results/held-bills-phone-cart.png" });
  await sheet.getByRole("button", { name: "Hold this sale" }).click();
  await sheet.waitFor({ state: "detached" });
  await heldButton(2).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "No sideways scroll");
  await page.screenshot({ path: "test-results/held-bills-phone.png" });
  await heldButton(2).click();
  await dialog.getByText("1 × Karikku").waitFor();
  await page.screenshot({ path: "test-results/held-bills-phone-list.png" });
  assert.deepEqual(errors, []);
  console.log("PASS: refresh recovery, hold, swap, remove and undo, menu changes, lost payment reply, phone.");
} catch (error) {
  console.error("TEST FAILED:", error);
  await browser?.contexts()[0]?.pages()[0]?.screenshot({ path: "test-results/held-bills-failure.png" }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  await database?.stop();
}
