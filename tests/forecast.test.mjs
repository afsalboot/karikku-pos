import test from "node:test";
import assert from "node:assert/strict";
import { expectedFor, salesForecast } from "../src/lib/forecast.js";
import { quickAmounts } from "../src/lib/payments.js";
import { screensOn } from "../src/lib/settings-config.js";
import { counterState } from "../src/lib/customer-display.js";

const day = (n) => new Date(Date.UTC(2026, 10, 30) - n * 86400000).toISOString().slice(0, 10);
const today = day(0); // a Monday
const history = (n, value) => Array.from({ length: n }, (_, i) => ({ date: day(i + 1), sales: value(day(i + 1)) })).filter((d) => d.sales);
const weekday = (date) => new Date(date).getUTCDay();

test("a steady shop is forecast at its usual sales", () => {
  const result = salesForecast({ daily: history(30, () => 1000), today });
  assert.deepEqual(result.days.map((d) => d.expected), Array(7).fill(1000));
  assert.equal(result.accuracy, 100);
  assert.deepEqual([result.days[0].date, result.days[0].low, result.days[0].high], ["2026-12-01", 900, 1100]);
});
test("busy weekdays are forecast higher and closed weekdays are left out", () => {
  const { days } = salesForecast({ daily: history(56, (d) => (weekday(d) === 0 ? 3000 : weekday(d) === 2 ? 0 : 1000)), today });
  const sunday = days.find((d) => weekday(d.date) === 0), tuesday = days.find((d) => weekday(d.date) === 2), friday = days.find((d) => weekday(d.date) === 5);
  assert.ok(sunday.expected > 2400 && friday.expected < 1200, JSON.stringify([sunday, friday]));
  assert.deepEqual([tuesday.closed, tuesday.expected], [true, 0]);
});
test("too few days gives no forecast, and today is never counted", () => {
  const few = salesForecast({ daily: [...history(2, () => 500), { date: today, sales: 9999 }], today });
  assert.deepEqual([few.ready, few.tradingDays], [false, 2]);
  const three = salesForecast({ daily: [...history(3, () => 500), { date: today, sales: 9999 }], today });
  assert.deepEqual([three.ready, three.accuracy, three.days[0].expected], [true, null, 500]);
});
test("a new product is not dragged down by days before it was sold", () => {
  const { days } = salesForecast({
    daily: history(20, () => 1000), today,
    products: [{ _id: "a", name: "New", days: { [day(1)]: 10, [day(2)]: 10, [day(3)]: 10 } }, { _id: "b", name: "Rare", days: { [day(18)]: 1 } }],
  });
  assert.deepEqual(days[0].products.map((p) => [p.name, p.quantity]), [["New", 10]]);
});
test("recent weeks count more", () => {
  const traded = [day(28), day(7)];
  assert.ok(expectedFor(today, traded, { [day(28)]: 100, [day(7)]: 200 }) > 150);
});
test("quick cash offers notes a customer would hand over", () => {
  assert.deepEqual(quickAmounts(80), [100, 200, 500]);
  assert.deepEqual(quickAmounts(130), [150, 200, 500]);
  assert.deepEqual(quickAmounts(500), [550, 600, 1000]);
  assert.deepEqual(quickAmounts(20), [50, 100, 200, 500]);
});
test("the order screen needs tokens and the kitchen screen", () => {
  assert.deepEqual(screensOn(undefined), { kitchen: false, orders: false, customer: false, menu: false });
  assert.equal(screensOn({ orderScreen: true, screen: true }).orders, false);
  assert.equal(screensOn({ orderScreen: true, screen: true, tokens: true }).orders, true);
});
test("the customer's screen follows cart, payment and thank-you", () => {
  const items = [{ name: "Mango", variantName: "Large", addonNames: ["Nuts"], quantity: 3, unitTotal: 33.35, note: "private" }];
  const totals = { total: 90, discount: { amount: 10.05 }, tax: { enabled: false } };
  assert.deepEqual(counterState({ items, totals }), { phase: "cart", items: [{ name: "Mango", detail: "Large · + Nuts", quantity: 3, total: 100.05 }], lines: [{ label: "Discount", amount: -10.05 }], total: 90 });
  assert.equal(counterState({ items, totals, paying: { total: 70, method: "UPI", lines: [] } }).total, 70);
  assert.deepEqual(counterState({ items: [], paid: { phase: "paid", total: 5 } }), { phase: "paid", total: 5 });
  assert.deepEqual(counterState({ items: [] }), { phase: "idle" });
});
