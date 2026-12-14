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
import { buildSaleItems, calculateTotals } from "../lib/calculations.js";
import { dateBounds } from "../lib/dates.js";
import { transaction } from "./settings.js";
import { formatInvoiceNumber } from "../lib/invoice-number.js";
import { normalizePayment } from "../lib/payments.js";
import { paymentTotals } from "../lib/sale-payments-sql.js";
import { processLoyaltySale, redemptionFor, reverseLoyaltyForSale } from "./loyalty.js";
import { timed } from "../lib/request-timing.js";

export async function sales(request, recordId) {
  const user = await requireUser();
  if (recordId) id.parse(recordId);
  if (request.method === "GET") {
    if (recordId) {
      const [sale] = await sql`select * from pos.sales where _id = ${recordId}`;
      if (!sale) fail(404, "Sale not found");
      return ok(sale);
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
    const itemMatch = (value) =>
      sql`exists (select 1 from jsonb_array_elements(s.items) i where i->>'productName' ilike ${contains(value)})`;
    const where = sql`where s.created_at >= ${dates.$gte} and s.created_at < ${dates.$lt}
      ${q ? sql`and (s.invoice_number ilike ${contains(q)} or s.customer->>'name' ilike ${contains(q)} or ${itemMatch(q)})` : sql``}
      ${method === "Split" ? sql`and s.payment_method = 'Split'` : method
        ? sql`and (s.payment_method = ${method} or s.payments @> ${[{ method }]}::jsonb)` : sql``}
      ${cashier ? sql`and s.cashier->>'userId' = ${cashier}` : sql``}
      ${product ? sql`and ${itemMatch(product)}` : sql``}
      ${["COMPLETED", "CANCELLED", "REFUNDED"].includes(status) ? sql`and s.status = ${status}` : sql``}`;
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
      items,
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
    const input = statusSchema.parse(await body(request));
    const sale = await transaction(async (tx) => {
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
      if (input.status === "REFUNDED") await reverseLoyaltyForSale({ sale: updated, actor: user, tx });
      return updated;
    });
    return ok(sale, "Sale status updated");
  }
  const input = checkoutSchema.parse(await body(request));
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(input))
    .digest("hex");
  const result = await transaction(async (tx, settings) => {
    const [existing] = await tx`select * from pos.sales where request_id = ${input.requestId}`;
    if (existing) {
      if (
        String(existing.cashier.userId) !== String(user._id) ||
        existing.requestFingerprint !== fingerprint
      )
        fail(409, "Checkout request was already used for a different sale");
      return existing;
    }
    const { validateCheckoutSettings } = await import("../lib/settings-config.js");
    try { validateCheckoutSettings(input, settings); } catch(error) { fail(400, error.message); }
    const [liveUser] = await tx`
      select _id, name, username, role, active, token_version from pos.users
      where _id = ${String(user._id)} and active and token_version = ${user.tokenVersion}`;
    if (!liveUser) fail(401, "Your session changed. Sign in again.");
    const [day] = await tx`select * from pos.day_sessions where status = 'OPEN'`;
    if (!day) fail(409, "Open a business day before checkout");
    const products = await tx`
      select * from pos.products where _id = any(${input.items.map((item) => item.productId)}::text[])`;
    const categories = products.length
      ? await tx`select * from pos.categories where _id = any(${[...new Set(products.map((p) => p.categoryId))]}::text[])`
      : [];
    let items, totals, paymentData, customerRecord, loyaltyRedemption;
    try {
      items = buildSaleItems(input.items, products, categories);
    } catch (error) {
      fail(400, error.message);
    }
    let customer;
    if (input.customer) {
      [customerRecord] = await tx`
        insert into pos.customers (name, phone) values (${input.customer.name}, ${input.customer.phone})
        on conflict (phone) do update set name = excluded.name
        returning *`;
      customer = {
        customerId: customerRecord._id,
        name: input.customer.name,
        phone: input.customer.phone,
      };
    }
    try {
      const base = calculateTotals(items, input.discount, settings, liveUser);
      loyaltyRedemption = customerRecord ? redemptionFor({ customer: customerRecord, settings, subtotalAfterDiscount: base.subtotal - base.discount.amount, requested: input.loyalty || {} }) : { wallet: 0, promotional: 0, used: [] };
      if (!customerRecord && input.loyalty && (input.loyalty.walletAmount || input.loyalty.stampReward || input.loyalty.birthdayReward)) fail(400, "Loyalty rewards require a registered customer");
      totals = calculateTotals(items, input.discount, settings, liveUser, loyaltyRedemption.wallet + loyaltyRedemption.promotional);
      paymentData = normalizePayment(input, totals.total, settings.paymentMethods);
    } catch (error) { fail(400, error.message); }
    const next = Math.max(
      settings.invoiceSequence + 1,
      settings.startingNumber,
    );
    await tx`update pos.settings set invoice_sequence = ${next} where _id = 'shop'`;
    const [sale] = await tx`insert into pos.sales ${tx(defined({
      invoiceNumber: formatInvoiceNumber({
        prefix: settings.invoicePrefix,
        format: settings.invoiceNumberFormat,
        sequence: next,
        sequencePadding: settings.invoiceSequencePadding,
      }),
      requestId: input.requestId,
      requestFingerprint: fingerprint,
      daySessionId: day._id,
      items,
      ...totals,
      ...paymentData,
      cashier: { userId: liveUser._id, name: liveUser.name },
      customerId: customer?.customerId,
      customer,
      business: {
        name: settings.businessName,
        address: settings.address,
        phone: settings.phone,
        email: settings.email,
        gstin: settings.gstin,
        logo: settings.logo,
        footer: settings.receiptFooter,
        receiptSize: settings.receiptSize,
        currency: settings.currency,
        receipt: settings.receipt,
      },
    }))} returning *`;
    if (customerRecord) await processLoyaltySale({ customerId: customerRecord._id, sale, settings, rewardsUsed: input.loyalty || {}, actor: liveUser, tx });
    return sale;
  });
  return ok(result, "Sale completed successfully", 201);
}
