import { createHash } from "node:crypto";
import { sql, contains, defined } from "../lib/db.js";
import { requireUser, allow, fail } from "../lib/auth.js";
import { body, ok, pagination } from "../lib/http.js";
import {
  checkoutSchema,
  id,
  statusSchema,
  payment,
} from "../lib/validation.js";
import { buildSaleItems, calculateTotals, cents, unitCost } from "../lib/calculations.js";
import { businessDate, dateBounds } from "../lib/dates.js";
import { priceMoment, pricedTime } from "../lib/happy-hour.js";
import { chargeFor } from "../lib/charges.js";
import { offlineTotals, offlineWarnings } from "../lib/offline-sale.js";
import { businessSnapshot, screensOn } from "../lib/settings-config.js";
import { transaction } from "./settings.js";
import { formatInvoiceNumber } from "../lib/invoice-number.js";
import { normalizePayment } from "../lib/payments.js";
import { paymentTotals } from "../lib/sale-payments-sql.js";
import { processLoyaltySale, redemptionFor, reverseLoyaltyForSale } from "./loyalty.js";
import { timed } from "../lib/request-timing.js";
import { refundItems } from "./sale-refunds.js";
import { notifyOwners } from "./push.js";

// Costs stay out of bills, which every role can open; Reports shows profit.
export const publicSale = (sale) => ({ ...sale, items: sale.items.map(({ unitCost: _unitCost, ...item }) => item) });
const OFFLINE_DAYS = 31;

