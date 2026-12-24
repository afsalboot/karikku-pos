// Reward expiry and member tiers: the API, then the screens that show them.
// Disposable database; needs a production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import { businessDate } from "../src/lib/dates.js";
import { addDays, addMonths } from "../src/lib/loyalty-rules.js";
import bcrypt from "bcryptjs";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const base = "http://localhost:3132", password = randomBytes(6).toString("hex"), today = businessDate();
let db, server, browser, page, output = "", checks = 0;
const same = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks++; };
const at = (day) => new Date(`${day}T12:00:00+05:30`);
try {
  db = await startTestDatabase();
  const { sql } = db;
  await insertRows(sql, "users", [{ name: "Owner", username: "owner", passwordHash: await bcrypt.hash(password, 10), role: "ADMIN", active: true }]);
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "3132"], { env: { ...process.env, DATABASE_URL: db.url, JWT_SECRET: randomBytes(48).toString("hex"), NODE_ENV: "production" }, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  for (const stream of [server.stdout, server.stderr]) stream.on("data", (chunk) => { output = (output + chunk).slice(-6000); });
  for (let i = 0; i < 80 && !(await fetch(`${base}/login`).then((r) => r.ok, () => false)); i++) await new Promise((r) => setTimeout(r, 250));
  let cookie = "";
  const call = async (path, method = "GET", data) => {
    const response = await fetch(`${base}/api${path}`, { method, headers: { "Content-Type": "application/json", Origin: base, Cookie: cookie }, body: data && JSON.stringify(data) });
    if (path === "/auth/login") cookie = response.headers.get("set-cookie").split(";")[0];
    return { status: response.status, ...(await response.json()) };
  };
  const api = async (...args) => { const r = await call(...args); assert.ok(r.success, `${args[0]}: ${r.message}`); return r.data; };
  await api("/auth/login", "POST", { username: "owner", password });
  const category = await api("/categories", "POST", { name: "Juice", active: true });
  const product = await api("/products", "POST", { name: "Karikku", categoryId: category._id, basePrice: 200, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [] });
  const config = await api("/loyalty/settings");
  same(config.tiers, { enabled: true, silverSpend: 3000, goldSpend: 10000, silverExtraCashback: 0, goldExtraCashback: 0 });
  Object.assign(config.wallet, { minimumRedemption: 0, maximumRedemptionPercent: 100, cashbackPercentage: 5 });
  Object.assign(config.visit, { enabled: false });
  const configure = () => api("/loyalty/settings", "PATCH", config);
  await configure();

  let phone = 9000000000;
  const customer = async (name, loyalty = {}, history = []) => {
    const c = { _id: randomBytes(12).toString("hex"), name, phone: String(phone++), loyalty: { enabled: true, walletBalance: 0, lifetimeEarned: 0, lifetimeRedeemed: 0, stampCount: 0, availableStampRewards: 0, visitCount: 0, tier: "Bronze", ...loyalty } };
    await insertRows(sql, "customers", c);
    for (const [type, program, amount, day] of history)
      await insertRows(sql, "loyalty_transactions", { customerId: c._id, transactionType: type, programType: program, amount, description: "Old", createdAt: at(day) });
    return c;
  };
  const loyaltyOf = async (c) => (await sql`select loyalty from pos.customers where _id = ${c._id}`)[0].loyalty;
  const buy = (c, loyalty, quantity = 1) => api("/sales", "POST", { requestId: randomUUID(), customer: { name: c.name, phone: c.phone }, items: [{ productId: product._id, addonIds: [], quantity, note: "" }], discount: { type: "fixed", value: 0 }, paymentMethod: "UPI", ...(loyalty ? { loyalty: { walletAmount: 0, stampReward: false, birthdayReward: false, ...loyalty } } : {}) });
  const open = async () => {
    await sql`update pos.day_sessions set status = 'CLOSED', closed_at = now() where status = 'OPEN'`;
    await api("/day-sessions", "POST", { action: "open", openingCash: 0, openingAdjustmentReason: "Test" });
  };
  const lastDay = addMonths(today, -6), gone = addDays(lastDay, -4);

  // Wallet: only what is older than six months goes, oldest first
  const old = await customer("Old money", { walletBalance: 70, lifetimeEarned: 100 }, [["EARN", "WALLET", 60, gone], ["EARN", "WALLET", 40, addDays(today, -20)]]);
  const recent = await customer("Recent", { walletBalance: 40 }, [["EARN", "WALLET", 40, addDays(today, -20)]]);
  const unknown = await customer("No history", { walletBalance: 55 });
  const off = await customer("Loyalty off", { enabled: false, walletBalance: 60 }, [["EARN", "WALLET", 60, gone]]);
  const drink = await customer("Old drink", { stampCount: 5, availableStampRewards: 1, stampCarry: 2 }, [["STAMP_EARNED", "STAMP", 0, addDays(today, -91)]]);
  const freshDrink = await customer("New drink", { stampCount: 5, availableStampRewards: 1 }, [["STAMP_EARNED", "STAMP", 0, addDays(today, -90)]]);
  await open();
  const wallets = async () => Promise.all([old, recent, unknown, off].map(async (c) => (await loyaltyOf(c)).walletBalance));
  same(await wallets(), [40, 40, 55, 60], "Only old money expires");
  same((await loyaltyOf(old)).lifetimeExpired, 30);
  same((({ availableStampRewards: a, stampCount: b, stampCarry: c }) => [a, b, c])(await loyaltyOf(drink)), [0, 2, 0], "The next card carries on");
  same((await loyaltyOf(freshDrink)).availableStampRewards, 1, "Day 90 still counts");
  await open();
  same(await wallets(), [40, 40, 55, 60], "Opening again changes nothing");
  const entries = await sql`select program_type, amount, balance_before, balance_after, status from pos.loyalty_transactions where transaction_type = 'EXPIRED' order by program_type desc`;
  same(entries.map((e) => [e.programType, Number(e.amount), Number(e.balanceBefore), Number(e.balanceAfter), e.status]), [["WALLET", -30, 70, 40, "EXPIRED"], ["STAMP", 0, 0, 0, "EXPIRED"]]);
  const report = await api("/loyalty/report");
  same([Number(report.summary.expired), Number(report.summary.redeemed)], [30, 0], "Expired money is not counted as used");

  // Warnings
  const soon = await customer("Soon", { walletBalance: 80 }, [["EARN", "WALLET", 50, addDays(lastDay, 10)], ["EARN", "WALLET", 30, today]]);
  const by = addMonths(addDays(lastDay, 10), 6);
  same((await api(`/loyalty/customer?customerId=${soon._id}`)).rewards.expiring, { wallet: { amount: 50, by }, stamp: null });
  same((await api(`/customers/${freshDrink._id}`)).program.expiring, { wallet: null, stamp: { by: today } });
  const printed = await buy(soon);
  same(printed.loyaltySummary.walletExpiring, { amount: 50, by }, "The receipt warns too");
  same((await buy(soon, { walletAmount: 50 })).loyaltySummary.walletExpiring, undefined, "Spending uses the oldest money first");

  // Refunds after expiry
  const late = await customer("Late refund");
  const lateSale = await buy(late);
  const past = at(gone);
  await sql`update pos.sales set created_at = ${past} where _id = ${lateSale._id}`;
  await sql`update pos.loyalty_transactions set created_at = ${past} where sale_id = ${lateSale._id}`;
  await open();
  same((await loyaltyOf(late)).walletBalance, 0, "Cashback expired");
  await buy(late);
  await api(`/sales/${lateSale._id}`, "PATCH", { status: "REFUNDED", reason: "Test" });
  same((await loyaltyOf(late)).walletBalance, 10, "Expired cashback is not taken twice");

  // Tiers
  const regular = await customer("Regular");
  const first = await buy(regular, null, 14);
  same([(await loyaltyOf(regular)).tier, first.loyaltySummary.tierReached], ["Bronze", undefined]);
  const second = await buy(regular);
  same([(await loyaltyOf(regular)).tier, second.loyaltySummary.tierReached], ["Silver", "Silver"], "3000 is enough for Silver");
  same((await api(`/customers/${regular._id}`)).program.tier, { name: "Silver", spent: 3000, next: "Gold", remaining: 7000, extraCashback: 0 });
  config.tiers.silverExtraCashback = 2; await configure();
  same((await buy(regular)).loyaltySummary.cashbackEarned, 14, "5% + 2% of 200");
  same((await buy(recent)).loyaltySummary.cashbackEarned, 10, "Bronze keeps the normal rate");
  await api(`/sales/${first._id}`, "PATCH", { status: "REFUNDED", reason: "Test" });
  same((await loyaltyOf(regular)).tier, "Bronze", "A refund moves the tier back");
  config.tiers.silverSpend = 400; config.tiers.goldSpend = 500; await configure();
  same((await loyaltyOf(regular)).tier, "Silver", "New limits apply at once");
  await sql`update pos.sales set created_at = ${at(addDays(addMonths(today, -12), -1))} where customer_id = ${regular._id}`;
  await open();
  same((await loyaltyOf(regular)).tier, "Bronze", "Spending older than 12 months stops counting");
  config.tiers.enabled = false; await configure();
  same((await api(`/loyalty/rewards?customerId=${regular._id}`)).tier, null, "Tiers can be switched off");
  same((await call("/loyalty/settings", "PATCH", { tiers: { ...config.tiers, goldSpend: 100 } })).status, 400);
  // A Settings page from before the update sends no tiers
  const { _id, createdAt, updatedAt, loyaltyEnabled, lastIssuedSequence, ...page1 } = await api("/settings");
  const { tiers, ...withoutTiers } = config;
  await api("/settings", "PATCH", { ...page1, loyalty: withoutTiers });
  same((await api("/loyalty/settings")).tiers, tiers, "An old Settings page keeps the saved tiers");
  Object.assign(config.tiers, { enabled: true, silverSpend: 3000, goldSpend: 10000, silverExtraCashback: 1, goldExtraCashback: 2 });

  // Expiry switched off, and a damaged record must not stop the shop opening
  const kept = await customer("Kept", { walletBalance: 60 }, [["EARN", "WALLET", 60, gone]]);
  config.wallet.expiryMonths = 0; await configure(); await open();
  same((await loyaltyOf(kept)).walletBalance, 60, "0 means never");
  config.wallet.expiryMonths = 6; await configure();
  await sql`update pos.customers set loyalty = loyalty || '{"walletBalance":"broken"}'::jsonb where _id = ${unknown._id}`;
  await open();
  same((await sql`select 1 from pos.day_sessions where status = 'OPEN'`).length, 1, "The day still opens");
  same((await loyaltyOf(kept)).walletBalance, 60, "Nothing is half done");
  await sql`update pos.customers set loyalty = loyalty || '{"walletBalance":55}'::jsonb where _id = ${unknown._id}`;
  await open();
  same((await loyaltyOf(kept)).walletBalance, 0, "It catches up at the next opening");

  // Screens
  const show = await customer("Anitha", { walletBalance: 80, lifetimeEarned: 110, lifetimeExpired: 30, stampCount: 5, availableStampRewards: 1 }, [["EARN", "WALLET", 50, addDays(lastDay, 10)], ["EARN", "WALLET", 30, today], ["STAMP_EARNED", "STAMP", 0, today]]);
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Kolkata", locale: "en-IN" });
  const [name, value] = cookie.split(/=(.*)/s);
  await context.addCookies([{ name, value, url: base }]);
  page = await context.newPage(); page.setDefaultTimeout(10000);
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const shot = async (file) => { await page.waitForTimeout(500); await page.screenshot({ path: `test-results/${file}.png` }); };
  await page.goto(`${base}/settings?section=loyalty`);
  await page.getByRole("button", { name: /Loyalty and rewards/ }).first().click();
  const tierCard = page.locator('[data-setting="loyalty.tiers"]');
  await tierCard.getByRole("button", { name: /Configure/ }).click();
  await tierCard.scrollIntoViewIfNeeded();
  await tierCard.getByLabel("Gold: spent in 12 months (₹)").fill("9000");
  await shot("loyalty-tiers-settings");
  await page.locator('[data-setting="loyalty.wallet"]').getByRole("button", { name: /Configure/ }).click();
  await page.getByLabel("Wallet money expires after (months)").fill("12");
  await shot("loyalty-expiry-settings");
  await page.getByRole("button", { name: "Save changes" }).first().click();
  await page.getByText("Settings saved successfully").waitFor();
  const saved = await api("/loyalty/settings");
  same([saved.tiers.goldSpend, saved.wallet.expiryMonths], [9000, 12], "Saved from the Settings page");
  await configure();
  await page.goto(`${base}/customers`);
  await page.getByText("Anitha", { exact: true }).filter({ visible: true }).first().click();
  await page.getByText(/₹50.00 expires soon/).waitFor();
  await page.getByText("Bronze member").waitFor();
  await shot("loyalty-customer");

  // At checkout, then on the bill: the warning, the drink's date and the new tier
  await page.goto(`${base}/pos`);
  await page.locator(".pos-product-card", { hasText: "Karikku" }).getByRole("button").first().click();
  const cart = page.locator("#current-sale");
  await cart.getByRole("button", { name: "Add customer" }).click();
  await cart.getByRole("combobox", { name: "Phone number" }).fill(show.phone);
  await page.getByRole("option", { name: /Anitha/ }).first().click();
  for (let i = 0; i < 14; i++) await page.locator(".pos-product-card", { hasText: "Karikku" }).getByRole("button").first().click();
  await cart.getByRole("button", { name: /^Charge/ }).click();
  const payment = page.getByRole("dialog", { name: "Payment", exact: true });
  await payment.getByText(/₹50.00 in this wallet expires soon/).waitFor();
  await payment.getByText(/use by /).first().waitFor();
  await shot("loyalty-checkout-expiry");
  await payment.getByRole("button", { name: /UPI/ }).first().click();
  await payment.getByRole("button", { name: /^Complete sale/ }).click();
  const success = page.getByRole("dialog", { name: "Sale complete" });
  await success.getByText("Now a Silver member", { exact: true }).waitFor();
  await shot("loyalty-success");
  const paper = success.locator(".receipt").first();
  same([await paper.locator(".receipt-expiry").count(), await paper.locator(".receipt-reward-by").count(), await paper.locator(".receipt-tier").textContent()], [1, 1, "You are now a Silver member"], "Printed on the bill");
  await page.setContent(`<div style="background:#fff;width:80mm">${await paper.evaluate((el) => [...document.querySelectorAll("link[rel=stylesheet]")].map((l) => `<link rel="stylesheet" href="${l.href}">`).join("") + el.outerHTML)}</div>`);
  await page.waitForTimeout(800);
  await page.locator(".receipt").screenshot({ path: "test-results/loyalty-receipt.png" });
  same(errors, []);
  console.log(`PASS: ${checks} reward expiry and member tier checks.`);
} catch (error) {
  console.error(`TEST FAILED after ${checks} checks:`, error, output);
  await page?.screenshot({ path: "test-results/loyalty-expiry-failure.png" }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  await db?.stop();
}
