// Order types, happy hour prices, combos, partial refunds and advance orders:
// the API first, then real browsers. Uses a disposable database and needs a
// production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { businessDate } from "../src/lib/dates.js";

const port = 3134, base = `http://localhost:${port}`;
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
  const karikku = await makeProduct({ name: "Karikku", basePrice: 80, costPrice: 30 });
  const mango = await makeProduct({ name: "Mango", basePrice: 80, variantsEnabled: true, variants: [{ name: "Large", price: 100, cost: 40 }] });
  const large = mango.variants[0]._id;
  const saveSettings = async (changes) => {
    const { _id, createdAt, updatedAt, loyaltyEnabled, lastIssuedSequence, ...current } = await api(owner, "/settings");
    return api(owner, "/settings", "PATCH", { ...current, businessName: "Karikku Juice Shop", upiId: "shop@upi", ...changes });
  };
  const bill = (items, changes = {}) => ({ requestId: randomUUID(), items: items.map(([product, quantity, extra]) => ({ productId: product._id, quantity, ...extra })), discount: { type: "fixed", value: 0 }, paymentMethod: "Cash", ...changes });
  const sell = (body) => api(anu, "/sales", "POST", body);
  await api(owner, "/day-sessions", "POST", { action: "open", openingCash: 1000 });
  const drawer = async () => (await api(owner, "/day-sessions")).current.expectedCash;

  // ---- Order types ----
  check((await send(anu, "/sales", "POST", bill([[karikku, 1]], { orderType: "Takeaway" }))).status, 400, "Off until turned on");
  await saveSettings({ orderTypes: { enabled: true, types: ["Counter", "Swiggy"] } });
  check((await sell(bill([[karikku, 1]], { orderType: "Swiggy" }))).orderType, "Swiggy");
  check((await send(anu, "/sales", "POST", bill([[karikku, 1]], { orderType: "Zomato" }))).status, 400);
  check((await api(owner, `/sales?orderType=Swiggy&from=${businessDate()}&to=${businessDate()}`)).total, 1);

  // ---- Combos ----
  const parts = [{ productId: karikku._id, variantId: null, quantity: 2 }, { productId: mango._id, variantId: large, quantity: 1 }];
  const family = await makeProduct({ name: "Family pack", basePrice: 220, combo: parts });
  check((await send(owner, "/products", "POST", { name: "Bad", categoryId: juice._id, basePrice: 9, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [], combo: [{ productId: family._id, variantId: null, quantity: 2 }] })).status, 400, "No combo in a combo");
  const packs = await sell(bill([[family, 1]]));
  check([packs.total, packs.items[0].combo], [220, [{ name: "Karikku", quantity: 2 }, { name: "Mango", variant: "Large", quantity: 1 }]]);
  check(Number((await sql`select items->0->>'unitCost' as cost from pos.sales where _id = ${packs._id}`)[0].cost), 100, "Costs what is inside");
  check((await send(owner, "/products/bulk", "PATCH", { action: "delete", ids: [karikku._id] })).status >= 400, true, "Used in a combo");

  // ---- Happy hour ----
  const always = { name: "Evening offer", days: [1, 2, 3, 4, 5, 6, 7], from: "00:00", to: "23:59", type: "percentage", value: 25, categories: [juice._id] };
  await saveSettings({ happyHour: { enabled: true, rules: [always] } });
  const cheap = await sell(bill([[karikku, 2], [family, 1]], { shownTotal: 340 }));
  check([cheap.total, cheap.items[0].unitPrice, cheap.items[0].productDiscount.name], [340, 60, "Evening offer"]);
  const wrong = await send(anu, "/sales", "POST", bill([[karikku, 1]], { shownTotal: 80 }));
  check([wrong.status, wrong.reason], [409, "PRICES_CHANGED"], "Never charges other than what was shown");
  await saveSettings({ happyHour: { enabled: false, rules: [always] } });

  // ---- Partial refund ----
  const before = await drawer();
  const big = await sell(bill([[karikku, 3], [mango, 1, { variantId: large }]], { discount: { type: "percentage", value: 10 }, paymentMethod: "Split", payments: [{ method: "Cash", amount: 100 }, { method: "UPI", amount: 206 }] }));
  check([big.total, await drawer()], [306, before + 100]);
  const give = (changes) => ({ requestId: randomUUID(), items: [{ line: 0, quantity: 1 }], reason: "Spilled", method: "Cash", billTotal: 306, ...changes });
  check((await send(anu, `/sales/${big._id}`, "PATCH", give())).status, 403, "Needs the refund permission");
  const first = give(), [one, two] = await Promise.all([send(owner, `/sales/${big._id}`, "PATCH", first), send(owner, `/sales/${big._id}`, "PATCH", first)]);
  check([one.data.total, two.data.refunds.length], [234, 1], "Sent twice, refunded once");
  check([one.data.status, one.data.refunds[0].amount, one.data.payments], ["COMPLETED", 72, [{ method: "Cash", amount: 28 }, { method: "UPI", amount: 206 }]]);
  check(await drawer(), before + 28, "The cash left the drawer");
  check((await send(owner, `/sales/${big._id}`, "PATCH", give())).status, 409, "Another person changed the bill");
  check((await send(owner, `/sales/${big._id}`, "PATCH", give({ billTotal: 234, items: [{ line: 0, quantity: 2 }, { line: 1, quantity: 1 }] }))).status, 400, "Everything is a full refund");
  check((await api(owner, `/sales?status=PARTIAL&from=${businessDate()}&to=${businessDate()}`)).total, 1);
  const report = await api(owner, `/reports?from=${businessDate()}&to=${businessDate()}`);
  const partial = report.voidTotals.find((row) => row._id === "PARTIAL");
  check([Number(partial.orders), Number(partial.amount)], [1, 72]);
  check(report.orderTypes.find((row) => row._id === "Swiggy").orders, 1);

  // ---- Advance orders ----
  const tomorrow = new Date(Math.ceil(Date.now() / 60000) * 60000 + 86400000).toISOString();
  const later = (changes) => { const { paymentMethod: _m, ...rest } = bill([[karikku, 2], [family, 1]]); return { ...rest, dueAt: tomorrow, customer: { name: "Fathima", phone: "9876543210" }, note: "Leave at the gate", orderType: "Counter", ...changes }; };
  const cash = await drawer(), body = later({ advance: { method: "Cash", amount: 100 }, shownTotal: 380 });
  const [order, again] = await Promise.all([api(anu, "/advance-orders", "POST", body), api(anu, "/advance-orders", "POST", body)]);
  check([order._id === again._id, order.total, order.paid, order.balance, await drawer()], [true, 380, 100, 280, cash + 100], "Saved once");
  check((await send(anu, "/advance-orders", "POST", later({ dueAt: "2020-01-01T00:00:00.000Z" }))).status, 400);
  check((await send(anu, "/advance-orders", "POST", later({ advance: { method: "Cash", amount: 381 } }))).status, 400);
  const act = (id, action, cookie = anu) => send(cookie, `/advance-orders/${id}`, "PATCH", action);
  const pay = { action: "pay", requestId: randomUUID(), method: "UPI", amount: 50 };
  const paidOnce = await act(order._id, pay); ok(paidOnce.success, paidOnce.message);
  const repaid = await act(order._id, pay); check(repaid.data.order.balance, 230, "Paid once");
  const details = { action: "update", dueAt: tomorrow, customer: { name: "Fathima", phone: "9876543210" }, orderType: "Counter", note: "" };
  // The agreed price stays when the menu changes.
  await sql`update pos.products set base_price = 95 where _id = ${karikku._id}`;
  check((await act(order._id, { ...details, quantities: [1, 1] })).data.order.total, 300);
  check((await act(order._id, { ...details, quantities: [1, 0] })).status, 400, "Less than already paid");
  check((await act(order._id, { action: "bill", balance: 999, paymentMethod: "Cash" })).status, 409);
  const make = { action: "bill", balance: 150, paymentMethod: "Cash", cashReceived: 200 };
  const [billed, repeat] = await Promise.all([act(order._id, make), act(order._id, make)]);
  check([billed.status, repeat.status, billed.data.sale._id === repeat.data.sale._id], [200, 200, true], "Billed once");
  check([billed.data.sale.total, billed.data.sale.payments, billed.data.sale.advance.amount, billed.data.sale.changeGiven], [300, [{ method: "Cash", amount: 250 }, { method: "UPI", amount: 50 }], 150, 50]);
  check(await drawer(), cash + 250, "The advance is counted once in the drawer");
  check((await act(order._id, { action: "cancel", reason: "x", keepAdvance: false }, owner)).status, 409);
  const dropped = await api(anu, "/advance-orders", "POST", later({ advance: { method: "Cash", amount: 60 } }));
  check((await act(dropped._id, { action: "cancel", reason: "Changed mind", keepAdvance: false })).status, 403, "Money needs the refund permission");
  check([(await act(dropped._id, { action: "cancel", reason: "Changed mind", keepAdvance: false }, owner)).status, await drawer()], [200, cash + 250], "Given back");
  const paidFull = await api(anu, "/advance-orders", "POST", later({ advance: { method: "UPI", amount: 410 } }));
  check((await act(paidFull._id, { action: "bill", balance: 0 })).data.sale.total, 410, "Nothing left to pay");
  await sql`update pos.products set base_price = 80 where _id = ${karikku._id}`;
  const lateOrder = await api(anu, "/advance-orders", "POST", later({ customer: { name: "Late Lijo", phone: "9000000001" } }));
  await sql`update pos.advance_orders set due_at = now() - interval '1 hour' where _id = ${lateOrder._id}`;
  const due = await api(anu, "/advance-orders?view=due");
  check([Number(due.today) >= 0, Number(due.late)], [true, 1]);

  // ---- Browsers ----
  await mkdir("test-results", { recursive: true });
  browser = await chromium.launch({ headless: true });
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
  const shot = (key, file) => pages[key].screenshot({ path: `test-results/${file}.png` });
  const fits = async (key, message) => {
    // A size change lays the page out again first.
    await pages[key].waitForFunction(() => document.documentElement.scrollWidth <= innerWidth + 1, null, { timeout: 2000 }).catch(() => {});
    ok(await pages[key].evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `No sideways scroll: ${message}`);
  };
  const desk = { width: 1280, height: 900 }, hand = { width: 360, height: 780 };

  // Settings: type an order type, add a happy hour
  const admin = await open("admin", owner, "/settings", desk);
  const tab = (name) => admin.locator(".sm-side-item, .sm-tab", { hasText: name }).first().click();
  const save = async () => { await admin.getByRole("button", { name: /^Save/ }).last().click(); await admin.getByText("All changes saved").waitFor(); };
  await tab("Order type and charges");
  await admin.getByLabel("New order type").fill("counter");
  await admin.getByText("counter is already in the list").waitFor();
  await admin.getByLabel("New order type").fill("Home delivery");
  await admin.getByLabel("New order type").press("Enter");
  check(await admin.getByLabel("Order type 3").inputValue(), "Home delivery");
  await shot("admin", "orders-settings-types");
  await save();
  check((await api(owner, "/settings")).orderTypes.types, ["Counter", "Swiggy", "Home delivery"]);
  await tab("Discounts");
  await admin.getByRole("switch", { name: "Happy hour prices" }).click();
  const hour = admin.locator(".happy-hour-rule");
  await hour.getByRole("group", { name: "Days" }).getByRole("button", { name: "Sun" }).click();
  await shot("admin", "orders-settings-happy");
  await save();
  check((await api(owner, "/settings")).happyHour.rules[0].days, [1, 2, 3, 4, 5, 6]);
  await admin.setViewportSize(hand);
  await fits("admin", "settings on a phone");
  await saveSettings({ happyHour: { enabled: true, rules: [always] }, kitchen: { tokens: true, ticket: false, autoPrint: true, screen: true } });

  // New sale: pills, the happy hour line and an order for later
  const pos = await open("pos", anu, "/pos", desk);
  const cart = pos.locator("#current-sale"), tile = (name) => pos.locator(".pos-product-card", { hasText: name }).getByRole("button").first();
  await pos.locator(".due-orders").waitFor();
  await pos.locator(".happy-hour").getByText(/Evening offer until 11:59 pm/).waitFor();
  await tile("Family pack").click();
  await pos.locator(".pos-product-card").nth(1).getByRole("button").first().click();
  await cart.getByRole("button", { name: "Charge ₹280.00" }).waitFor();
  await cart.getByRole("button", { name: "Home delivery" }).click();
  await shot("pos", "orders-pos");
  await cart.getByRole("button", { name: "Order for later" }).click();
  const laterBox = pos.getByRole("dialog", { name: "Order for later" });
  await laterBox.getByLabel("Order time").fill("10:30");
  await laterBox.getByLabel("Order date").fill(tomorrow.slice(0, 10)).catch(async () => {
    await laterBox.getByLabel("Order date").click();
    await pos.getByRole("button", { name: /Next month/ }).click();
    await pos.getByRole("gridcell").getByText("15", { exact: true }).first().click();
  });
  await laterBox.getByLabel("Phone number").fill("9812345678");
  await laterBox.getByLabel(/name/i).first().fill("Beena");
  await laterBox.getByLabel("Advance paid now").fill("80");
  await shot("pos", "orders-later");
  await laterBox.getByRole("button", { name: "Save order" }).click();
  await pos.getByText(/Order #\d+ saved/).waitFor();
  await cart.getByRole("button", { name: /^Charge/ }).isDisabled();

  // The Orders page: list, edit, bill
  await pos.goto(`${base}/orders`);
  await pos.getByRole("heading", { name: /Late/ }).waitFor();
  await shot("pos", "orders-list");
  await pos.locator(".order-row", { hasText: "Beena" }).click();
  const drawerBox = pos.getByRole("dialog", { name: "Advance order" });
  await drawerBox.locator(".order-balance").getByText("₹200.00").waitFor();
  await drawerBox.getByText("An advance was paid").waitFor();
  await shot("pos", "orders-details");
  await drawerBox.getByRole("button", { name: "Edit" }).click();
  const edit = pos.getByRole("dialog", { name: "Edit order" });
  await edit.getByRole("button", { name: "One more Karikku" }).click();
  await shot("pos", "orders-edit");
  await edit.getByRole("button", { name: "Save" }).click();
  await drawerBox.locator(".order-balance").getByText("₹260.00").waitFor();
  await drawerBox.getByRole("button", { name: "Take advance" }).click();
  const advance = pos.getByRole("dialog", { name: "Take advance" });
  await advance.getByLabel("Amount").fill("60");
  await advance.getByRole("button", { name: "Record ₹60.00" }).click();
  await drawerBox.locator(".order-balance").getByText("₹200.00").waitFor();
  await drawerBox.getByRole("button", { name: "Print slip" }).click();
  await pos.locator(".order-slip").getByText("Beena").waitFor();
  await shot("pos", "orders-slip");
  await pos.getByRole("dialog", { name: /^Order #/ }).getByRole("button", { name: "Close", exact: true }).click();
  await drawerBox.getByRole("button", { name: /Collect ₹200.00/ }).click();
  const billBox = pos.getByRole("dialog", { name: "Bill this order" });
  await billBox.getByRole("button", { name: /Cash/ }).first().click();
  await shot("pos", "orders-bill");
  await billBox.getByRole("button", { name: /^Complete sale/ }).click();
  const done = pos.getByRole("dialog", { name: "Sale complete" });
  await done.getByRole("button", { name: "Done" }).waitFor();
  await shot("pos", "orders-complete");
  await done.getByRole("button", { name: "Done" }).click();
  await pos.locator(".order-row", { hasText: "Beena" }).waitFor({ state: "detached" });
  await pos.getByRole("button", { name: /^Advance/ }).click();
  await pos.getByRole("button", { name: "Billed" }).click();
  await pos.locator(".order-row", { hasText: "Beena" }).waitFor();

  // Kitchen, an item refund and the combo form
  const kitchen = await open("kitchen", anu, "/kitchen", desk);
  await kitchen.locator(".kitchen-order").getByText("2 × Karikku").first().waitFor();
  await kitchen.locator(".kitchen-order").getByText("Home delivery").waitFor();
  await shot("kitchen", "orders-kitchen");
  await admin.setViewportSize(desk);
  await admin.goto(`${base}/sales`);
  await admin.locator(".sales-invoice").first().click();
  const saleBox = admin.getByRole("dialog", { name: "Sale details" });
  await saleBox.getByRole("button", { name: "Return some items" }).click();
  const refund = admin.getByRole("dialog", { name: "Return items" });
  await refund.getByRole("button", { name: "Return one more Karikku" }).click();
  await refund.getByRole("button", { name: "Quality problem" }).click();
  await refund.locator(".refund-amount").getByText("₹60.00").waitFor();
  await shot("admin", "orders-refund");
  await refund.getByRole("button", { name: "Give back ₹60.00" }).click();
  await saleBox.locator(".sale-refunds").waitFor();
  await shot("admin", "orders-refunded");
  // 3% cashback on ₹340 becomes 3% on ₹280, and nothing once the whole bill goes back.
  const beena = async () => (await sql`select loyalty from pos.customers where phone = '9812345678'`)[0].loyalty;
  check([(await beena()).walletBalance, (await beena()).stampCount], [8.4, 1], "Rewards follow the smaller bill");
  const [rest] = await sql`select _id from pos.sales where customer->>'phone' = '9812345678'`;
  await api(owner, `/sales/${rest._id}`, "PATCH", { status: "REFUNDED", reason: "All of it" });
  check([(await beena()).walletBalance, (await beena()).stampCount], [0, 0], "A full refund afterwards takes the rest");
  await admin.goto(`${base}/products/${family._id}/edit`);
  await admin.locator(".combo-saving").getByText(/₹260.00 when bought separately/).waitFor();
  await admin.locator(".combo-editor").scrollIntoViewIfNeeded();
  await shot("admin", "orders-combo");
  await admin.getByLabel("Combo item 1 quantity").fill("3");
  await admin.getByRole("button", { name: /^Save/ }).first().click();
  await admin.getByText("Product updated").waitFor();
  check((await api(owner, `/products/${family._id}`)).combo[0].quantity, 3);
  await admin.goto(`${base}/reports`);
  await admin.getByRole("button", { name: /^Sales/ }).first().click();
  await admin.locator(".order-types").getByText("Swiggy").waitFor();

  // Phones
  await admin.setViewportSize(hand);
  await admin.goto(`${base}/orders?open=${lateOrder._id}`);
  await admin.getByRole("dialog", { name: "Advance order" }).getByText("Late Lijo").waitFor();
  await fits("admin", "order on a phone");
  await shot("admin", "orders-details-phone");
  await admin.getByRole("button", { name: "Cancel order" }).click();
  const cancel = admin.getByRole("dialog", { name: "Cancel order" });
  await cancel.getByLabel("Reason").fill("No answer on the phone");
  await cancel.getByRole("button", { name: "Cancel order", exact: true }).click();
  await admin.getByRole("dialog", { name: "Advance order" }).getByText("No answer on the phone").waitFor();
  await admin.getByRole("button", { name: "Close Advance order" }).click();
  await admin.waitForURL(`${base}/orders`);
  await api(anu, "/advance-orders", "POST", later({ customer: { name: "Fathima Beevi Kunjumuhammed", phone: "9876543210" }, happy: undefined }));
  await admin.reload();
  await admin.locator(".order-row").first().waitFor();
  await fits("admin", "orders on a phone");
  await shot("admin", "orders-list-phone");
  await admin.goto(`${base}/products/${family._id}/edit`);
  await admin.locator(".combo-saving").waitFor();
  await admin.locator(".combo-editor").scrollIntoViewIfNeeded();
  await fits("admin", "combo form on a phone");
  await shot("admin", "orders-combo-phone");
  await admin.goto(`${base}/account`);
  await admin.getByText("This works in the Karikku POS app for Android.").waitFor();
  check(errors, []);
  console.log(`PASS: ${checks} checks: order types, happy hour, combos, item refunds, advance orders.`);
} catch (error) {
  console.error(`TEST FAILED after ${checks} checks:`, error);
  await Promise.all(Object.entries(pages).map(([key, page]) => page.screenshot({ path: `test-results/orders-failure-${key}.png` }).catch(() => {})));
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  await database?.stop();
}
