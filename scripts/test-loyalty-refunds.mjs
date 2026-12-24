// Refunds and cancellations must leave a customer's rewards as if the bill was
// never made. Disposable database; needs a production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";

const base = "http://localhost:3131", password = randomBytes(6).toString("hex");
let db, server, output = "", assertions = 0;
const same = (actual, expected, message) => { assert.deepEqual(actual, expected, message); assertions++; };
async function call(path, method = "GET", data, cookie = "") {
  const response = await fetch(`${base}/api${path}`, { method, headers: { "Content-Type": "application/json", Origin: base, ...(cookie ? { Cookie: cookie } : {}) }, body: data === undefined ? undefined : JSON.stringify(data) });
  return { response, status: response.status, ...(await response.json()) };
}
try {
  db = await startTestDatabase();
  const { sql } = db;
  await promisify(execFile)(process.execPath, ["scripts/seed-admin.mjs"], { env: { ...process.env, DATABASE_URL: db.url, SEED_ADMIN_USERNAME: "testadmin", SEED_ADMIN_PASSWORD: password }, windowsHide: true });
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "3131"], { env: { ...process.env, DATABASE_URL: db.url, JWT_SECRET: randomBytes(48).toString("hex"), NODE_ENV: "production" }, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  for (const stream of [server.stdout, server.stderr]) stream.on("data", (chunk) => { output = (output + chunk).slice(-8000); });
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error("Test server exited");
    if (await fetch(`${base}/login`).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  const login = await call("/auth/login", "POST", { username: "testadmin", password });
  const cookie = login.response.headers.get("set-cookie").split(";")[0];
  const category = await call("/categories", "POST", { name: "Drinks", active: true }, cookie);
  const product = await call("/products", "POST", { name: "Juice", categoryId: category.data._id, basePrice: 200, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [] }, cookie);
  await call("/day-sessions", "POST", { action: "open", openingCash: 0 }, cookie);
  const config = (await call("/loyalty/settings", "GET", undefined, cookie)).data;
  Object.assign(config.wallet, { cashbackPercentage: 5, minimumBillAmount: 100, minimumRedemption: 0, maximumRedemptionPercent: 100 });
  Object.assign(config.stamp, { requiredPurchases: 3, maximumFreeProductValue: 50 });
  Object.assign(config.visit, { requiredVisits: 2, periodDays: 10, rewardAmount: 30, minimumBillAmount: 100, countEverySale: false });
  const configure = async () => same((await call("/loyalty/settings", "PATCH", config, cookie)).status, 200, "Loyalty rules saved");
  await configure();

  let phone = 9000000000;
  const newCustomer = async (loyalty = {}, extra = {}) => {
    const c = { _id: randomBytes(12).toString("hex"), name: "Test", phone: String(phone++), loyalty: { enabled: true, walletBalance: 0, lifetimeEarned: 0, lifetimeRedeemed: 0, stampCount: 0, availableStampRewards: 0, visitCount: 0, tier: "Bronze", ...loyalty }, ...extra };
    await insertRows(sql, "customers", c);
    return c;
  };
  const buy = async (c, loyalty, total = 200) => {
    const r = await call("/sales", "POST", { requestId: randomUUID(), customer: { name: c.name, phone: c.phone }, items: [{ productId: product.data._id, addonIds: [], quantity: 1, note: "" }], discount: { type: "fixed", value: 0 }, paymentMethod: "Cash", cashReceived: total, ...(loyalty ? { loyalty: { walletAmount: 0, stampReward: false, birthdayReward: false, ...loyalty } } : {}) }, cookie);
    same(r.status, 201, `Checkout: ${r.message}`);
    return r.data;
  };
  const undo = async (sale, status = "REFUNDED") => {
    const r = await call(`/sales/${sale._id}`, "PATCH", { status, reason: "Test" }, cookie);
    same(r.status, 200, `${status}: ${r.message}`);
    return r.data;
  };
  // What a customer can see or spend.
  const state = async (c) => {
    const [{ loyalty: l }] = await sql`select loyalty from pos.customers where _id = ${c._id}`;
    return { wallet: l.walletBalance, earned: l.lifetimeEarned, redeemed: l.lifetimeRedeemed, stamps: l.stampCount, rewards: l.availableStampRewards, visits: l.visitCount || 0, birthday: l.birthdayRewardUsedYear || null };
  };

  for (const status of ["REFUNDED", "CANCELLED"]) {
    const c = await newCustomer({ walletBalance: 100, lifetimeEarned: 100, stampCount: 1 });
    const before = await state(c);
    const sale = await buy(c, { walletAmount: 40 }, 160);
    same(await state(c), { wallet: 68, earned: 108, redeemed: 40, stamps: 2, rewards: 0, visits: 1, birthday: null }, "Bill changes the rewards");
    const undone = await undo(sale, status);
    same(await state(c), before, `${status} restores wallet, stamps and visits`);
    same([undone.loyaltySummary.reversed.walletReturned, undone.loyaltySummary.reversed.walletTaken], [40, 8], "Response says what changed");
    same((await call(`/sales/${sale._id}`, "PATCH", { status: "REFUNDED", reason: "Again" }, cookie)).status, 409, "Cannot be undone twice");
    same(await state(c), before, "Second attempt changes nothing");

    const r = await newCustomer({ stampCount: 3, availableStampRewards: 1 });
    const full = await state(r);
    await undo(await buy(r, { stampReward: true }, 150), status);
    same(await state(r), full, `${status} returns a used free drink`);

    const b = await newCustomer({}, { dateOfBirth: new Date() });
    const fresh = await state(b);
    const birthday = await buy(b, { birthdayReward: true }, 100);
    same((await state(b)).birthday !== null, true, "Birthday reward used");
    await undo(birthday, status);
    same(await state(b), fresh, `${status} returns the birthday reward`);
  }

  // A stamp that completes the card
  const card = await newCustomer({ stampCount: 2 });
  await undo(await buy(card), "CANCELLED");
  same((({ stamps, rewards }) => [stamps, rewards])(await state(card)), [2, 0], "Unlocked reward goes with its stamp");

  // Streak reward, earned on the second day
  const streak = await newCustomer({ visitCount: 1, visitPeriodStart: new Date(Date.now() - 2 * 86400000).toISOString(), lastVisitDate: new Date(Date.now() - 2 * 86400000).toISOString() });
  const streakSale = await buy(streak);
  same([(await state(streak)).wallet, (await state(streak)).visits], [40, 0], "Streak reward paid");
  await undo(streakSale);
  same([(await state(streak)).wallet, (await state(streak)).visits], [0, 1], "Streak reward and visit undone");

  // Wrong bill corrected with a second one: the visit stays until both go
  const fix = await newCustomer();
  const wrong = await buy(fix), right = await buy(fix);
  await undo(wrong, "CANCELLED");
  same((({ wallet, stamps, visits }) => [wallet, stamps, visits])(await state(fix)), [10, 1, 1], "The good bill keeps its rewards and the visit");
  await undo(right, "CANCELLED");
  same((({ wallet, stamps, visits }) => [wallet, stamps, visits])(await state(fix)), [0, 0, 0], "Nothing is left when both go");

  // Cashback already spent
  const spent = await newCustomer();
  const earned = await buy(spent);
  await buy(spent, { walletAmount: 10 }, 190);
  await sql`update pos.customers set loyalty = loyalty || '{"walletBalance":3}'::jsonb where _id = ${spent._id}`;
  const short = await undo(earned);
  same([(await state(spent)).wallet, short.loyaltySummary.reversed.walletShort], [0, 7], "Wallet stops at zero and reports the shortfall");

  // A bill saved before visits were recorded on sales
  const old = await newCustomer({ walletBalance: 50 });
  const oldSale = await buy(old, { walletAmount: 50 }, 150);
  await sql`update pos.sales set loyalty_summary = loyalty_summary - 'visit' where _id = ${oldSale._id}`;
  await undo(oldSale);
  same((({ wallet, stamps, visits }) => [wallet, stamps, visits])(await state(old)), [50, 0, 0], "Older bills are undone too");

  // Loyalty switched off after the sale, and bills without a customer
  const off = await newCustomer({ walletBalance: 20 });
  const offSale = await buy(off, { walletAmount: 20 }, 180);
  config.enabled = false; await configure();
  await undo(offSale);
  same((await state(off)).wallet, 20, "Wallet money returns even when loyalty is off");
  const walkIn = await call("/sales", "POST", { requestId: randomUUID(), items: [{ productId: product.data._id, addonIds: [], quantity: 1, note: "" }], discount: { type: "fixed", value: 0 }, paymentMethod: "Cash", cashReceived: 200 }, cookie);
  await undo(walkIn.data, "CANCELLED");

  // The history must add up to the change in each wallet
  const drift = await sql`select 1 from pos.loyalty_transactions where transaction_type = 'REFUND' and program_type = 'WALLET' and balance_after <> balance_before + amount`;
  same(drift.length, 0, "History balances add up");
  console.log(`PASS: ${assertions} loyalty refund and cancellation assertions.`);
} catch (error) {
  console.error(error, output);
  process.exitCode = 1;
} finally {
  server?.kill();
  await db?.stop();
}
