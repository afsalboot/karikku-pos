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
  const table = { id: "tab1e5aa", name: "Table 5", code: "abcdefgh2345" };
  const { sql } = database, password = randomUUID().slice(0, 12), passwordHash = await bcrypt.hash(password, 10);
  await insertRows(sql, "users", [
    { name: "Anu", username: "anu", passwordHash, role: "CASHIER", active: true },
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
  const kitchen = async (changes, more = {}) => {
    const { _id, createdAt, updatedAt, loyaltyEnabled, lastIssuedSequence, ...current } = await api(owner, "/settings");
    return send(owner, "/settings", "PATCH", { ...current, businessName: "Karikku Juice Shop", kitchen: { tokens: false, ticket: false, autoPrint: true, ...changes }, ...more });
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
  await admin.getByRole("switch", { name: "Order from the menu book" }).or(admin.getByLabel("Order from the menu book", { exact: true })).first().waitFor();
  await shot(admin, "settings");
  await admin.getByRole("button", { name: /^Save/ }).last().click();
  await admin.getByRole("region", { name: "Unsaved changes" }).waitFor({ state: "detached" });
  check((await api(owner, "/settings")).kitchen.menuBook, true);
  const data = await api(tv, "/menu-book");
  check([data.enabled, data.products.length], [true, 26]);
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

  // On a desktop, for a shop that still has the old choice of looks saved
  check((await kitchen({ menuBook: true, menuTheme: "classic" })).status, 200);
  const desk = await open(tv, "/menu-book", { width: 1440, height: 900 });
  await desk.getByRole("heading", { name: "Karikku Juice Shop" }).waitFor();
  await desk.waitForTimeout(400);
  await shot(desk, "desk-cover");
  for (let i = 0; i < 2; i++) { await desk.keyboard.press("ArrowRight"); await still(desk); }
  await shot(desk, "desk-open");
  await drag(desk, 1200, 800, 450, "desk-turning");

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
  ok(await phone.evaluate(() => document.querySelector(".mb-bar").getBoundingClientRect().bottom <= innerHeight + 1), "The buttons stay on the screen when a phone is turned");
  check(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight), true);

  // Choosing in the book: nothing to choose while the day is closed
  const book = await open(tv, "/menu-book", { width: 1180, height: 820 }, { hasTouch: true });
  await book.getByText("Not taking orders right now").waitFor();
  check((await send(tv, "/menu-book", "POST", {})).status, 400);
  await api(owner, "/day-sessions", "POST", { action: "open", openingCash: 100 });
  await book.reload();
  await book.getByText("Tap an item to order it").waitFor();
  const turnTo = async (page, name) => {
    await page.getByRole("button", { name: "Next page" }).click(); await still(page);
    await page.getByRole("button", { name: new RegExp(name) }).first().click(); await still(page);
  };
  await turnTo(book, "Fresh juice");
  // The expand button leaves only the book; the shrink button brings the rest back
  const back = book.getByRole("link", { name: "Back to New sale" });
  check(await back.count(), 1);
  await book.getByRole("button", { name: "Full screen" }).click();
  await book.getByRole("button", { name: "Leave full screen" }).waitFor();
  await book.waitForFunction(() => { const page = document.querySelector(".mb-side .mb-page").getBoundingClientRect(); return document.fullscreenElement && page.height >= innerHeight - 1; });
  check([await back.count(), await book.locator(".mb-nav p").isVisible()], [0, false], "No bar and no way back while full");
  await still(book);
  await shot(book, "full");
  await book.getByRole("button", { name: "Leave full screen" }).click();
  await back.waitFor();
  await book.waitForFunction(() => !document.fullscreenElement);
  await book.getByRole("button", { name: "All categories" }).click();
  await still(book);
  ok((await label(book)).startsWith("Pages 1 and 2"), "Back to the categories from anywhere");
  await book.getByRole("button", { name: /Fresh juice/ }).first().click();
  await still(book);
  const find = async (page, name) => { const item = page.locator(".mb-side").getByRole("button", { name: new RegExp(`^Add ${name}`) }); while (!(await item.count())) { await page.getByRole("button", { name: "Next page" }).click(); await still(page); } return item; };
  await (await find(book, "Karikku")).click();
  await book.locator(".mb-side").getByRole("button", { name: "One more Karikku" }).click();
  await book.locator(".mb-side").getByRole("button", { name: "One more Karikku" }).click();
  await book.locator(".mb-side").getByRole("button", { name: "One fewer Karikku" }).click();
  check(await book.locator(".mb-leaf").count(), 0, "Choosing does not turn the page");
  await book.getByRole("button", { name: "View your order, 2 items, ₹80" }).waitFor();
  // A swipe that starts on an item turns the page and adds nothing
  const spot = await (await find(book, "Karikku")).boundingBox(), leftHalf = spot.x < 590;
  const before = await label(book);
  await drag(book, spot.x + 60, leftHalf ? spot.x + 560 : spot.x - 400, spot.y + 20);
  ok((await label(book)) !== before);
  await book.getByRole("button", { name: /^View your order, 2 items/ }).waitFor();
  await (await find(book, "Mango")).click();
  const size = book.getByRole("dialog", { name: "Mango" });
  await size.getByText("Large").click();
  await size.getByRole("button", { name: /Add to cart/ }).click();
  await book.getByRole("button", { name: "View your order, 3 items, ₹180" }).waitFor();
  await shot(book, "chosen");
  check(await book.locator(".mb-side").getByRole("button", { name: /^Add Grape/ }).count(), 0, "Sold out cannot be chosen");
  await book.getByRole("button", { name: /^View your order/ }).click();
  const cart = book.getByRole("dialog", { name: "Your order" });
  await cart.getByLabel("Your name, so we can call you").fill("Fathima");
  await book.keyboard.press("ArrowLeft");
  check(await book.locator(".mb-leaf").count(), 0, "Typing does not turn pages");
  await shot(book, "cart");
  await cart.getByRole("button", { name: "Send order" }).click();
  await book.getByRole("dialog", { name: "Order sent" }).getByText("Thank you, Fathima!").waitFor();
  await shot(book, "sent");
  await book.getByRole("button", { name: "Done" }).click();
  await book.getByText("Tap an item to order it").waitFor();
  check(await label(book), "Cover", "Ready for the next customer");

  // It arrives with the tables' orders, on its own bill
  const post = (value) => send(tv, "/menu-book", "POST", { requestId: randomUUID(), guest: randomUUID(), shownTotal: 40, items: [{ productId: products.Karikku._id, addonIds: [], quantity: 1, note: "" }], table: "", ...value });
  check([(await post({})).status, (await post({ name: "Ravi", shownTotal: 1 })).status, (await post({ table: table.id })).status], [400, 409, 409], "A name, the right price and a known table");
  check((await post({ name: "Ravi" })).status, 201);
  const waiting = (await api(tv, "/table-orders")).orders;
  check(waiting.map((order) => [order.tableName, order.customerName, order.total]), [["Counter", "Fathima", 180], ["Counter", "Ravi", 40]]);
  ok(waiting[0].tableId !== waiting[1].tableId, "Two customers never share a bill");
  const staff = await open(owner, "/orders", { width: 1180, height: 820 });
  const card = staff.getByRole("region", { name: "Counter · Fathima" });
  await card.getByRole("button", { name: /^Accept/ }).click();
  await card.getByRole("button", { name: /^Bill Counter · Fathima/ }).waitFor();
  await shot(staff, "staff");
  await kitchen({ menuBook: true, screen: true }, { qrMenu: { enabled: true, ordering: false, calls: false, payFirst: false, tables: [table] } });
  check((await api(tv, "/kitchen")).orders.map((order) => [order.invoiceNumber, order.customerName]), [["Counter", "Fathima"]], "The kitchen sees it");
  check((await post({ table: table.id })).status, 201);

  // On a phone, for a table
  const hand = await open(tv, "/menu-book", { width: 390, height: 780 }, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await turnTo(hand, "Falooda");
  await hand.getByRole("button", { name: "Full screen" }).tap();
  await hand.getByRole("button", { name: "Leave full screen" }).waitFor();
  await still(hand);
  await (await find(hand, "Royal falooda")).tap();
  await shot(hand, "phone-chosen");
  await hand.getByRole("button", { name: "View your order, 1 item, ₹40" }).tap();
  await hand.getByLabel("Where are you sitting?").selectOption("Table 5");
  await shot(hand, "phone-cart");
  await hand.getByRole("button", { name: "Send order" }).tap();
  await hand.getByText("Our staff will accept it soon, for Table 5.").waitFor();
  check((await api(tv, "/table-orders")).orders.filter((order) => order.tableName === "Table 5").length, 2);

  await hand.getByRole("button", { name: "Done" }).tap();
  seen.length = 0;
  while (await hand.getByRole("button", { name: "Next page" }).count() && !(await hand.getByRole("button", { name: "Next page" }).isDisabled())) { await hand.getByRole("button", { name: "Next page" }).tap(); await still(hand); await read(hand); }
  check([seen.map((item) => item.name).sort(), cut], [Object.keys(products).sort(), []], "Full screen shows all of it");

  // Only to look at, when ordering from it is off
  await kitchen({ menuBook: true, menuOrder: false });
  check([(await api(tv, "/menu-book")).ordering, (await post({ name: "Ravi" })).status], [false, 409]);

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
