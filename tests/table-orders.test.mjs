import test from "node:test";
import assert from "node:assert/strict";
import { lineOf, mergeItems, newCode, nextTableName, orderStage } from "../src/lib/table-orders.js";
import { qrMenuSettingsSchema } from "../src/lib/settings-validation.js";
import { tableOrdersOn, settingsWithDefaults } from "../src/lib/settings-config.js";

const mango = { _id: "m", name: "Mango", basePrice: 0, variantsEnabled: true, addonsEnabled: true, variants: [{ _id: "l", price: 100 }], addons: [{ _id: "i", price: 20 }] };
test("a phone's cart line is priced from the menu, or refused", () => {
  const row = { productId: "m", variantId: "l", addonIds: ["i"], quantity: 2 };
  assert.deepEqual([lineOf(row, [mango]).unit, lineOf(row, [mango]).total], [120, 240]);
  assert.equal(lineOf({ ...row, variantId: undefined }, [mango]), null);
  assert.equal(lineOf({ ...row, addonIds: ["gone"] }, [mango]), null);
  assert.equal(lineOf(row, [{ ...mango, available: false }]), null);
  assert.equal(lineOf(row, []), null);
});
test("the same drink from two orders is one bill line", () => {
  const item = { productId: "k", unitPrice: 80, addons: [], quantity: 1, lineTotal: 80 };
  const orders = [{ items: [item] }, { items: [{ ...item, quantity: 2, lineTotal: 160 }, { ...item, note: "no ice" }, { ...item, unitPrice: 60, lineTotal: 60 }] }];
  assert.deepEqual(mergeItems(orders).map((line) => [line.quantity, line.lineTotal]), [[3, 240], [1, 80], [1, 60]]);
  assert.equal(item.quantity, 1);
});
test("table names count up and codes are long and different", () => {
  assert.equal(nextTableName([]), "Table 1");
  assert.equal(nextTableName([{ name: "Table 9" }, { name: "Garden" }, { name: "Table 2" }]), "Table 10");
  assert.match(newCode(), /^[a-z0-9]{12}$/);
  assert.equal(new Set(Array.from({ length: 500 }, () => newCode())).size, 500);
});
test("QR menu settings", () => {
  const table = { id: newCode(8), name: "Table 1", code: newCode() }, parse = (value) => qrMenuSettingsSchema.safeParse({ enabled: true, ordering: true, tables: [table], ...value }).success;
  assert.equal(parse({}), true);
  assert.equal(parse({ tables: [] }), false);
  assert.equal(parse({ enabled: false, tables: [] }), true);
  assert.equal(parse({ tables: [table, { ...table, id: newCode(8), code: newCode() }] }), false);
  assert.equal(parse({ tables: [table, { ...table, name: "Table 2" }] }), false);
  assert.equal(tableOrdersOn(settingsWithDefaults({})), false);
});
test("what the customer is told", () => {
  const at = "2026-12-25T10:00:00Z";
  assert.equal(orderStage({ status: "NEW" }), "waiting");
  assert.equal(orderStage({ status: "ACCEPTED" }), "making");
  assert.equal(orderStage({ status: "BILLED", readyAt: at }), "ready");
  assert.equal(orderStage({ status: "ACCEPTED", readyAt: at, collectedAt: at }), "served");
  assert.equal(orderStage({ status: "BILLED", collectedAt: at }), "paid");
  assert.equal(orderStage({ status: "DECLINED" }), "declined");
});
