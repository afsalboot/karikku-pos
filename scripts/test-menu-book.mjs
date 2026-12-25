// The menu book in real browsers: settings, prices, turning pages by finger,
// buttons, keys and the contents, on a tablet, a desktop and a phone. Uses a
// disposable database and needs a production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const port = 3143, base = `http://localhost:${port}`, shots = ".cache/screenshots";
let database, server, browser, checks = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
async function send(cookie, path, method = "GET", body) {
  const response = await fetch(`${base}/api${path}`, { method, headers: { "Content-Type": "application/json", Origin: base, ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, headers: response.headers, ...(await response.json()) };
}
try {
  await mkdir(shots, { recursive: true });
  database = await startTestDatabase();
  const { sql } = database, password = randomUUID().slice(0, 12), passwordHash = await bcrypt.hash(password, 10);
  await insertRows(sql, "users", [
    { name: "Owner", username: "owner", passwordHash, role: "ADMIN", active: true },
    { name: "Screens", username: "screens", passwordHash, role: "CASHIER", active: true },
  ]);
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(port)], { windowsHide: true, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, DATABASE_URL: database.url, JWT_SECRET: randomUUID().repeat(2) } });
  for (let i = 0; i < 80 && !(await fetch(`${base}/login`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
  const login = async (username) => (await send(null, "/auth/login", "POST", { username, password })).headers.get("set-cookie").split(";")[0];
  const [owner, tv] = await Promise.all(["owner", "screens"].map(login));
  const api = async (...args) => { const result = await send(...args); assert.ok(result.success, `${args[1]}: ${result.message}`); return result.data; };
  const menu = { "Fresh juice": ["Karikku", "Mango", "Pineapple", "Watermelon", "Orange", "Grape", "Mosambi"], Shakes: ["Sharjah shake", "Avocado shake", "Chikku shake", "Banana shake with dates and cashew nuts", "Oreo shake"], "Lime & soda": ["Fresh lime", "Mint lime", "Ginger lime", "Kulukki sarbath"], Falooda: ["Royal falooda", "Mini falooda"], "Ice cream": ["Vanilla", "Tender coconut", "Butterscotch"], Snacks: ["Veg cutlet", "Egg puffs", "Samosa", "Banana fritters", "French fries"] };
  const products = {};
  for (const [name, items] of Object.entries(menu)) {
    const category = await api(owner, "/categories", "POST", { name, active: true });
    for (const [i, item] of items.entries()) products[item] = await api(owner, "/products", "POST", { name: item, categoryId: category._id, basePrice: 40 + i * 10, active: true, addonsEnabled: false, addons: [], variantsEnabled: item === "Mango", variants: item === "Mango" ? [{ name: "Small", price: 60 }, { name: "Large", price: 100 }] : [] });
  }
  await sql`update pos.products set available = false where name = 'Grape'`;
  await sql`update pos.products set image_url = '/logo.png' where name in ('Karikku', 'Royal falooda')`;
  const kitchen = async (changes) => {
    const { _id, createdAt, updatedAt, loyaltyEnabled, lastIssuedSequence, ...current } = await api(owner, "/settings");
    return send(owner, "/settings", "PATCH", { ...current, businessName: "Karikku Juice Shop", kitchen: { tokens: false, ticket: false, autoPrint: true, ...changes } });
  };

  check((await send(null, "/menu-book")).status, 401);
  check(await api(tv, "/menu-book"), { enabled: false });
  check((await kitchen({})).status, 200);
  check([(await kitchen({ menuTheme: "neon" })).status, (await kitchen({ sayTimes: 9 })).status], [400, 400]);

  browser = await chromium.launch();
  const errors = [];
  const open = async (cookie, path, viewport, options = {}) => {
    const context = await browser.newContext({ viewport, ...options });
    const [name, value] = cookie.split("=");
    await context.addCookies([{ name, value, url: base }]);
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (line) => { if (line.type() === "error") errors.push(line.text()); });
    await page.goto(`${base}${path}`);
    return page;
  };
  const shot = (page, name) => page.screenshot({ path: `${shots}/menu-book-${name}.png` });

  // Turned on in Settings, with its look
  const admin = await open(owner, "/settings?section=screens", { width: 1280, height: 900 });
  await admin.getByRole("switch", { name: "Menu book" }).or(admin.getByLabel("Menu book", { exact: true })).first().click();
  await admin.getByText("How should the book look?").waitFor();
  await admin.getByText("Classic", { exact: true }).scrollIntoViewIfNeeded();
  await shot(admin, "settings");
  await admin.getByRole("button", { name: /^Save/ }).last().click();
  await admin.getByRole("region", { name: "Unsaved changes" }).waitFor({ state: "detached" });
  check((await api(owner, "/settings")).kitchen.menuBook, true);
  const data = await api(tv, "/menu-book");
  check([data.enabled, data.theme, data.products.length], [true, "standard", 26]);
  ok(!/cost/i.test(JSON.stringify(data)), "No costs");

  // A tablet lying down: two pages side by side
  const wide = await open(tv, "/menu-book", { width: 1180, height: 820 }, { hasTouch: true });
  const label = (page) => page.locator(".mb-nav p").innerText();
  const still = (page) => page.waitForFunction(() => document.querySelector(".mb-scene") && !document.querySelector(".mb-leaf"));
  await wide.getByRole("heading", { name: "Karikku Juice Shop" }).waitFor();
  await wide.waitForTimeout(400);
  const middle = (page) => page.evaluate(() => { const box = document.querySelector(".mb-page").getBoundingClientRect(); return Math.abs(box.left + box.width / 2 - innerWidth / 2) < 3; });
  ok(await middle(wide), "A closed book lies in the middle");
  await shot(wide, "cover");
  await wide.getByRole("button", { name: "Next page" }).click();
  await wide.waitForTimeout(380);
  await shot(wide, "opening");
  await still(wide);
  check((await label(wide)).startsWith("Pages 1 and 2"), true);
  await shot(wide, "open");
  // Held half way by a finger, then let go
  const drag = async (page, from, to, y, name) => {
    await page.mouse.move(from, y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) { await page.mouse.move(from + ((to - from) * i) / 8, y); await page.waitForTimeout(16); }
    if (name) await shot(page, name);
    await page.waitForTimeout(150);
    await page.mouse.up();
    await still(page);
  };
  await drag(wide, 1050, 700, 400, "turning");
  ok((await label(wide)).startsWith("Pages 3 and 4"), "Pulled far enough, it turns");
  await drag(wide, 1050, 960, 400);
  ok((await label(wide)).startsWith("Pages 3 and 4"), "A small pull falls back");
  await drag(wide, 150, 700, 400, "turning-back");
  ok((await label(wide)).startsWith("Pages 1 and 2"), "And back again");
  await wide.getByRole("button", { name: /Snacks/ }).click();
  await still(wide);
  await wide.locator(".mb-side").getByRole("heading", { name: "Snacks", exact: true }).waitFor();
  checks += 1;
  await wide.keyboard.press("ArrowLeft");
  await still(wide);
  // Every product appears once, fits its page, and shows its price
  while (!(await wide.getByRole("button", { name: "Previous page" }).isDisabled())) { await wide.getByRole("button", { name: "Previous page" }).click(); await still(wide); }
  const seen = [], cut = [];
  const read = async (page) => {
    const found = await page.evaluate(() => [...document.querySelectorAll(".mb-side .mb-inner")].map((inner) => ({ over: inner.scrollHeight - inner.clientHeight, items: [...inner.querySelectorAll(".mb-item")].map((item) => ({ name: item.querySelector("strong").textContent, text: item.innerText, over: item.scrollHeight - item.clientHeight })) })));
    for (const one of found) { if (one.over > 1) cut.push(one.over); for (const item of one.items) { seen.push(item); if (item.over > 1) cut.push(item.name); } }
  };
  while (!(await wide.getByRole("button", { name: "Next page" }).isDisabled())) { await wide.getByRole("button", { name: "Next page" }).click(); await still(wide); await read(wide); }
  check(seen.map((item) => item.name).sort(), Object.keys(products).sort());
  check(cut, [], "Nothing is cut off");
  const text = (name) => seen.find((item) => item.name === name).text.replace(/\s+/g, " ");
  ok(/from ₹60/.test(text("Mango")) && /Large ₹100/.test(text("Mango")), text("Mango"));
  ok(/Sold out/.test(text("Grape")), text("Grape"));
  check(await label(wide), "Back cover");
  ok(await middle(wide));

  // The other look, on a desktop
  check((await kitchen({ menuBook: true, menuTheme: "classic" })).status, 200);
  const desk = await open(tv, "/menu-book", { width: 1440, height: 900 });
  await desk.locator('[data-book="classic"]').waitFor();
  await desk.waitForTimeout(400);
  await shot(desk, "classic-cover");
  for (let i = 0; i < 2; i++) { await desk.keyboard.press("ArrowRight"); await still(desk); }
  await shot(desk, "classic-open");
  await drag(desk, 1200, 800, 450, "classic-turning");

  // A phone: one page at a time, by touch
  const phone = await open(tv, "/menu-book", { width: 390, height: 780 }, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await phone.getByRole("heading", { name: "Karikku Juice Shop" }).waitFor();
  const cdp = await phone.context().newCDPSession(phone);
  const touch = (type, x) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: 400 }] });
  const swipe = async (from, to, name) => {
    await touch("touchStart", from);
    for (let i = 1; i <= 8; i++) { await touch("touchMove", from + ((to - from) * i) / 8); await phone.waitForTimeout(16); }
    if (name) await shot(phone, name);
    await touch("touchEnd");
    await still(phone);
  };
  await swipe(340, 120);
  ok((await label(phone)).startsWith("Page 1 of"), await label(phone));
  await swipe(340, 200, "phone-turning");
  ok((await label(phone)).startsWith("Page 2 of"), await label(phone));
  await shot(phone, "phone");
  await swipe(60, 280);
  ok((await label(phone)).startsWith("Page 1 of"), await label(phone));
  await phone.setViewportSize({ width: 780, height: 390 });
  await phone.waitForTimeout(300);
  await shot(phone, "phone-side");
  check(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight), true);

  // Without animations it changes at once; the More menu links to it
  const calm = await open(tv, "/menu-book", { width: 1180, height: 820 }, { reducedMotion: "reduce" });
  await calm.getByRole("button", { name: "Next page" }).click();
  check([await calm.locator(".mb-leaf").count(), (await label(calm)).startsWith("Pages 1")], [0, true]);
  const pos = await open(tv, "/pos", { width: 390, height: 780 });
  await pos.getByRole("button", { name: /More/ }).last().click();
  await pos.getByRole("link", { name: /Menu book/ }).waitFor();
  checks += 1;
  check(errors, []);
  console.log(`Menu book: ${checks} checks passed`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  await database?.stop?.();
}
