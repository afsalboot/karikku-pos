import { cents, money } from "./calculations.js";

// Packing and delivery charges: a fixed amount for an order type, set in
// Settings, for the whole bill or for each item.

const units = (items) => items.reduce((sum, item) => sum + item.quantity, 0);

// The same charge on a bill whose items changed.
export function chargeOn(charge, items) {
  if (!charge) return null;
  return charge.per === "ITEM" ? { ...charge, amount: money(cents(charge.each) * units(items)) } : charge;
}

// What Settings adds to this bill, or null.
export function chargeFor(settings, orderType, items, skip = false) {
  const { enabled, types = [], charges = [] } = settings?.orderTypes || {};
  const rule = enabled && !skip && items.length && types.includes(orderType) && charges.find((charge) => charge.type === orderType);
  return rule ? chargeOn({ label: rule.label, per: rule.per, each: rule.amount, amount: rule.amount }, items) : null;
}
