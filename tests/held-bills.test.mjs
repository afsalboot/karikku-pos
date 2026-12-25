import test from "node:test";
import assert from "node:assert/strict";
import { billSnapshot, readDraft, refreshItems, refreshMessage, saveDraft } from "../src/lib/held-bills.js";

const products = [
  { _id: "a", name: "Karikku", basePrice: 60, active: true, available: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [] },
  { _id: "b", name: "Mango shake", basePrice: 0, active: true, available: true, variantsEnabled: true, addonsEnabled: true, variants: [{ _id: "l", name: "Large", price: 120 }], addons: [{ _id: "n", name: "Nuts", price: 20 }] },
  { _id: "c", name: "Lime", basePrice: 30, active: true, available: false, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [] },
];
const line = (extra) => ({ key: "k", productId: "a", name: "Karikku", variantId: null, variantName: "", addonIds: [], addonNames: [], unitTotal: 60, quantity: 2, note: "", ...extra });

test("held lines come back unchanged when the menu has not changed", () => {
  const items = [line({ note: "No ice" }), line({ productId: "b", name: "Mango shake", variantId: "l", variantName: "Large", addonIds: ["n"], addonNames: ["Nuts"], unitTotal: 140 })];
  const result = refreshItems(items, products);
  assert.deepEqual(result, { items: items.map((item) => ({ ...item, comboNames: [] })), removed: [], repriced: false });
  assert.equal(refreshMessage(result), "");
});
test("held lines take today's price", () => {
  const { items, repriced } = refreshItems([line({ unitTotal: 50 })], products);
  assert.equal(items[0].unitTotal, 60);
  assert.equal(repriced, true);
});
test("lines that cannot be sold are left out and named", () => {
  const result = refreshItems([
    line(), line({ productId: "c", name: "Lime" }), line({ productId: "gone", name: "Old juice" }),
    line({ productId: "b", name: "Mango shake", variantId: "small" }), line({ productId: "b", name: "Mango shake", variantId: "l", addonIds: ["x"] }), line({ variantId: "l" }),
  ], products);
  assert.deepEqual(result.items.map((i) => i.productId), ["a"]);
  assert.deepEqual(result.removed, ["Lime", "Old juice", "Mango shake", "Karikku"]);
});
test("the draft keeps the request ID, drops loyalty, and is per person and day", () => {
  const store = new Map();
  globalThis.sessionStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const bill = billSnapshot({ items: [line()], discount: { type: "fixed", value: 5 }, customer: { name: "Anu", phone: "9", customerId: "x", loyalty: { walletBalance: 9 } }, requestId: "r1" });
  assert.deepEqual(bill.customer, { name: "Anu", phone: "9", customerId: "x" });
  saveDraft("u1", bill);
  assert.equal(readDraft("u1").requestId, "r1");
  assert.equal(readDraft("u2"), null);
  saveDraft("u1", { ...bill, savedAt: "2020-01-01T00:00:00Z" });
  assert.equal(readDraft("u1"), null);
  saveDraft("u1", { ...bill, items: [] });
  assert.equal(store.size, 0);
});
