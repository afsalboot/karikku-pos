import { cents, money } from "./calculations.js";
import { chargeOn } from "./charges.js";
import { salePayments } from "./payments.js";

// Returning some items of a paid bill. The bill keeps what is left, with its
// share of the discount, rewards and GST, so every report stays right without
// knowing about refunds. What went back is listed in `sale.refunds`.
// `picks`: [{ line, quantity }], `line` being the position in sale.items.
export function refundTotals(sale, picks) {
  const back = new Map();
  for (const { line, quantity } of picks) {
    const item = sale.items[line];
    if (!item || back.has(line) || !Number.isInteger(quantity) || quantity < 1 || quantity > item.quantity)
      throw new Error("Choose the items to return again");
    back.set(line, quantity);
  }
  if (!back.size) throw new Error("Choose what the customer returned");
  const each = (item) => cents(item.unitPrice) + cents(item.addonTotal || 0);
  const items = sale.items.flatMap((item, i) => {
    const quantity = item.quantity - (back.get(i) || 0);
    return quantity ? [{ ...item, quantity, lineTotal: money(each(item) * quantity) }] : [];
  });
  if (!items.length) throw new Error("Everything on the bill was returned. Refund the whole bill instead");
  const was = cents(sale.subtotal), subtotal = items.reduce((sum, item) => sum + cents(item.lineTotal), 0);
  const share = (value) => (was ? Math.round((cents(value || 0) * subtotal) / was) : 0);
  const discount = share(sale.discount?.amount), loyalty = Math.min(share(sale.loyaltyDiscount), subtotal - discount);
  // Packing for a returned item goes back too; a charge for the whole bill stays.
  const charge = chargeOn(sale.charge, items), added = charge ? cents(charge.amount) : 0;
  const tax = sale.tax?.enabled ? Math.round(((subtotal - discount - loyalty + added) * sale.tax.rate) / 100) : 0;
  const total = subtotal - discount - loyalty + added + tax;
  return {
    amount: money(Math.max(0, cents(sale.total) - total)),
    returned: [...back].map(([line, quantity]) => {
      const item = sale.items[line];
      return { productId: item.productId, productName: item.productName, ...(item.variant ? { variant: item.variant } : {}), quantity, lineTotal: money(each(item) * quantity) };
    }),
    bill: {
      items,
      subtotal: money(subtotal),
      discount: { ...sale.discount, ...(sale.discount?.type === "fixed" ? { value: money(discount) } : {}), amount: money(discount) },
      loyaltyDiscount: money(loyalty),
      ...(charge ? { charge } : {}),
      tax: { ...sale.tax, amount: money(tax) },
      total: money(total),
    },
  };
}

// The money goes back the way it was paid. On a split bill `method` says which
// part to use first; what that cannot cover comes from the others.
export function refundPayments(sale, amount, method) {
  const rows = salePayments(sale).map((row) => ({ method: row.method, left: cents(row.amount) }));
  let due = cents(amount);
  const back = [];
  for (const row of [...rows].sort((a, b) => (b.method === method) - (a.method === method))) {
    const part = Math.min(row.left, due);
    if (!part) continue;
    row.left -= part;
    due -= part;
    back.push({ method: row.method, amount: money(part) });
  }
  if (due) throw new Error("The refund is more than was paid");
  const kept = rows.filter((row) => row.left);
  const payments = (kept.length ? kept : rows.slice(0, 1)).map((row) => ({ method: row.method, amount: money(row.left) }));
  return { back, payments, paymentMethod: payments.length > 1 ? "Split" : payments[0].method };
}

export const refundedTotal = (sale) => money((sale.refunds || []).reduce((sum, refund) => sum + cents(refund.amount), 0));
