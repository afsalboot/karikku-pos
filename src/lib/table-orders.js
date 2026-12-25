import { cents, money, productPrice } from "./calculations.js";

// The code in a table's QR. Long enough that nobody guesses another table's.
export const CODE_LENGTH = 12;
const letters = "abcdefghjkmnpqrstuvwxyz23456789";
export const newCode = (length = CODE_LENGTH) => Array.from(crypto.getRandomValues(new Uint32Array(length)), (n) => letters[n % letters.length]).join("");
export const tableAddress = (origin, table) => `${origin}/t/${table.code}`;

// "Table 5" after "Table 4", whatever else is in the list.
export function nextTableName(tables) {
  const highest = Math.max(0, ...tables.map((table) => Number(/(\d+)\s*$/.exec(table.name)?.[1]) || 0));
  return `Table ${highest + 1}`;
}

// One unit of a phone's cart line at the menu's price now, or null when it can
// no longer be ordered.
export function lineOf(row, products, { today, happy } = {}) {
  const product = products.find((p) => p._id === row.productId);
  const variant = product?.variantsEnabled ? product.variants.find((v) => v._id === row.variantId) : null;
  const addons = row.addonIds.map((id) => product?.addonsEnabled && product.addons.find((a) => a._id === id));
  if (!product || product.available === false || (product.variantsEnabled && !variant) || (!product.variantsEnabled && row.variantId) || addons.some((addon) => !addon)) return null;
  const unit = money(cents(productPrice(product, variant?.price ?? product.basePrice, today, happy)) + addons.reduce((sum, addon) => sum + cents(addon.price), 0));
  return { product, variant, addons, unit, total: money(cents(unit) * row.quantity) };
}

// The same drink from two orders becomes one line on the bill.
export function mergeItems(orders) {
  const lines = new Map();
  for (const item of orders.flatMap((order) => order.items)) {
    const { quantity, lineTotal, ...rest } = item;
    const key = JSON.stringify(Object.entries(rest).sort(([a], [b]) => a.localeCompare(b)));
    const line = lines.get(key);
    if (line) {
      line.quantity += quantity;
      line.lineTotal = money(cents(line.lineTotal) + cents(lineTotal));
    } else lines.set(key, { ...item });
  }
  return [...lines.values()];
}

// What the customer reads on their phone.
export function orderStage(order) {
  if (order.status === "DECLINED") return "declined";
  if (order.collectedAt) return order.status === "BILLED" ? "paid" : "served";
  if (order.readyAt) return "ready";
  return order.status === "NEW" ? "waiting" : "making";
}
