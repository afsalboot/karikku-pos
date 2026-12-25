import test from "node:test";
import assert from "node:assert/strict";
import { priceMoment, pricedTime, runningHappyHours } from "../src/lib/happy-hour.js";
import { buildSaleItems, calculateTotals, productOffer, unitCost } from "../src/lib/calculations.js";
import { refundPayments, refundTotals } from "../src/lib/partial-refund.js";
import { balanceOf, dueGroup } from "../src/lib/advance-orders.js";
import { encode, orderLines, rasterBytes, receiptLines, testLines, ticketLines, wrap } from "../src/lib/escpos.js";
import { happyHourSettingsSchema, orderTypeSettingsSchema } from "../src/lib/settings-validation.js";

const rule = (changes) => ({ name: "Evening", days: [5], from: "16:00", to: "18:00", type: "percentage", value: 10, categories: [], ...changes });
const at = (time) => new Date(`${time}:00+05:30`); // 2026-12-25 is a Friday
const running = (changes, time) => runningHappyHours({ enabled: true, rules: [rule(changes)] }, at(time)).length;

test("happy hour runs on its days, from its start until just before its end", () => {
  assert.equal(running({}, "2026-12-25T15:59"), 0);
  assert.equal(running({}, "2026-12-25T16:00"), 1);
  assert.equal(running({}, "2026-12-25T17:59"), 1);
  assert.equal(running({}, "2026-12-25T18:00"), 0);
  assert.equal(running({}, "2026-12-26T17:00"), 0);
  assert.equal(runningHappyHours({ enabled: false, rules: [rule()] }, at("2026-12-25T17:00")).length, 0);
});
test("a happy hour past midnight belongs to the day it began", () => {
  const night = { from: "22:00", to: "01:00" };
  assert.equal(running(night, "2026-12-25T23:30"), 1);
  assert.equal(running(night, "2026-12-26T00:59"), 1);
  assert.equal(running(night, "2026-12-26T01:00"), 0);
  assert.equal(running(night, "2026-12-25T00:30"), 0, "Thursday night was not chosen");
  assert.equal(running({ ...night, days: [7] }, "2026-12-28T00:30"), 1, "Sunday into Monday");
});
test("the price shown is honoured for a while, not for ever", () => {
  const now = Date.parse("2026-12-25T12:00:00Z"), minutes = (n) => new Date(now + n * 60000).toISOString();
  assert.equal(pricedTime(minutes(-20), now).toISOString(), minutes(-20));
  assert.equal(pricedTime(minutes(-31), now).getTime(), now);
  assert.equal(pricedTime(minutes(60), now).getTime(), now);
  assert.equal(pricedTime(undefined, now).getTime(), now);
});

const plain = (extra) => ({ _id: "a", name: "Karikku", categoryId: "c1", basePrice: 80, costPrice: 30, active: true, available: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [], ...extra });
const mango = plain({ _id: "b", name: "Mango", costPrice: undefined, variantsEnabled: true, variants: [{ _id: "l", name: "Large", price: 100, cost: 40 }] });
const combo = plain({ _id: "x", name: "Family", basePrice: 220, costPrice: undefined, combo: [{ productId: "a", variantId: null, quantity: 2 }, { productId: "b", variantId: "l", quantity: 1 }] });
const menu = [plain(), mango, combo], categories = [{ _id: "c1", name: "Juice", active: true }];
const row = (productId, quantity = 1) => ({ productId, variantId: null, addonIds: [], quantity, note: "" });

test("the bigger of the product's discount and happy hour is given, never both", () => {
  const happy = [rule({ value: 25 })];
  assert.equal(productOffer(plain({ discount: { type: "fixed", value: 10 } }), 8000, "2026-12-25", happy).cents, 2000);
  assert.equal(productOffer(plain({ discount: { type: "fixed", value: 30 } }), 8000, "2026-12-25", happy).cents, 3000);
  assert.equal(productOffer(plain(), 8000, "2026-12-25", [rule({ categories: ["c2"] })]), null);
  assert.equal(productOffer(combo, 22000, "2026-12-25", happy), null, "Combos keep their price");
  const { happy: now, today } = priceMoment({ enabled: true, rules: [rule()] }, at("2026-12-25T17:00"));
  const [item] = buildSaleItems([row("a", 2)], menu, categories, today, now);
  assert.deepEqual([item.unitPrice, item.listPrice, item.lineTotal, item.productDiscount.name], [72, 80, 144, "Evening"]);
});
test("a combo lists what is inside, costs its parts and needs all of them", () => {
  const [item] = buildSaleItems([row("x", 2)], menu, categories);
  assert.deepEqual(item.combo, [{ name: "Karikku", quantity: 2 }, { name: "Mango", variant: "Large", quantity: 1 }]);
  assert.equal(item.lineTotal, 440);
  assert.equal(unitCost(combo, null, [], menu), 100);
  assert.throws(() => buildSaleItems([row("x")], [plain({ available: false }), mango, combo], categories), /Karikku in Family is not available/);
});