export async function sales(request, recordId) {
  const user = await requireUser();
  if (recordId) id.parse(recordId);
  if (request.method === "GET") {
    if (recordId) {
      const [sale] = await sql`select * from pos.sales where _id = ${recordId}`;
      if (!sale) fail(404, "Sale not found");
      return ok(publicSale(sale));
    }
    const url = new URL(request.url);
    const { page, limit, skip } = pagination(url);
    const dates = dateBounds(url.searchParams.get("from"), url.searchParams.get("to"));
    const q = url.searchParams.get("q");
    const method = url.searchParams.get("payment");
    if (method && method !== "Split") payment.parse(method);
    const cashier = url.searchParams.get("cashier") ? id.parse(url.searchParams.get("cashier")) : null;
    const product = url.searchParams.get("product");
    const status = url.searchParams.get("status");
    const orderType = url.searchParams.get("orderType")?.slice(0, 30);
    const itemMatch = (value) =>
      sql`exists (select 1 from jsonb_array_elements(s.items) i where i->>'productName' ilike ${contains(value)})`;
    const where = sql`where s.created_at >= ${dates.$gte} and s.created_at < ${dates.$lt}
      ${q ? sql`and (s.invoice_number ilike ${contains(q)} or s.offline->>'number' ilike ${contains(q)} or s.customer->>'name' ilike ${contains(q)} or ${itemMatch(q)})` : sql``}
      ${method === "Split" ? sql`and s.payment_method = 'Split'` : method
        ? sql`and (s.payment_method = ${method} or s.payments @> ${[{ method }]}::jsonb)` : sql``}
      ${cashier ? sql`and s.cashier->>'userId' = ${cashier}` : sql``}
      ${product ? sql`and ${itemMatch(product)}` : sql``}
      ${orderType ? sql`and s.order_type = ${orderType}` : sql``}
      ${status === "PARTIAL" ? sql`and s.status = 'COMPLETED' and s.refunds is not null` : ["COMPLETED", "CANCELLED", "REFUNDED"].includes(status) ? sql`and s.status = ${status}` : sql``}`;
    const includeSummary = url.searchParams.get("summary") === "true";
    const [items, [{ total }], cashiers, summary, payments] = await Promise.all([
      timed("sales_page", () => sql`
        select s.* from pos.sales s ${where}
        order by s.created_at desc, s._id desc offset ${skip} limit ${limit}`),
      timed("sales_count", () => sql`select count(*) as total from pos.sales s ${where}`),
      timed("sales_cashiers", () => sql`select _id, name from pos.users order by created_at limit 500`),
      includeSummary
        ? timed("sales_summary", () => sql`
            select coalesce(sum(s.total), 0) as sales, count(*) as orders
            from pos.sales s ${where} and s.status = 'COMPLETED'`)
        : null,
      includeSummary
        ? paymentTotals(sql, sql`${where} and s.status = 'COMPLETED'`)
        : null,
    ]);
    const totals = summary?.[0];
    return ok({
      items: items.map(publicSale),
      total,
      page,
      pages: Math.ceil(total / limit),
      cashiers,
      ...(includeSummary
        ? {
            summary: {
              sales: totals?.sales || 0,
              orders: totals?.orders || 0,
              averageBill: totals?.orders ? totals.sales / totals.orders : 0,
              payments: payments || [],
            },
          }
        : {}),
    });
  }
  if (request.method === "PATCH") {
    allow(user, "sales.refund", "Your role cannot refund or cancel bills");
    const change = await body(request);
    if (change?.items) {
      const sale = await refundItems(recordId, change, user), refund = sale.refunds.at(-1);
      notifyOwners("refunds", {
        title: `₹${refund.amount} given back on ${sale.invoiceNumber}`,
        text: `${refund.items.map((item) => `${item.quantity} × ${item.productName}`).join(", ").slice(0, 120)} · ${refund.reason.slice(0, 120)} · ${user.name}`,
        path: `/sales/${sale._id}`, tag: refund._id, by: user._id,
      });
      return ok(publicSale(sale), "Items returned");
    }
    const input = statusSchema.parse(change);
    const sale = await transaction(async (tx, settings) => {
      const [sale] = await tx`select * from pos.sales where _id = ${recordId} for update`;
      if (!sale) fail(404, "Sale not found");
      if (sale.status !== "COMPLETED")
        fail(409, "Only completed sales can be cancelled or refunded");
      const [day] = await tx`select _id from pos.day_sessions where status = 'OPEN'`;
      if (!day)
        fail(409, "Open a business day to record this payment reversal");
      const [updated] = await tx`
        update pos.sales set
          status = ${input.status},
          status_reason = ${input.reason ?? null},
          status_changed_by = ${String(user._id)},
          status_changed_at = now(),
          status_changed_session_id = ${day._id}
        where _id = ${sale._id} returning *`;
      await reverseLoyaltyForSale({ sale: updated, settings, actor: user, tx });
      return updated;
    });
    notifyOwners("refunds", {
      title: `Bill ${sale.invoiceNumber} ${sale.status === "REFUNDED" ? "refunded" : "cancelled"} · ₹${sale.total}`,
      text: `${sale.statusReason.slice(0, 160)} · ${user.name}`,
      path: `/sales/${sale._id}`, tag: sale._id, by: user._id,
    });
    return ok(publicSale(sale), "Sale status updated");
  }
  const input = checkoutSchema.parse(await body(request));
  // The offline part is left out: a payment whose reply was lost comes back as
  // an offline bill and must match the sale already saved. When it was priced
  // can also differ between the two.
  const { offline, pricedAt, shownTotal, ...bill } = input;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(bill))
    .digest("hex");
  const cashierId = offline ? offline.cashierId : String(user._id);
  if (cashierId !== String(user._id) && user.role !== "ADMIN")
    fail(403, "Only the person who took this bill, or an admin, can send it");
  const result = await transaction(async (tx, settings) => {
    const [existing] = await tx`select * from pos.sales where request_id = ${input.requestId}`;
    if (existing) {
      if (
        String(existing.cashier.userId) !== cashierId ||
        existing.requestFingerprint !== fingerprint
      )
        fail(409, "Checkout request was already used for a different sale");
      if (!offline || existing.offline) return existing;
      const [linked] = await tx`
        update pos.sales set offline = ${{
          ...offlineRecord(offline, user),
          warnings: existing.total === offline.total ? [] : [`The customer's copy says ₹${offline.total.toFixed(2)}, but this bill had already been saved as ₹${existing.total.toFixed(2)}.`],
        }}::jsonb where _id = ${existing._id} returning *`;
      return linked;
    }
    if (!offline) {
      const { validateCheckoutSettings } = await import("../lib/settings-config.js");
      try { validateCheckoutSettings(input, settings); } catch(error) { fail(400, error.message); }
    }
    // The same sale already went to the kitchen to be paid later, and that reply
    // was lost: this payment settles it instead of making it twice.
    const [sent] = await tx`select * from pos.counter_orders where request_id = ${input.requestId} and status <> 'CANCELLED' for update`;
    if (sent?.status === "PAID") fail(409, "This order went to the kitchen earlier and has already been paid");
    const [liveUser] = await tx`
      select _id, name, username, role, active, token_version from pos.users
      where _id = ${String(user._id)} and active and token_version = ${user.tokenVersion}`;
    if (!liveUser) fail(401, "Your session changed. Sign in again.");
    const [cashier] = cashierId === String(user._id) ? [liveUser] : await tx`select _id, name from pos.users where _id = ${cashierId}`;
    if (!cashier) fail(400, "The staff member who took this bill no longer exists");
    // A device clock that runs ahead must not create a bill in the future.
    const soldAt = offline ? new Date(Math.min(Date.parse(offline.soldAt), Date.now())) : new Date();
    if (Date.now() - soldAt.getTime() > OFFLINE_DAYS * 86400000)
      fail(400, `This offline bill is more than ${OFFLINE_DAYS} days old. Check the date on this device`);
    const day = await openDay(tx, offline ? soldAt : null);
    const { products, categories } = await menuFor(tx, input.items);
    let items, totals, paymentData, loyaltyRedemption, charge;
    try {
      if (offline) ({ items, totals, payment: paymentData } = offlineTotals(input));
      else {
        const { today, happy } = priceMoment(settings.happyHour, pricedTime(pricedAt));
        items = buildSaleItems(input.items, products, categories, today, happy);
      }
    } catch (error) {
      fail(400, error.message);
    }
    items = withCosts(items, input.items, products);
    const customerRecord = await saveCustomer(tx, input.customer);
    if (!offline) try {
      charge = chargeFor(settings, input.orderType, items, input.skipCharge);
      const base = calculateTotals(items, input.discount, settings, liveUser);
      loyaltyRedemption = customerRecord ? redemptionFor({ customer: customerRecord, settings, subtotalAfterDiscount: base.subtotal - base.discount.amount, requested: input.loyalty || {} }) : { wallet: 0, promotional: 0, used: [] };
      if (!customerRecord && input.loyalty && (input.loyalty.walletAmount || input.loyalty.stampReward || input.loyalty.birthdayReward)) fail(400, "Loyalty rewards require a registered customer");
      totals = calculateTotals(items, input.discount, settings, liveUser, loyaltyRedemption.wallet + loyaltyRedemption.promotional, charge);
      if (shownTotal === undefined || cents(shownTotal) === cents(totals.total)) paymentData = normalizePayment(input, totals.total, settings.paymentMethods);
    } catch (error) { fail(400, error.message); }
    if (!paymentData) pricesChanged();
    const sale = await createSale({
      tx, settings, day, actor: liveUser, cashier, customer: customerRecord, items, totals, payment: paymentData, soldAt, rewardsUsed: input.loyalty,
      token: !offline && !sent,
      fields: {
        requestId: input.requestId,
        requestFingerprint: fingerprint,
        orderType: input.orderType,
        ...(sent ? sentFields(sent) : {}),
        ...(offline
          ? {
              createdAt: soldAt,
              offline: {
                ...offlineRecord(offline, user),
                warnings: [
                  ...offlineWarnings({ input, sale: { items, totals }, products, categories, settings, day: businessDate(soldAt) }),
                  ...(day.status === "CLOSED" ? ["The cash register was closed before this bill was sent, so that day's closing does not include it."] : []),
                ],
              },
            }
          : {}),
      },
    });
    if (sent) await settleSent(tx, sent, sale, settings);
    return sale;
  });
  return ok(publicSale(result), "Sale completed successfully", 201);
}

export const pricesChanged = (message = "Prices changed while this sale was open. Check the new total and try again") => {
  throw Object.assign(new Error(message), { status: 409, reason: "PRICES_CHANGED" });
};

// The products on a bill, with everything inside its combos.
export async function menuFor(tx, items) {
  const ids = items.map((item) => item.productId);
  const products = await tx`
    select * from pos.products
    where _id = any(${ids}::text[]) or _id in (
      select part->>'productId' from pos.products p cross join lateral jsonb_array_elements(p.combo) part where p._id = any(${ids}::text[]))`;
  const categories = products.length
    ? await tx`select * from pos.categories where _id = any(${[...new Set(products.map((p) => p.categoryId))]}::text[])`
    : [];
  return { products, categories };
}
// Kept on each line so a later cost change does not rewrite past profit.
export const withCosts = (items, cart, products) => items.map((item, i) => {
  const product = products.find((p) => p._id === item.productId);
  const cost = product && unitCost(product, cart[i].variantId, cart[i].addonIds, products);
  return cost === undefined ? item : { ...item, unitCost: cost };
});
export async function saveCustomer(tx, customer) {
  if (!customer) return undefined;
  const [saved] = await tx`
    insert into pos.customers (name, phone) values (${customer.name}, ${customer.phone})
    on conflict (phone) do update set name = excluded.name
    returning *`;
  return saved;
}

// The day's next number, over paid bills and orders still to be paid. A bill
// for such an order carries the number of the day it was ordered.
export async function nextToken(tx, day) {
  const [{ token }] = await tx`
    select greatest(
      (select coalesce(max(s.token_number), 0) from pos.sales s join pos.day_sessions d on d._id = s.day_session_id
        where d.business_date = ${day.businessDate} and not exists (select 1 from pos.counter_orders o where o.sale_id = s._id)),
      (select coalesce(max(o.token_number), 0) from pos.counter_orders o join pos.day_sessions d on d._id = o.day_session_id
        where d.business_date = ${day.businessDate})
    ) + 1 as token`;
  return token;
}
// An order that went to the kitchen before it was paid keeps its token, and
// stays on the kitchen screen itself, so its bill does not show there too.
export const sentFields = (order) => ({ tokenNumber: order.tokenNumber, readyAt: new Date(), collectedAt: new Date() });
export const settleSent = (tx, order, sale, settings) => tx`
  update pos.counter_orders set status = 'PAID', sale_id = ${sale._id}, items = ${sale.items}::jsonb,
    collected_at = ${screensOn(settings.kitchen).kitchen ? tx`collected_at` : tx`coalesce(collected_at, now())`}
  where _id = ${order._id}`;

// Writes a priced and paid bill: its number, its token and the customer's
// rewards. Used by checkout and by an advance order that is handed over.
export async function createSale({ tx, settings, day, actor, cashier, customer, items, totals, payment, fields, soldAt = new Date(), token: wantsToken = true, rewardsUsed }) {
  const next = Math.max(
    settings.invoiceSequence + 1,
    settings.startingNumber,
  );
  const token = settings.kitchen?.tokens && wantsToken ? await nextToken(tx, day) : undefined;
  await tx`update pos.settings set invoice_sequence = ${next} where _id = 'shop'`;
  const [sale] = await tx`insert into pos.sales ${tx(defined({
    invoiceNumber: formatInvoiceNumber({
      prefix: settings.invoicePrefix,
      format: settings.invoiceNumberFormat,
      sequence: next,
      sequencePadding: settings.invoiceSequencePadding,
      date: soldAt,
    }),
    tokenNumber: token,
    ...fields,
    daySessionId: day._id,
    items,
    ...totals,
    ...payment,
    cashier: { userId: String(cashier._id), name: cashier.name },
    customerId: customer?._id,
    customer: customer && { customerId: customer._id, name: customer.name, phone: customer.phone },
    business: businessSnapshot(settings),
  }))} returning *`;
  if (customer) await processLoyaltySale({ customerId: customer._id, sale, settings, rewardsUsed: rewardsUsed || {}, actor, tx });
  return sale;
}

const offlineRecord = ({ number, token, soldAt }, user) => ({
  number,
  token,
  soldAt,
  sentAt: new Date().toISOString(),
  sentBy: { userId: String(user._id), name: user.name },
});

// The open business day. An offline bill goes to the day it was sold in, even
// if that has been closed since: its cash was in that drawer, not today's.
export async function openDay(tx, soldAt) {
  if (soldAt) {
    const [then] = await tx`
      select * from pos.day_sessions
      where coalesce(opened_at, created_at) <= ${soldAt} and (status = 'OPEN' or closed_at >= ${soldAt})
      order by opened_at desc nulls last limit 1`;
    if (then) return then;
  }
  const [open] = await tx`select * from pos.day_sessions where status = 'OPEN'`;
  if (!open) throw Object.assign(new Error("Open a business day before checkout"), { status: 409, reason: "DAY_CLOSED" });
  return open;
}
