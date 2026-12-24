"use client";

import { offlineDb } from "./db";
import { catalogSnapshot } from "@/lib/catalog-search";

// Bills put on hold live on this device only, so holding works offline.
export const listHeldBills = () => offlineDb.heldBills.orderBy("savedAt").reverse().toArray();
export const holdBill = (bill) => offlineDb.heldBills.put(bill);
export const removeHeldBill = (id) => offlineDb.heldBills.delete(id);

// Takes a bill off the hold list, parking `current` in the same step. Returns
// false when another tab opened the bill first.
export const takeHeldBill = (id, current) =>
  offlineDb.transaction("rw", offlineDb.heldBills, async () => {
    if (!(await offlineDb.heldBills.get(id))) return false;
    await offlineDb.heldBills.delete(id);
    if (current) await offlineDb.heldBills.put(current);
    return true;
  });

export async function menuProducts() {
  const [products, categories] = await Promise.all([offlineDb.products.toArray(), offlineDb.categories.toArray()]);
  return catalogSnapshot(products, categories).products;
}
