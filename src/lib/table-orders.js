import { cents, money, productPrice } from "./calculations.js";

// The code in a table's QR. Long enough that nobody guesses another table's.
export const CODE_LENGTH = 12;
const letters = "abcdefghjkmnpqrstuvwxyz23456789";
export const newCode = (length = CODE_LENGTH) => Array.from(crypto.getRandomValues(new Uint32Array(length)), (n) => letters[n % letters.length]).join("");
export const tableAddress = (origin, table) => `${origin}/t/${table.code}`;

// An order from the menu book without a table. Each is its own, so two
// customers never share a bill.
export const COUNTER = "Counter";
const counterPrefix = "counter:";
export const counterId = (requestId) => `${counterPrefix}${requestId}`;
export const atCounter = (order) => order.tableId.startsWith(counterPrefix);
export const placeName = (order) => (atCounter(order) && order.customerName ? `${order.tableName} · ${order.customerName}` : order.tableName);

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

// What is still to pay on an order, when some of it was paid on its own bill.
export function unpaid(order) {
  if (!order.paid) return order;
  const items = order.items.flatMap((item, i) => {
    const quantity = item.quantity - (order.paid[i] || 0);
    return quantity > 0 ? [ofQuantity(item, quantity)] : [];
  });
  return { ...order, items, total: money(items.reduce((sum, item) => sum + cents(item.lineTotal), 0)) };
}
export const ofQuantity = (item, quantity) => ({ ...item, quantity, lineTotal: money((cents(item.unitPrice) + cents(item.addonTotal || 0)) * quantity) });

// What the customer reads on their phone. With `payFirst` an order is served
// only once it is paid.
export function orderStage(order, payFirst = false) {
  if (payFirst && !order.collectedAt) {
    if (order.status === "ACCEPTED") return order.readyAt ? "payReady" : "pay";
    if (order.status === "BILLED") return order.readyAt ? "paidReady" : "paidMaking";
  }
  if (order.status === "CANCELLED") return "cancelled";
  if (order.status === "DECLINED") return "declined";
  if (order.collectedAt) return order.status === "BILLED" ? "paid" : "served";
  if (order.readyAt) return "ready";
  return order.status === "NEW" ? "waiting" : "making";
}
