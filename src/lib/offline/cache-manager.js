"use client";

import { api, mutationVersion } from "@/lib/client";
import { offlineDb } from "./db";

const CATALOG_REFRESH_MS = 60_000;
let activeCatalogSync = null;

const productRecord = (product) => ({
  ...product,
  mongoId: String(product._id),
  categoryId: String(product.categoryId?._id || product.categoryId || ""),
  categoryName: product.categoryId?.name || "",
  categoryActive: product.categoryId?.active !== false,
  syncedAt: new Date().toISOString(),
});

const categoryRecord = (category) => ({
  ...category,
  mongoId: String(category._id),
  syncedAt: new Date().toISOString(),
});

const catalogChanged = () => Object.assign(new Error("Catalog changed while refreshing. Try again."), { name: "CatalogChanged" });

async function syncCatalogInternal({ force = false, version } = {}) {
  if (typeof navigator === "undefined" || !navigator.onLine) return false;
  const metadata = await offlineDb.syncMetadata.get("catalog");
  if (!force && metadata?.lastSyncedAt && Date.now() - Date.parse(metadata.lastSyncedAt) < CATALOG_REFRESH_MS)
    return false;

  const [categories, first] = await Promise.all([
    api("/categories"),
    api("/products?view=pos&active=true&limit=500&page=1"),
  ]);
  const pages = [first];
  // Bounded four-request batches replace the measured serial page waterfall.
  for (let page = 2; page <= first.pages; page += 4) {
    const batch = Array.from({ length: Math.min(4, first.pages - page + 1) }, (_, i) =>
      api(`/products?view=pos&active=true&limit=500&page=${page + i}`));
    pages.push(...await Promise.all(batch));
  }
  if (version !== mutationVersion()) throw catalogChanged();

  const products = pages.flatMap((result) => result.items).map(productRecord);
  const productIds = new Set(products.map((product) => product.mongoId));
  const categoryIds = new Set(categories.map((category) => String(category._id)));
  await offlineDb.transaction("rw", offlineDb.products, offlineDb.categories, offlineDb.syncMetadata, async () => {
    await offlineDb.products.bulkPut(products);
    await offlineDb.categories.bulkPut(categories.map(categoryRecord));
    const [cachedProducts, cachedCategories] = await Promise.all([offlineDb.products.toArray(), offlineDb.categories.toArray()]);
    await Promise.all([
      ...cachedProducts.filter((product) => product.active && !productIds.has(product.mongoId)).map((product) => offlineDb.products.update(product.mongoId, { active: false, available: false })),
      ...cachedCategories.filter((category) => category.active && !categoryIds.has(category.mongoId)).map((category) => offlineDb.categories.update(category.mongoId, { active: false })),
    ]);
    await offlineDb.syncMetadata.put({ entityType: "catalog", lastSyncedAt: new Date().toISOString() });
    if (version !== mutationVersion()) throw catalogChanged();
  });
  return true;
}

export function syncCatalog(options = {}) {
  const version = mutationVersion();
  const force = Boolean(options.force);
  // Force bypasses the TTL, not an already-current network snapshot. It must
  // not join an unforced sync, which may skip the download altogether.
  if (activeCatalogSync?.version === version && (activeCatalogSync.force || !force)) return activeCatalogSync.promise;
  const sync = { version, force, promise: null };
  sync.promise = (async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await syncCatalogInternal({ ...options, force: options.force || attempt > 0, version: mutationVersion() });
      } catch (error) {
        if (error.name !== "CatalogChanged" || attempt === 2) throw error;
      }
    }
  })().finally(() => {
    if (activeCatalogSync === sync) activeCatalogSync = null;
  });
  activeCatalogSync = sync;
  return sync.promise;
}

export async function syncSettings() {
  if (typeof navigator === "undefined" || !navigator.onLine) return null;
  const settings = await api("/settings");
  await offlineDb.settings.put({ key: "shop", value: settings, updatedAt: new Date().toISOString() });
  return settings;
}

export async function syncEssentialOfflineData(options) {
  const [catalog, settings] = await Promise.allSettled([syncCatalog(options), syncSettings()]);
  return { catalog, settings };
}
