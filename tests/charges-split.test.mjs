import test from "node:test";
import assert from "node:assert/strict";
import { calculateTotals } from "../src/lib/calculations.js";
import { chargeFor, chargeOn } from "../src/lib/charges.js";
import { refundTotals } from "../src/lib/partial-refund.js";
import { applyLoyaltyPreview } from "../src/lib/loyalty-checkout.js";
import { joinBills, splitBill } from "../src/lib/held-bills.js";
import { catalogSnapshot } from "../src/lib/catalog-search.js";
import { orderStage, unpaid } from "../src/lib/table-orders.js";
import { orderTypeSettingsSchema } from "../src/lib/settings-validation.js";
import { buildOfflineSale, offlineTotals, offlineWarnings } from "../src/lib/offline-sale.js";

const orderTypes = { enabled: true, types: ["Counter", "Takeaway", "Delivery"], charges: [{ type: "Takeaway", label: "Packing", amount: 5, per: "ITEM" }, { type: "Delivery", label: "Delivery", amount: 40, per: "BILL" }] };
const settings = { gstEnabled: true, taxRate: 5, orderTypes, paymentMethods: ["Cash"] };
const items = [{ quantity: 2, unitPrice: 100, addonTotal: 0, lineTotal: 200 }, { quantity: 1, unitPrice: 50, addonTotal: 0, lineTotal: 50 }];

test("a charge follows the order type", () => {
  assert.equal(chargeFor(settings, "Counter", items), null);
  assert.equal(chargeFor(settings, "", items), null);
  assert.deepEqual(chargeFor(settings, "Takeaway", items), { label: "Packing", per: "ITEM", each: 5, amount: 15 });
  assert.equal(chargeFor(settings, "Delivery", items).amount, 40);
  assert.equal(chargeFor(settings, "Delivery", items, true), null, "Taken off by the cashier");
  assert.equal(chargeFor(settings, "Delivery", []), null);
  assert.equal(chargeFor({ orderTypes: { ...orderTypes, enabled: false } }, "Delivery", items), null);
  assert.equal(chargeFor({ orderTypes: { ...orderTypes, types: ["Counter"] } }, "Delivery", items), null, "The type was removed");
  assert.equal(chargeOn(undefined, items), null);
});
test("a charge comes after discounts and rewards, with GST", () => {
  const charge = chargeFor(settings, "Delivery", items), discount = { type: "percentage", value: 10 };
  const totals = calculateTotals(items, discount, settings, null, 0, charge);
  // (250 - 25 + 40) + 5%
  assert.deepEqual([totals.subtotal, totals.discount.amount, totals.charge.amount, totals.tax.amount, totals.total], [250, 25, 40, 13.25, 278.25]);
  assert.deepEqual(applyLoyaltyPreview(totals, { wallet: 20, promotional: 5 }), calculateTotals(items, discount, settings, null, 25, charge));
  assert.equal("charge" in calculateTotals(items, discount, settings), false);
});
test("returning an item gives back its packing, not the delivery", () => {
  const sale = (type) => ({ items, ...calculateTotals(items, { type: "fixed", value: 0 }, settings, null, 0, chargeFor(settings, type, items)) });
  const packed = refundTotals(sale("Takeaway"), [{ line: 0, quantity: 1 }]);
  assert.deepEqual([packed.bill.charge.amount, packed.amount], [10, 110.25]);
  const delivered = refundTotals(sale("Delivery"), [{ line: 0, quantity: 1 }]);
  assert.deepEqual([delivered.bill.charge.amount, delivered.amount], [40, 105]);
});
test("each order type has one charge", () => {
  const ok = (charges) => orderTypeSettingsSchema.safeParse({ enabled: true, types: ["Takeaway"], charges }).success;
  const charge = { type: "Takeaway", label: "Packing", amount: 5, per: "ITEM" };
  assert.ok(ok([charge]) && ok([]) && ok(undefined));
  assert.ok(!ok([charge, charge]) && !ok([{ ...charge, amount: 0 }]) && !ok([{ ...charge, amount: "" }]) && !ok([{ ...charge, label: " " }]));
});
test("an offline bill keeps its charge", () => {
  const id = (n) => String(n).padStart(24, "0"), category = { _id: id(1), name: "Juice", active: true };
  const product = { _id: id(2), name: "Lime", categoryId: id(1), basePrice: 40, active: true, available: true, variants: [], addons: [] };
  const input = { requestId: "x", orderType: "Takeaway", items: [{ productId: id(2), addonIds: [], quantity: 2, note: "" }], discount: { type: "fixed", value: 0 }, paymentMethod: "Cash" };
  const { payload, sale } = buildOfflineSale({ input, products: [product], categories: [category], settings, user: { _id: id(3), name: "Anu" }, number: "OFF-AB-0001" });
  assert.deepEqual([sale.charge.amount, sale.total], [10, 94.5]);
  const made = offlineTotals(payload), day = "2026-12-25";
  assert.deepEqual(offlineWarnings({ input: payload, sale: made, products: [product], categories: [category], settings, day }), []);
  assert.match(offlineWarnings({ input: payload, sale: made, products: [product], categories: [category], settings: { ...settings, orderTypes: { ...orderTypes, charges: [] } }, day }).join(), /packing or delivery charge was different/);
  assert.throws(() => offlineTotals({ ...payload, offline: { ...payload.offline, charge: { ...payload.offline.charge, amount: 1 } } }), /does not add up/);
});
test("friends paying apart pay the whole bill between them", () => {
  const cart = [{ key: "a", unitTotal: 100, quantity: 2 }, { key: "b", unitTotal: 33.33, quantity: 1 }];
  const { mine, rest } = splitBill({ items: cart, discount: { type: "fixed", value: 10 } }, [1, 0]);
  assert.deepEqual([mine.items, rest.items.map((item) => item.quantity)], [[{ ...cart[0], quantity: 1 }], [1, 1]]);
  assert.equal(Math.round((mine.discount.value + rest.discount.value) * 100), 1000);
  const percent = splitBill({ items: cart, discount: { type: "percentage", value: 10 } }, [1, 0]);
  assert.deepEqual([percent.mine.discount.value, percent.rest.discount.value], [10, 10]);
  const back = joinBills(mine, rest);
  assert.deepEqual([back.items, back.discount.value], [cart, 10]);
});
test("what is left of a part-paid table order", () => {
  const order = { items, total: 250, status: "ACCEPTED" };
  assert.equal(unpaid(order), order);
  const left = unpaid({ ...order, paid: [1, 1] });
  assert.deepEqual([left.items.map((item) => [item.quantity, item.lineTotal]), left.total], [[[1, 100]], 100]);
  assert.equal(orderStage({ status: "CANCELLED" }), "cancelled");
});
test("the menu follows the shop's order, new things last", () => {
  const product = (name, sortOrder) => ({ mongoId: name, name, sortOrder, active: true, categoryActive: true, categoryId: "z", categoryName: "Z" });
  const menu = catalogSnapshot([product("Apple"), product("Banana", 2), product("Cherry", 1), product("Avocado")], [{ mongoId: "a", name: "A" }, { mongoId: "z", name: "Z", sortOrder: 1 }]);
  assert.deepEqual(menu.products.map((one) => one.name), ["Cherry", "Banana", "Apple", "Avocado"]);
  assert.deepEqual(menu.categories.map((one) => one.name), ["Z", "A"]);
});
