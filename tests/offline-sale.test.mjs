import test from "node:test";
import assert from "node:assert/strict";
import { buildOfflineSale, offlineTotals, offlineWarnings, tokenOf } from "../src/lib/offline-sale.js";
import { checkoutSchema } from "../src/lib/validation.js";
import { settingsWithDefaults } from "../src/lib/settings-config.js";
import { defaults } from "../src/lib/settings-defaults.js";
import { buildSaleItems, unitCost } from "../src/lib/calculations.js";
import { assetsIn } from "../src/lib/offline/page-cache.js";

const hex = (n) => String(n).padStart(24, "0");
const product = {
  _id: hex(1), name: "Mango", categoryId: hex(9), active: true, available: true, basePrice: 80, costPrice: 30,
  variantsEnabled: true, variants: [{ _id: hex(2), name: "Large", price: 100, cost: 42.5 }, { _id: hex(3), name: "Small", price: 60 }],
  addonsEnabled: true, addons: [{ _id: hex(4), name: "Nuts", price: 15, cost: 6.1 }, { _id: hex(5), name: "Honey", price: 10 }],
  discount: { type: "percentage", value: 10 },
};
const categories = [{ _id: hex(9), name: "Juice", active: true }];
const settings = settingsWithDefaults({ ...defaults, gstEnabled: true, taxRate: 5 });
const user = { _id: hex(7), name: "Anu" };
const input = {
  requestId: "3f0c8f1e-5b1c-4c39-9d5e-0a3b4c5d6e7f",
  items: [{ productId: hex(1), variantId: hex(2), addonIds: [hex(4)], quantity: 2, note: "Less ice" }],
  discount: { type: "fixed", value: 10 },
  paymentMethod: "Cash", cashReceived: 500,
};
const build = (changes = {}) => buildOfflineSale({ input, products: [product], categories, settings, user, number: "OFF-KM-0001", token: "KM1", ...changes });

test("an offline bill passes the server's checks with the same money", () => {
  const { payload, sale } = build();
  // (100 - 10% + 15) x 2 = 210, less 10, plus 5% GST
  assert.equal(sale.total, 210);
  assert.equal(sale.changeGiven, 290);
  assert.equal(tokenOf(sale), "KM1");
  const parsed = checkoutSchema.parse(JSON.parse(JSON.stringify(payload)));
  const server = offlineTotals(parsed);
  assert.equal(server.totals.total, 210);
  assert.deepEqual(JSON.parse(JSON.stringify(server.items)), JSON.parse(JSON.stringify(buildSaleItems(parsed.items, [product], categories))));
  assert.deepEqual(offlineWarnings({ input: parsed, sale: server, products: [product], categories, settings }), []);
});

test("a changed amount, item or reward on an offline bill is refused", () => {
  const { payload } = build();
  const change = (fn) => { const copy = structuredClone(payload); fn(copy); return copy; };
  assert.throws(() => offlineTotals(change((p) => { p.offline.total = 100; })), /does not add up/);
  assert.throws(() => offlineTotals(change((p) => { p.offline.items[0].unitPrice = 1; })), /does not add up/);
  assert.throws(() => offlineTotals(change((p) => { p.items[0].productId = hex(8); })), /does not match/);
  assert.equal(checkoutSchema.safeParse(change((p) => { p.loyalty = { walletAmount: 10 }; })).success, false);
});

test("differences from today's menu and settings are listed, not refused", () => {
  const { payload } = build();
  const parsed = checkoutSchema.parse(payload), sale = offlineTotals(parsed);
  const check = (changes) => offlineWarnings({ input: parsed, sale, products: [product], categories, settings, ...changes }).join(" ");
  assert.match(check({ products: [{ ...product, discount: null }] }), /charged at ₹105\.00; the menu price was ₹115\.00/);
  assert.match(check({ products: [{ ...product, available: false }] }), /sold out, changed or removed/);
  assert.match(check({ products: [] }), /removed/);
  assert.match(check({ settings: { ...settings, gstEnabled: false } }), /GST/);
  assert.match(check({ settings: { ...settings, discountEnabled: false } }), /Discounts are disabled/);
  assert.match(check({ settings: { ...settings, paymentMethods: ["UPI"] } }), /payment method is disabled/);
});

test("the usual checkout rules still apply on the device", () => {
  assert.throws(() => build({ input: { ...input, cashReceived: 5 } }), /Cash received/);
  assert.throws(() => build({ products: [{ ...product, available: false }] }), /no longer available/);
  assert.throws(() => build({ settings: { ...settings, checkout: { ...settings.checkout, customerPrompt: "REQUIRED" } } }), /Customer details are required/);
});

test("a cost is known only when the size and every add-on have one", () => {
  assert.equal(unitCost(product, hex(2), [hex(4)]), 48.6);
  assert.equal(unitCost(product, hex(3), []), undefined);
  assert.equal(unitCost(product, hex(2), [hex(5)]), undefined);
  assert.equal(unitCost({ ...product, variantsEnabled: false }, null, []), 30);
  assert.equal(unitCost({ ...product, variantsEnabled: false, costPrice: 0 }, null, []), 0);
});

test("the saved page includes lazy scripts and fonts", () => {
  assert.deepEqual(assetsIn('<script src="/_next/static/chunks/a-1.js"></script>["static/chunks/b~2.js"]', "/pos"), ["/_next/static/chunks/a-1.js", "/_next/static/chunks/b~2.js"]);
  assert.deepEqual(assetsIn("@font-face{src:url(../media/x.p.woff2)}a{b:url(data:abc)}", "/_next/static/chunks/c.css"), ["/_next/static/media/x.p.woff2"]);
});
