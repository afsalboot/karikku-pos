import test from "node:test";
import assert from "node:assert/strict";
import { catalogSnapshot, catalogPage } from "../src/lib/catalog-search.js";

test("POS local search retains every page, category, availability and configuration", () => {
  const products = Array.from({ length: 2000 }, (_, i) => ({
    mongoId: String(i),
    name: `Product ${String(i).padStart(4, "0")}`,
    categoryId: i % 2 ? "b" : "a",
    categoryName: i % 2 ? "Shakes" : "Juices",
    active: true,
    categoryActive: true,
    available: i !== 1000,
    special: i === 1999,
    variants: [{ _id: "v", price: 80 }],
    addons: [{ _id: "x", price: 5 }],
  }));
  const snapshot = catalogSnapshot(products, [
    { mongoId: "a", name: "Juices", active: true },
    { mongoId: "b", name: "Shakes", active: true },
  ]);
  const all = Array.from(
    { length: 50 },
    (_, i) => catalogPage(snapshot, { page: i + 1 }).items,
  ).flat();
  assert.equal(new Set(all.map((item) => item._id)).size, 2000);
  assert.equal(all[0]._id, "0");
  assert.equal(all.at(-1)._id, "1999");
  for (const i of [0, 1000, 1999]) {
    const result = catalogPage(snapshot, {
      query: `  pRoDuCt ${String(i).padStart(4, "0")}  `,
    });
    assert.equal(result.total, 1);
    assert.equal(result.items[0]._id, String(i));
    assert.deepEqual(result.items[0].variants, products[i].variants);
    assert.deepEqual(result.items[0].addons, products[i].addons);
  }
  assert.equal(catalogPage(snapshot, { query: "JuIcEs" }).total, 1000);
  assert.equal(
    catalogPage(snapshot, { category: "b", query: "Juices" }).total,
    0,
  );
  assert.equal(
    catalogPage(snapshot, { category: "special" }).items[0]._id,
    "1999",
  );
  assert.equal(
    catalogPage(snapshot, { query: "Product 1000" }).items[0].available,
    false,
  );
  assert.equal(
    catalogPage(
      catalogSnapshot(
        [
          { ...products[0], active: false },
          { ...products[1], categoryActive: false },
        ],
        [],
      ),
      {},
    ).total,
    0,
  );
});
