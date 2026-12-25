import { createHash } from "node:crypto";
import { sql, defined } from "../lib/db.js";
import { fail, requireUser } from "../lib/auth.js";
import { body, ok } from "../lib/http.js";
import { counterOrderActionSchema, counterOrderSchema, id } from "../lib/validation.js";
import { buildSaleItems, calculateTotals, cents } from "../lib/calculations.js";
import { chargeFor } from "../lib/charges.js";
import { orderName } from "../lib/counter-orders.js";
import { priceMoment, pricedTime } from "../lib/happy-hour.js";
import { normalizePayment } from "../lib/payments.js";
import { settingsWithDefaults, validateCheckoutSettings } from "../lib/settings-config.js";
import { createSale, menuFor, nextToken, openDay, pricesChanged, publicSale, saveCustomer, sentFields, settleSent, withCosts } from "./sales.js";
import { redemptionFor } from "./loyalty.js";
import { notifyOwners } from "./push.js";
import { transaction } from "./settings.js";

// Orders from New sale that went to the kitchen first and are paid later.
const publicOrder = ({ requestId: _request, requestFingerprint: _print, ...order }) => publicSale(order);

export async function counterOrders(request, recordId) {
  const user = await requireUser();
  if (request.method === "GET") {
    // Asked by every device on New sale: only what still has to be paid.
    const orders = await sql`select * from pos.counter_orders where status = 'OPEN' order by created_at, _id limit 300`;
    return ok({ now: Date.now(), orders: orders.map(publicOrder) });
  }
  if (!recordId) return sendOrder(request, user);
  id.parse(recordId);
  const input = counterOrderActionSchema.parse(await body(request));
  if (input.action === "pay") return ok(publicSale(await payOrder(recordId, input, user)), "Sale completed successfully");
  const [order] = await sql`
    update pos.counter_orders set status = 'CANCELLED', cancel_reason = ${input.reason}, cancelled_by = ${{ userId: String(user._id), name: user.name }}::jsonb
    where _id = ${recordId} and status = 'OPEN' returning *`;
  if (!order) await dealtWith(sql, recordId);
  // The kitchen may have made it already, so the owner hears about it.
  notifyOwners("refunds", {
    title: `${orderName(order)} cancelled before it was paid · ₹${order.total}`,
    text: `${input.reason.slice(0, 160)} · ${user.name}`,
    path: "/pos", tag: order._id, by: user._id,
  });
  return ok(publicOrder(order), "Order cancelled");
}

async function dealtWith(tx, recordId) {
  const [order] = await tx`select status from pos.counter_orders where _id = ${recordId}`;
  if (!order) fail(404, "Order not found");
  fail(409, order.status === "PAID" ? "This order has already been paid" : "This order was cancelled");
}

async function sendOrder(request, user) {
  const input = counterOrderSchema.parse(await body(request));
  const { pricedAt, shownTotal, ...bill } = input;
  const fingerprint = createHash("sha256").update(JSON.stringify(bill)).digest("hex");
  const order = await transaction(async (tx, settings) => {
    const [existing] = await tx`select * from pos.counter_orders where request_id = ${input.requestId}`;
    if (existing) {
      if (existing.requestFingerprint !== fingerprint || existing.createdBy.userId !== String(user._id))
        fail(409, "This order already went to the kitchen. Look under Not paid, then clear this sale");
      return existing;
    }
    if ((await tx`select 1 from pos.sales where request_id = ${input.requestId}`).length)
      fail(409, "This sale has already been paid. Look in Sales, then clear this sale");
    if (!settingsWithDefaults(settings).checkout.payLater) fail(409, "Paying after serving is turned off in Settings. Refresh the page");
    const day = await openDay(tx);
    const { products, categories } = await menuFor(tx, input.items);
    let items, totals;
    try {
      validateCheckoutSettings(input, settings);
      const { today, happy } = priceMoment(settings.happyHour, pricedTime(pricedAt));
      items = withCosts(buildSaleItems(input.items, products, categories, today, happy), input.items, products);
      totals = calculateTotals(items, input.discount, settings, user, 0, chargeFor(settings, input.orderType, items, input.skipCharge));
    } catch (error) {
      fail(400, error.message);
    }
    if (shownTotal !== undefined && cents(shownTotal) !== cents(totals.total)) pricesChanged();
    const customer = await saveCustomer(tx, input.customer);
    const { loyaltyDiscount: _none, ...amounts } = totals;
    const [created] = await tx`insert into pos.counter_orders ${tx(defined({
      requestId: input.requestId,
      requestFingerprint: fingerprint,
      daySessionId: day._id,
      tokenNumber: settings.kitchen?.tokens ? await nextToken(tx, day) : undefined,
      orderType: input.orderType,
      customer: customer && { customerId: customer._id, name: customer.name, phone: customer.phone },
      items,
      ...amounts,
      createdBy: { userId: String(user._id), name: user.name },
    }))} returning *`;
    return created;
  });
  return ok(publicOrder(order), "Sent to the kitchen", 201);
}

// The customer pays what they were told when they ordered, less any rewards.
const payOrder = (recordId, input, user) => transaction(async (tx, settings) => {
  const [paid] = await tx`
    select s.*, o._id as order_id from pos.sales s left join pos.counter_orders o on o.sale_id = s._id where s.request_id = ${input.requestId}`;
  if (paid) {
    // Sent again after a lost reply.
    const { orderId, ...sale } = paid;
    if (orderId !== recordId) fail(409, "This request was already used for a different bill");
    return sale;
  }
  const [order] = await tx`select * from pos.counter_orders where _id = ${recordId} for update`;
  if (order?.status !== "OPEN") await dealtWith(tx, recordId);
  const { checkout } = settingsWithDefaults(settings);
  if (checkout.customerPrompt === "REQUIRED" && !input.customer) fail(400, "Customer details are required at checkout");
  if (!checkout.splitPayment && input.paymentMethod === "Split") fail(400, "Split payment is disabled");
  const day = await openDay(tx);
  const customer = await saveCustomer(tx, input.customer);
  if (!customer && input.loyalty && (input.loyalty.walletAmount || input.loyalty.stampReward || input.loyalty.birthdayReward)) fail(400, "Loyalty rewards require a registered customer");
  const { type, value, reason, amount } = order.discount;
  let totals, payment;
  try {
    const rewards = customer ? redemptionFor({ customer, settings, subtotalAfterDiscount: order.subtotal - amount, requested: input.loyalty || {} }) : { wallet: 0, promotional: 0 };
    totals = calculateTotals(order.items, defined({ type, value, reason }), { gstEnabled: order.tax.enabled, taxRate: order.tax.rate }, null, rewards.wallet + rewards.promotional, order.charge || null);
    if (cents(totals.total) !== cents(input.shownTotal)) fail(409, "The amount changed since you opened this order. Open it again");
    payment = normalizePayment(input, totals.total, settings.paymentMethods);
  } catch (error) {
    fail(error.status || 400, error.message);
  }
  const sale = await createSale({
    tx, settings, day, actor: user, cashier: user, customer, items: order.items, totals, payment, rewardsUsed: input.loyalty, token: false,
    fields: defined({ requestId: input.requestId, requestFingerprint: "counter-order", orderType: order.orderType, ...sentFields(order) }),
  });
  await settleSent(tx, order, sale, settings);
  return sale;
});
