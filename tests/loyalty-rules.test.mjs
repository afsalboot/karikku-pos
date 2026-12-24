import test from "node:test";
import assert from "node:assert/strict";
import { addDays, addMonths, expiredAmount, expiringSoon, tierCashback, tierFor, tierProgress, walletLots } from "../src/lib/loyalty-rules.js";
import { loyaltySettingsSchema } from "../src/lib/settings-validation.js";
import { defaults } from "../src/lib/settings-defaults.js";

const credit = (day, amount, extra = {}) => ({ saleId: null, at: `${day}T06:00:00Z`, amount, taken: false, returned: false, ...extra });

test("months and days are added on the calendar", () => {
  assert.equal(addMonths("2026-08-31", 6), "2027-02-28");
  assert.equal(addMonths("2026-12-14", 6), "2027-06-14");
  assert.equal(addMonths("2027-03-31", -1), "2027-02-28");
  assert.equal(addDays("2026-12-15", 90), "2027-03-15");
});
test("the oldest money is spent first and expires first", () => {
  const rows = [credit("2026-01-10", 50), credit("2026-05-10", 30)];
  assert.equal(expiredAmount(walletLots(80, rows, 6), "2026-07-10"), 0, "Still usable on the last day");
  assert.equal(expiredAmount(walletLots(80, rows, 6), "2026-07-11"), 50);
  assert.equal(expiredAmount(walletLots(45, rows, 6), "2026-07-11"), 15, "35 of the old money was spent");
  assert.equal(expiredAmount(walletLots(30, rows, 6), "2026-07-11"), 0, "Only the new money is left");
});
test("the shop's date counts, not UTC", () => {
  const late = [{ ...credit("2026-01-10", 10), at: "2026-01-10T19:00:00Z" }];
  assert.equal(walletLots(10, late, 6)[0].lastDay, "2026-07-11");
});
test("money without a history, or with expiry off, never expires", () => {
  assert.equal(expiredAmount(walletLots(100, [credit("2020-01-01", 10)], 6), "2026-07-11"), 10);
  assert.equal(expiredAmount(walletLots(100, [], 6), "2026-07-11"), 0);
  assert.equal(expiredAmount(walletLots(100, [credit("2020-01-01", 100)], 0), "2026-07-11"), 0);
});
test("a refunded bill's earnings do not shelter older money", () => {
  const rows = [credit("2026-01-10", 50), credit("2026-07-01", 40, { saleId: "a" }), { ...credit("2026-07-02", -40, { saleId: "a" }), taken: true, returned: true }];
  assert.equal(expiredAmount(walletLots(50, rows, 6), "2026-07-11"), 50);
  const back = [credit("2026-07-02", 20, { saleId: "a", returned: true }), { ...credit("2026-07-02", -5, { saleId: "a" }), taken: true, returned: true }];
  assert.equal(expiredAmount(walletLots(20, back, 6), "2026-07-11"), 0, "Returned money starts again");
});
test("the warning covers the next 30 days", () => {
  const lots = walletLots(80, [credit("2026-01-10", 50), credit("2026-01-20", 10), credit("2026-05-10", 20)], 6);
  assert.deepEqual(expiringSoon(lots, "2026-06-20"), { amount: 60, by: "2026-07-10" });
  assert.equal(expiringSoon(lots, "2026-06-01"), null);
});
test("tiers follow spending", () => {
  const tiers = { ...defaults.loyalty.tiers, silverExtraCashback: 1, goldExtraCashback: 2 };
  assert.deepEqual([2999.99, 3000, 9999, 10000].map((n) => tierFor(n, tiers)), ["Bronze", "Silver", "Silver", "Gold"]);
  assert.deepEqual(tierProgress(3500, tiers), { name: "Silver", spent: 3500, next: "Gold", remaining: 6500, extraCashback: 1 });
  assert.equal(tierProgress(12000, tiers).next, null);
  assert.equal(tierCashback("Gold", { ...tiers, enabled: false }), 0);
});
test("tier limits are checked, and settings saved before tiers existed still pass", () => {
  const { tiers, ...old } = defaults.loyalty;
  assert.ok(loyaltySettingsSchema.safeParse(defaults.loyalty).success);
  assert.ok(loyaltySettingsSchema.safeParse(old).success);
  assert.equal(loyaltySettingsSchema.safeParse({ ...old, tiers: { ...tiers, goldSpend: 3000 } }).success, false);
  assert.equal(loyaltySettingsSchema.safeParse({ ...old, tiers: { ...tiers, silverSpend: 0 } }).success, false);
});