const settings = { gstEnabled: true, taxRate: 5 };
function bill(discount = { type: "percentage", value: 10 }) {
  const items = buildSaleItems([row("a", 3), { ...row("b"), variantId: "l" }], menu, categories);
  const totals = calculateTotals(items, discount, settings);
  return { items, ...totals, payments: [{ method: "Cash", amount: 100 }, { method: "UPI", amount: Math.round((totals.total - 100) * 100) / 100 }], paymentMethod: "Split" };
}
test("returned items take their share of the discount and GST with them", () => {
  const sale = bill(), result = refundTotals(sale, [{ line: 0, quantity: 1 }]);
  assert.deepEqual(result.bill.tax.amount + result.bill.total, calculateTotals(result.bill.items, { type: "percentage", value: 10 }, settings).tax.amount + calculateTotals(result.bill.items, { type: "percentage", value: 10 }, settings).total);
  assert.equal(result.amount, 75.6);
  assert.equal(Math.round((result.amount + result.bill.total) * 100), Math.round(sale.total * 100));
  assert.throws(() => refundTotals(sale, [{ line: 0, quantity: 4 }]));
  assert.throws(() => refundTotals(sale, [{ line: 0, quantity: 1 }, { line: 0, quantity: 1 }]));
  assert.throws(() => refundTotals(sale, [{ line: 0, quantity: 3 }, { line: 1, quantity: 1 }]), /whole bill/);
});
test("refund after refund never gives back more than was paid", () => {
  let sale = bill({ type: "fixed", value: 33.33 });
  const paid = sale.total;
  let back = 0;
  for (let i = 0; i < 3; i++) {
    const { amount, bill: rest } = refundTotals(sale, [{ line: 0, quantity: 1 }]);
    const money = refundPayments(sale, amount, "Cash");
    assert.equal(Math.round(money.back.reduce((sum, r) => sum + r.amount, 0) * 100), Math.round(amount * 100));
    sale = { ...sale, ...rest, payments: money.payments, paymentMethod: money.paymentMethod };
    assert.equal(Math.round(sale.payments.reduce((sum, r) => sum + r.amount, 0) * 100), Math.round(sale.total * 100));
    back += amount;
  }
  assert.equal(Math.round((back + sale.total) * 100), Math.round(paid * 100));
});
test("a split bill gives back by the chosen way first", () => {
  const money = refundPayments(bill(), 150, "Cash");
  assert.deepEqual(money.back, [{ method: "Cash", amount: 100 }, { method: "UPI", amount: 50 }]);
  assert.equal(money.paymentMethod, "UPI");
});
test("advance orders are grouped by when they are wanted", () => {
  const now = at("2026-12-25T20:00");
  const group = (time) => dueGroup({ dueAt: at(time).toISOString() }, now);
  assert.deepEqual(["2026-12-25T19:59", "2026-12-25T23:30", "2026-12-26T00:15", "2026-12-28T10:00"].map(group), ["Late", "Today", "Tomorrow", "2026-12-28"]);
  assert.equal(balanceOf({ total: 100.1, payments: [{ amount: 50.05 }] }), 50.05);
});
test("order types and happy hours are checked before saving", () => {
  assert.equal(orderTypeSettingsSchema.safeParse({ enabled: true, types: ["Counter", " counter"] }).success, false);
  assert.equal(orderTypeSettingsSchema.safeParse({ enabled: true, types: [] }).success, false);
  assert.equal(happyHourSettingsSchema.safeParse({ enabled: true, rules: [rule({ to: "16:00" })] }).success, false);
  assert.equal(happyHourSettingsSchema.safeParse({ enabled: true, rules: [rule({ value: 101 })] }).success, false);
  assert.equal(happyHourSettingsSchema.safeParse({ enabled: true, rules: [rule()] }).success, true);
});

const text = (bytes) => String.fromCharCode(...bytes);
// The printed rows, without the printer commands.
const rows = (bytes) => text(bytes).replace(/\x1b[@]|\x1c\.|\x1b[aEd][\s\S]|\x1d![\s\S]|\x1dV[\s\S]{2}/g, "").split("\n");
test("Bluetooth receipts fit both paper widths and print rupees in plain letters", () => {
  const sale = { ...bill(), invoiceNumber: "KRK-1", status: "COMPLETED", createdAt: at("2026-12-25T17:00").toISOString(), orderType: "Takeaway", cashier: { name: "Anu" }, business: {}, customer: null };
  for (const [size, width] of [["58mm", 32], ["80mm", 48]]) {
    const bytes = encode(receiptLines(sale), { size }), printed = rows(bytes);
    assert.ok(printed.every((line) => line.length <= width), `${size}: ${printed.find((line) => line.length > width)}`);
    assert.match(text(bytes), /Takeaway/);
    assert.match(text(bytes), /TOTAL +Rs\.321\.30/);
    assert.ok([...bytes].every((b) => b < 256));
  }
  assert.match(text(encode(ticketLines(sale), {})), /3 x Karikku/);
  const order = { ...sale, orderNumber: 7, dueAt: sale.createdAt, customer: { name: "Fathima", phone: "9876543210" }, payments: [{ amount: 100 }] };
  assert.match(text(encode(orderLines(order), {})), /Left to pay +Rs\.221\.30/);
  assert.ok(encode(testLines("58mm"), { size: "58mm" }).length > 40);
});
test("other letters are drawn, long words are cut", () => {
  const drawn = [];
  encode([{ text: "കരിക്ക്", right: "Rs.80.00" }], { draw: (line) => { drawn.push(line.text); return { width: 8, height: 1, black: () => true }; } });
  assert.equal(drawn.length, 1);
  assert.deepEqual(wrap("aaaaaaa bb", 4), ["aaaa", "aaa", "bb"]);
  const bytes = rasterBytes({ width: 8, height: 1, black: () => true }, 384);
  assert.deepEqual(bytes.slice(0, 8), [0x1d, 0x76, 0x30, 0, 48, 0, 1, 0]);
  assert.equal(bytes.length, 56);
  assert.equal(bytes.slice(8).reduce((sum, b) => sum + b.toString(2).replace(/0/g, "").length, 0), 8);
});
