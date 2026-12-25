import { cents, money, productPrice } from "./calculations.js";
import { businessDate } from "./dates.js";
import { comboLine } from "./combos.js";

// An unfinished sale as it is stored on this device. The checkout request ID
// goes with it: if a payment was saved but the reply got lost, trying again
// returns that sale instead of billing twice.
export function billSnapshot({ items, discount, customer, requestId, total, orderType }) {
  return {
    items: items.map((item) => ({ ...item })),
    discount: { ...discount },
    // Not the loyalty balance: it can change before the bill is opened again.
    customer: { name: customer.name, phone: customer.phone, ...(customer.customerId ? { customerId: customer.customerId } : {}) },
    requestId: requestId || null,
    ...(orderType ? { orderType } : {}),
    total: total ?? null,
    savedAt: new Date().toISOString(),
  };
}

// Brings stored lines up to date with the menu: today's names and prices, and
// without anything that can no longer be sold. `moment` is from priceMoment().
export function refreshItems(items, products, { today, happy } = {}) {
  const byId = new Map(products.map((product) => [String(product._id), product]));
  const removed = [], current = [];
  let repriced = false;
  for (const item of items) {
    const product = byId.get(String(item.productId));
    const variant = product?.variantsEnabled ? product.variants.find((v) => String(v._id) === String(item.variantId)) : null;
    const addons = (item.addonIds || []).map((id) => product?.addonsEnabled && product.addons.find((a) => String(a._id) === String(id)));
    if (!product || product.active === false || product.available === false || Boolean(item.variantId) !== Boolean(variant) || (product.variantsEnabled && !variant) || addons.some((addon) => !addon)) {
      removed.push(item.name);
      continue;
    }
    const unitTotal = money(cents(productPrice(product, variant?.price ?? product.basePrice, today, happy)) + addons.reduce((sum, addon) => sum + cents(addon.price), 0));
    if (cents(unitTotal) !== cents(item.unitTotal)) repriced = true;
    current.push({ ...item, name: product.name, variantName: variant?.name || "", addonNames: addons.map((addon) => addon.name), comboNames: (product.comboItems || []).map(comboLine), unitTotal });
  }
  return { items: current, removed: [...new Set(removed)], repriced };
}

export function refreshMessage({ removed, repriced }) {
  return [
    removed.length && `${removed.join(", ")} ${removed.length === 1 ? "is" : "are"} no longer available and ${removed.length === 1 ? "was" : "were"} left out.`,
    repriced && "Prices were updated to today's menu.",
  ].filter(Boolean).join(" ");
}

// The cart of this tab, so a refresh or a look at another page keeps it. It
// is per tab (two tabs must not bill the same cart) and per staff member, and
// a cart from an earlier business day is dropped.
const draftKey = (userId) => `karikku-cart-${userId}`;
export function saveDraft(userId, bill) {
  try {
    if (bill?.items.length) sessionStorage.setItem(draftKey(userId), JSON.stringify(bill));
    else sessionStorage.removeItem(draftKey(userId));
  } catch { /* Private mode or full storage: the cart just stays in memory. */ }
}
export function readDraft(userId) {
  try {
    const bill = JSON.parse(sessionStorage.getItem(draftKey(userId)));
    return bill?.items?.length && businessDate(new Date(bill.savedAt)) === businessDate() ? bill : null;
  } catch {
    return null;
  }
}
