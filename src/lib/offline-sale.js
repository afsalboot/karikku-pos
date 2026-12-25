import { buildSaleItems, calculateTotals, cents, money } from "./calculations.js";
import { chargeFor, chargeOn } from "./charges.js";
import { normalizePayment, saleMethods } from "./payments.js";
import { priceMoment } from "./happy-hour.js";
import { businessSnapshot, settingsWithDefaults, validateCheckoutSettings } from "./settings-config.js";

// A bill taken without a connection. The device prices it from its saved menu
// and the customer pays that amount, so the server records what was charged
// instead of pricing it again, and lists anything that needs a look.

// The number the kitchen calls: the one the customer was given.
export const tokenOf = (sale) => sale?.offline?.token || (sale?.tokenNumber ? String(sale.tokenNumber) : "");

// Sent with the bill for each line. Quantities, notes and totals are worked
// out from the bill itself, so they cannot disagree with it.
const priced = ({ quantity: _quantity, note: _note, addonTotal: _addonTotal, lineTotal: _lineTotal, unitCost: _unitCost, ...item }) => item;

export function offlineTotals(input) {
  const { offline } = input;
  if (offline.items.length !== input.items.length || offline.items.some((item, i) => item.productId !== input.items[i].productId))
    throw new Error("The offline bill does not match its items");
  const items = offline.items.map((item, i) => {
    const addonCents = item.addons.reduce((sum, addon) => sum + cents(addon.price), 0);
    return {
      ...item,
      note: input.items[i].note,
      quantity: input.items[i].quantity,
      addonTotal: money(addonCents),
      lineTotal: money((cents(item.unitPrice) + addonCents) * input.items[i].quantity),
    };
  });
  const totals = calculateTotals(items, input.discount, { gstEnabled: offline.tax.enabled, taxRate: offline.tax.rate }, null, 0, chargeOn(offline.charge, items));
  if (offline.charge && cents(offline.charge.amount) !== cents(totals.charge?.amount || 0)) throw new Error("The offline bill total does not add up");
  if (cents(totals.total) !== cents(offline.total)) throw new Error("The offline bill total does not add up");
  return { items, totals, payment: normalizePayment(input, totals.total, saleMethods) };
}

// On the device: the bill to send later, and the sale to show and print now.
export function buildOfflineSale({ input, products, categories, settings, user, number, token = null, soldAt = new Date() }) {
  const tax = { enabled: Boolean(settings.gstEnabled), rate: settings.gstEnabled ? settings.taxRate : 0 };
  // Same rules as the server applies to a normal sale.
  validateCheckoutSettings(input, settings);
  const { today, happy } = priceMoment(settings.happyHour, input.pricedAt ? new Date(input.pricedAt) : soldAt);
  const items = buildSaleItems(input.items, products, categories, today, happy);
  const charge = chargeFor(settings, input.orderType, items, input.skipCharge);
  const { total } = calculateTotals(items, input.discount, settings, null, 0, charge);
  normalizePayment(input, total, settings.paymentMethods);
  const payload = JSON.parse(JSON.stringify({
    ...input,
    offline: { number, token, soldAt: soldAt.toISOString(), cashierId: String(user._id), total, tax, ...(charge ? { charge } : {}), items: items.map(priced) },
  }));
  const { totals, payment, items: lines } = offlineTotals(payload);
  return {
    payload,
    sale: {
      _id: input.requestId,
      invoiceNumber: number,
      unsent: true,
      status: "COMPLETED",
      createdAt: soldAt.toISOString(),
      ...(input.orderType ? { orderType: input.orderType } : {}),
      offline: { number, token, soldAt: soldAt.toISOString() },
      items: lines,
      ...totals,
      ...payment,
      cashier: { userId: String(user._id), name: user.name },
      ...(input.customer ? { customer: { name: input.customer.name, phone: input.customer.phone } } : {}),
      business: businessSnapshot(settings),
    },
  };
}

// On the server: what no longer matches the shop's menu and settings.
export function offlineWarnings({ input, sale, products, categories, settings, day }) {
  const warnings = [];
  const { items, totals } = sale;
  const { happy } = priceMoment(settings.happyHour, new Date(input.pricedAt || input.offline.soldAt));
  const rupees = (value) => `₹${value.toFixed(2)}`;
  items.forEach((item, i) => {
    let now;
    try {
      [now] = buildSaleItems([input.items[i]], products, categories, day, happy);
    } catch {
      warnings.push(`${item.productName} was sold out, changed or removed on the menu when this bill was sent.`);
      return;
    }
    const charged = cents(item.unitPrice) + cents(item.addonTotal), menu = cents(now.unitPrice) + cents(now.addonTotal);
    if (charged !== menu) warnings.push(`${item.productName} was charged at ${rupees(money(charged))}; the menu price was ${rupees(money(menu))}.`);
  });
  const current = settingsWithDefaults(settings);
  try {
    validateCheckoutSettings(input, settings);
    calculateTotals(items, input.discount, current);
    normalizePayment(input, totals.total, settings.paymentMethods);
  } catch (error) {
    warnings.push(`Not allowed by the current settings: ${error.message}.`);
  }
  if (cents(totals.charge?.amount || 0) !== cents(chargeFor(settings, input.orderType, items, input.skipCharge)?.amount || 0))
    warnings.push("The packing or delivery charge was different when this bill was sent.");
  if (totals.tax.enabled !== Boolean(settings.gstEnabled) || (settings.gstEnabled && totals.tax.rate !== settings.taxRate))
    warnings.push("GST settings were different when this bill was sent.");
  return warnings;
}
