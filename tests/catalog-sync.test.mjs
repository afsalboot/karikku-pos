import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function fixture(api) {
  let version = 0;
  const store = new Map([
    ["old", { mongoId: "old", active: true, available: true }],
  ]);
  const categories = new Map();
  const commits = [];
  let metadata;
  const table = (map) => ({
    bulkPut: async (items) =>
      items.forEach((item) => map.set(item.mongoId, item)),
    toArray: async () => [...map.values()],
    update: async (id, values) => map.set(id, { ...map.get(id), ...values }),
  });
  const db = {
    products: table(store),
    categories: table(categories),
    syncMetadata: {
      get: async () => metadata,
      put: async (value) => {
        metadata = value;
      },
    },
    transaction: async (...args) => {
      const saved = [...store],
        savedCategories = [...categories],
        previous = metadata;
      try {
        await args.at(-1)();
        commits.push([...store.values()].map((item) => item.basePrice));
      } catch (error) {
        store.clear();
        saved.forEach(([id, item]) => store.set(id, item));
        categories.clear();
        savedCategories.forEach(([id, item]) => categories.set(id, item));
        metadata = previous;
        throw error;
      }
    },
  };
  const slot = `__catalog_test_${Math.random().toString(36).slice(2)}`;
  globalThis[slot] = { api, mutationVersion: () => version, db };
  const source = (
    await readFile(
      new URL("../src/lib/offline/cache-manager.js", import.meta.url),
      "utf8",
    )
  )
    .replace(
      'import { api, mutationVersion } from "@/lib/client";',
      `const {api,mutationVersion} = globalThis.${slot};`,
    )
    .replace(
      'import { offlineDb } from "./db";',
      `const offlineDb = globalThis.${slot}.db;`,
    );
  const catalogModule = await import(
    `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
  );
  return {
    ...catalogModule,
    store,
    commits,
    change: () => version++,
    close: () => {
      delete globalThis[slot];
    },
  };
}
const category = { _id: "c", name: "Juices", active: true };
const product = (id, price = 80) => ({
  _id: id,
  name: id,
  basePrice: price,
  active: true,
  available: true,
  categoryId: category,
  variants: [],
  addons: [],
});

test("forced catalog readers share work, preserve all pages, and bound product concurrency", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: true },
  });
  let pending = 0,
    peak = 0,
    calls = 0;
  const f = await fixture(async (path) => {
    if (path === "/categories") return [category];
    calls++;
    pending++;
    peak = Math.max(peak, pending);
    await new Promise((resolve) => setTimeout(resolve, 2));
    pending--;
    const page = new URL(path, "http://test").searchParams.get("page");
    return { pages: 9, items: [product(`p${page}`)] };
  });
  try {
    const a = f.syncCatalog({ force: true }),
      b = f.syncCatalog({ force: true });
    assert.equal(a, b);
    await Promise.all([a, b]);
    assert.equal(calls, 9);
    assert.ok(peak <= 4);
    assert.equal(peak, 4);
    assert.equal([...f.store.values()].filter((item) => item.active).length, 9);
    assert.equal(f.store.get("old").available, false);
    await f.syncCatalog();
    assert.equal(calls, 9, "Fresh background sync observes its TTL");
  } finally {
    f.close();
    Object.defineProperty(globalThis, "navigator", original);
  }
});

test("a product edit invalidates an old snapshot, and page failures never publish partial catalogs", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: true },
  });
  let release, requested;
  const started = new Promise((resolve) => {
    requested = resolve;
  });
  let first = true,
    fail = false;
  const f = await fixture(async (path) => {
    if (path === "/categories") return [category];
    if (fail) throw new Error("Network failed");
    if (first) {
      first = false;
      requested();
      await new Promise((resolve) => {
        release = resolve;
      });
      return { pages: 1, items: [product("p", 80)] };
    }
    return { pages: 1, items: [product("p", 120)] };
  });
  try {
    const old = f.syncCatalog({ force: true });
    await started;
    f.change();
    const fresh = f.syncCatalog({ force: true });
    assert.notEqual(old, fresh);
    await fresh;
    release();
    await old;
    assert.equal(f.store.get("p").basePrice, 120);
    assert.ok(
      f.commits.every((prices) => !prices.includes(80)),
      "Old result cannot overwrite the edited price",
    );
    const before = [...f.store.entries()];
    fail = true;
    await assert.rejects(f.syncCatalog({ force: true }), /Network failed/);
    assert.deepEqual([...f.store.entries()], before);
  } finally {
    f.close();
    Object.defineProperty(globalThis, "navigator", original);
  }
});

test("a forced refresh does not join a background sync that skips the download", async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true } });
  let price = 60;
  const f = await fixture(async (path) => path === "/categories" ? [category] : { items: [product("a", price)], pages: 1 });
  try {
    await f.syncCatalog({ force: true });
    price = 70;
    const background = f.syncCatalog(), forced = f.syncCatalog({ force: true });
    assert.equal(await background, false);
    assert.equal(await forced, true);
    assert.equal(f.store.get("a").basePrice, 70);
  } finally {
    f.close();
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else delete globalThis.navigator;
  }
});
