import test from "node:test";
import assert from "node:assert/strict";
import { undoLoyalty, undoneMessage } from "../src/lib/loyalty-reversal.js";

const base = { walletUsed: 0, walletEarned: 0, stampEarned: false, stampRewardUsed: false, stampRequired: 5, stampSpent: false, birthdayYear: null, visit: null };
const undo = (loyalty, bill) => undoLoyalty(loyalty, { ...base, ...bill });

test("wallet money used comes back and money earned is taken back", () => {
  const { loyalty, undone } = undo({ walletBalance: 12.5, lifetimeEarned: 100, lifetimeRedeemed: 60 }, { walletUsed: 50, walletEarned: 12.5 });
  assert.equal(loyalty.walletBalance, 50);
  assert.equal(loyalty.lifetimeEarned, 87.5);
  assert.equal(loyalty.lifetimeRedeemed, 10);
  assert.equal(undone.walletShort, 0);
});
test("cashback already spent never makes the wallet negative", () => {
  const { loyalty, undone } = undo({ walletBalance: 4 }, { walletEarned: 10 });
  assert.equal(loyalty.walletBalance, 0);
  assert.equal(undone.walletTaken, 4);
  assert.equal(undone.walletShort, 6);
});
test("a stamp comes off, including one that completed the card", () => {
  assert.equal(undo({ stampCount: 3 }, { stampEarned: true }).loyalty.stampCount, 2);
  const { loyalty } = undo({ stampCount: 5, availableStampRewards: 1 }, { stampEarned: true });
  assert.deepEqual([loyalty.stampCount, loyalty.availableStampRewards], [4, 0]);
  assert.equal(undo({ stampCount: 2 }, { stampEarned: true, stampSpent: true }).loyalty.stampCount, 2);
});
test("a used free drink comes back and later stamps are kept", () => {
  const first = undo({ stampCount: 1, availableStampRewards: 0 }, { stampEarned: true, stampRewardUsed: true }).loyalty;
  assert.deepEqual([first.stampCount, first.availableStampRewards, first.stampCarry], [5, 1, 0]);
  const later = undo({ stampCount: 3, availableStampRewards: 0 }, { stampEarned: true, stampRewardUsed: true }).loyalty;
  assert.deepEqual([later.stampCount, later.availableStampRewards, later.stampCarry], [5, 1, 2]);
});
test("birthday reward can be used again only for the year of that bill", () => {
  assert.equal(undo({ birthdayRewardUsedYear: 2026 }, { birthdayYear: 2026 }).loyalty.birthdayRewardUsedYear, undefined);
  assert.equal(undo({ birthdayRewardUsedYear: 2027 }, { birthdayYear: 2026 }).loyalty.birthdayRewardUsedYear, 2027);
});
test("visits step back, with the streak reward when this bill earned it", () => {
  const start = "2026-12-01T05:00:00.000Z", now = "2026-12-05T05:00:00.000Z", before = { lastVisitDate: "2026-12-03T05:00:00.000Z", lastVisitRewardAt: null };
  const visit = { at: now, periodStart: start, required: 3, reward: 0, before };
  const plain = undo({ visitCount: 2, visitPeriodStart: start, lastVisitDate: now }, { visit }).loyalty;
  assert.deepEqual([plain.visitCount, plain.lastVisitDate], [1, before.lastVisitDate]);
  const rewarded = undo({ walletBalance: 30, visitCount: 0, visitPeriodStart: start, lastVisitDate: now, lastVisitRewardAt: now }, { visit: { ...visit, reward: 30 } }).loyalty;
  assert.deepEqual([rewarded.visitCount, rewarded.walletBalance, rewarded.lastVisitRewardAt], [2, 0, null]);
  const only = undo({ visitCount: 1, visitPeriodStart: now, lastVisitDate: now }, { visit: { ...visit, periodStart: now } }).loyalty;
  assert.deepEqual([only.visitCount, only.visitPeriodStart], [0, null]);
  const newer = undo({ visitCount: 1, visitPeriodStart: "2026-12-20T05:00:00.000Z" }, { visit }).loyalty;
  assert.equal(newer.visitCount, 1);
});
test("the message says what changed and stays empty otherwise", () => {
  const { undone } = undo({ walletBalance: 0 }, { walletUsed: 20, stampRewardUsed: true });
  assert.equal(undoneMessage(undone, (n) => `₹${n}`), "₹20 returned to their wallet, free drink reward returned.");
  assert.equal(undoneMessage(undo({}, {}).undone, String), "");
  assert.equal(undoneMessage(undefined, String), "");
});
