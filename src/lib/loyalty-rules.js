// Reward expiry and member tiers. Dates are shop dates (YYYY-MM-DD).
import { businessDate } from "./dates.js";

const round = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const EXPIRY_WARNING_DAYS = 30;

export const addDays = (ymd, days) => new Date(Date.parse(`${ymd}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
// 31 August + 6 months is the last day of February, not a day in March.
export function addMonths(ymd, months) {
  const [y, m, d] = ymd.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
export const shopDay = (value) => businessDate(new Date(value));

// What is left in a wallet, by the last day it can be used. The oldest money is
// spent first, so the balance is made of the newest credits. Money with no
// credit in the history gets no date and never expires.
// `rows`: { saleId, at, amount, taken }; `taken` rows are earnings that a
// refund took back, and come off the credits of the same bill.
export function walletLots(balance, rows, months) {
  if (!months) return [];
  const taken = {};
  for (const row of rows) if (row.taken) taken[row.saleId] = round((taken[row.saleId] || 0) + Math.abs(row.amount));
  const credits = rows.filter((row) => !row.taken).sort((a, b) => new Date(b.at) - new Date(a.at));
  const lots = [];
  let left = round(balance);
  for (const row of credits) {
    if (left <= 0) break;
    let amount = round(row.amount);
    // Money handed back by a refund is not something that bill earned.
    if (row.saleId && !row.returned && taken[row.saleId]) {
      const off = Math.min(amount, taken[row.saleId]);
      amount = round(amount - off);
      taken[row.saleId] = round(taken[row.saleId] - off);
    }
    amount = Math.min(amount, left);
    if (amount <= 0) continue;
    lots.push({ amount, lastDay: addMonths(shopDay(row.at), months) });
    left = round(left - amount);
  }
  return lots;
}
export const expiredAmount = (lots, today) => round(lots.filter((lot) => lot.lastDay < today).reduce((sum, lot) => sum + lot.amount, 0));
// What the customer should be told about: { amount, by }, `by` being the first
// date something is lost.
export function expiringSoon(lots, today, days = EXPIRY_WARNING_DAYS) {
  const soon = lots.filter((lot) => lot.lastDay <= addDays(today, days));
  if (!soon.length) return null;
  return { amount: round(soon.reduce((sum, lot) => sum + lot.amount, 0)), by: soon.map((lot) => lot.lastDay).sort()[0] };
}

export const TIERS = ["Bronze", "Silver", "Gold"];
export const TIER_MONTHS = 12;
export const tierStart = (today = businessDate()) => new Date(`${addMonths(today, -TIER_MONTHS)}T00:00:00+05:30`);
export const tierFor = (spent, tiers) => (spent >= tiers.goldSpend ? "Gold" : spent >= tiers.silverSpend ? "Silver" : "Bronze");
// Extra cashback, in percentage points, on top of the normal rate.
export const tierCashback = (tier, tiers) =>
  !tiers.enabled ? 0 : tier === "Gold" ? tiers.goldExtraCashback : tier === "Silver" ? tiers.silverExtraCashback : 0;
export function tierProgress(spent, tiers) {
  const name = tierFor(spent, tiers), next = TIERS[TIERS.indexOf(name) + 1] || null;
  const target = next === "Gold" ? tiers.goldSpend : tiers.silverSpend;
  return { name, spent: round(spent), next, remaining: next ? round(target - spent) : 0, extraCashback: tierCashback(name, tiers) };
}
