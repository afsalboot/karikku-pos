import { sql, defined, newId } from "../lib/db.js";
import { allow, fail, requireUser } from "../lib/auth.js";
import { body, ok, pagination } from "../lib/http.js";
import { advanceOrderActionSchema, advanceOrderSchema, id } from "../lib/validation.js";
import { buildSaleItems, calculateTotals, cents, money } from "../lib/calculations.js";
import { chargeFor, chargeOn } from "../lib/charges.js";
import { priceMoment, pricedTime } from "../lib/happy-hour.js";
import { normalizePayment } from "../lib/payments.js";
import { orderTypesOf } from "../lib/settings-config.js";
import { dateBounds } from "../lib/dates.js";
import { balanceOf, paidOn } from "../lib/advance-orders.js";
import { createSale, menuFor, openDay, pricesChanged, publicSale, saveCustomer, withCosts } from "./sales.js";
import { transaction } from "./settings.js";

const publicOrder = (order) => ({ ...publicSale(order), paid: paidOn(order), balance: balanceOf(order) });
const YEAR = 366 * 86400000;

export async function advanceOrders(request, recordId) {
  const user = await requireUser();
  if (recordId) id.parse(recordId);
  if (request.method === "GET") {
    if (recordId) {
      const [order] = await sql`
        select o.*, s.invoice_number from pos.advance_orders o left join pos.sales s on s._id = o.sale_id where o._id = ${recordId}`;
      if (!order) fail(404, "Order not found");
      return ok(publicOrder(order));
    }
    const url = new URL(request.url);
    const { $lt: tomorrow } = dateBounds();
    // How many are waiting, for New sale and the menu: asked often, kept small.
    if (url.searchParams.get("view") === "due") {
      const [due] = await sql`
        select count(*) as today, count(*) filter (where due_at < now()) as late
        from pos.advance_orders where status = 'OPEN' and due_at < ${tomorrow}`;
      return ok(due);
    }
    const { page, limit, skip } = pagination(url);
    const status = url.searchParams.get("status") || "OPEN";
    if (!["OPEN", "COMPLETED", "CANCELLED"].includes(status)) fail(400, "Choose a valid order list");
    const [items, [{ total }]] = await Promise.all([
      sql`select o.*, s.invoice_number from pos.advance_orders o left join pos.sales s on s._id = o.sale_id
          where o.status = ${status}
          order by ${status === "OPEN" ? sql`o.due_at, o.order_number` : sql`o.updated_at desc, o.order_number desc`} offset ${skip} limit ${limit}`,
      sql`select count(*) as total from pos.advance_orders where status = ${status}`,
    ]);
    return ok({ items: items.map(publicOrder), total, page, pages: Math.ceil(total / limit) });
  }
  if (!recordId) return createOrder(request, user);

  const input = advanceOrderActionSchema.parse(await body(request));
  const result = await transaction(async (tx, settings) => {
    const [order] = await tx`select * from pos.advance_orders where _id = ${recordId} for update`;
    if (!order) fail(404, "Order not found");
    // Sent again after a lost reply.
    if (input.action === "bill" && order.status === "COMPLETED") {
      const [sale] = await tx`select * from pos.sales where _id = ${order.saleId}`;
      return { order, sale };
    }
    if (input.action === "pay" && order.payments.some((payment) => payment.requestId === input.requestId)) return { order };
    if (order.status !== "OPEN") fail(409, order.status === "COMPLETED" ? "This order has already been billed" : "This order was cancelled");
    return actions[input.action]({ tx, settings, order, input, user });
  });
  return ok(
    { order: publicOrder(result.order), ...(result.sale ? { sale: publicSale(result.sale) } : {}) },
    { update: "Order saved", pay: "Advance recorded", bill: "Sale completed successfully", cancel: "Order cancelled" }[input.action],
  );
}

const actions = { update: updateOrder, pay: payAdvance, bill: billOrder, cancel: cancelOrder };

const save = async (tx, order, changes) =>
  (await tx`update pos.advance_orders set ${tx(defined(changes))} where _id = ${order._id} returning *`)[0];

function checkDetails(input, settings, before = {}) {
  const due = Date.parse(input.dueAt);
  if (input.dueAt !== before.dueAt?.toISOString() && (due < Date.now() - 5 * 60000 || due > Date.now() + YEAR))
    fail(400, "Choose a time from now up to one year ahead");
  if (input.orderType && input.orderType !== before.orderType && !orderTypesOf(settings).includes(input.orderType))
    fail(400, "The order types changed in Settings. Refresh the page and choose again");
}

// Advance cash sits in the drawer before there is a sale, so the register gets
// a cash-in for it now and a matching cash-out when the bill counts it.
async function takeAdvance({ tx, settings, input, user, orderNumber }) {
  const day = await openDay(tx);
  if (!settings.paymentMethods.includes(input.method)) fail(400, "This payment method is disabled");
  if (input.method === "Cash") await drawer(tx, day, user, { type: "IN", category: "Advance order", amount: input.amount, requestId: input.requestId, orderNumber });
  return { requestId: input.requestId, method: input.method, amount: money(cents(input.amount)), at: new Date().toISOString(), by: { userId: String(user._id), name: user.name } };
}
const drawer = (tx, day, user, { orderNumber, ...movement }) =>
  tx`insert into pos.cash_movements ${tx({ ...movement, note: `Order #${orderNumber}`, daySessionId: day._id, createdBy: { userId: String(user._id), name: user.name } })}`;
const cashPaid = (order) => paidOn({ payments: order.payments.filter((payment) => payment.method === "Cash") });

async function createOrder(request, user) {
  const input = advanceOrderSchema.parse(await body(request));
  const order = await transaction(async (tx, settings) => {
    const [existing] = await tx`select * from pos.advance_orders where request_id = ${input.requestId}`;
    if (existing) {
      if (existing.createdBy.userId !== String(user._id)) fail(409, "This request was already used for a different order");
      return existing;
    }
    checkDetails(input, settings);
    const { products, categories } = await menuFor(tx, input.items);
    let items, totals;
    try {
      const { today, happy } = priceMoment(settings.happyHour, pricedTime(input.pricedAt));
      items = withCosts(buildSaleItems(input.items, products, categories, today, happy), input.items, products);
      totals = calculateTotals(items, input.discount, settings, null, 0, chargeFor(settings, input.orderType, items, input.skipCharge));
    } catch (error) {
      fail(400, error.message);
    }
    if (input.shownTotal !== undefined && cents(input.shownTotal) !== cents(totals.total)) pricesChanged();
    if (input.advance && cents(input.advance.amount) > cents(totals.total)) fail(400, "The advance is more than the order total");
    const [{ next }] = await tx`select coalesce(max(order_number), 0) + 1 as next from pos.advance_orders`;
    const { loyaltyDiscount: _none, ...amounts } = totals;
    const payments = input.advance
      ? [await takeAdvance({ tx, settings, input: { ...input.advance, requestId: input.requestId }, user, orderNumber: next })]
      : [];
    const [created] = await tx`insert into pos.advance_orders ${tx(defined({
      orderNumber: next,
      requestId: input.requestId,
      dueAt: new Date(input.dueAt),
      customer: input.customer,
      orderType: input.orderType,
      note: input.note,
      items,
      ...amounts,
      payments,
      createdBy: { userId: String(user._id), name: user.name },
    }))} returning *`;
    return created;
  });
  return ok(publicOrder(order), "Order saved", 201);
}

// Items keep the price agreed when the order was taken.
async function updateOrder({ tx, settings, order, input }) {
  checkDetails(input, settings, order);
  if (input.quantities.length !== order.items.length) fail(409, "This order changed since you opened it. Open it again");
  const items = order.items.flatMap((item, i) => {
    const quantity = input.quantities[i];
    return quantity ? [{ ...item, quantity, lineTotal: money((cents(item.unitPrice) + cents(item.addonTotal || 0)) * quantity) }] : [];
  });
  if (!items.length) fail(400, "Keep at least one item, or cancel the order");
  const subtotal = items.reduce((sum, item) => sum + cents(item.lineTotal), 0);
  const { type, value, reason } = order.discount;
  // The agreed charge stays, unless the order now leaves another way.
  const charge = (input.orderType ?? null) === (order.orderType ?? null) ? chargeOn(order.charge, items) : chargeFor(settings, input.orderType, items);
  const { loyaltyDiscount: _none, ...totals } = calculateTotals(
    items,
    defined({ type, value: type === "fixed" ? Math.min(value, money(subtotal)) : value, reason }),
    { gstEnabled: order.tax.enabled, taxRate: order.tax.rate },
    null, 0, charge,
  );
  if (cents(totals.total) < cents(paidOn(order))) fail(400, "The customer has already paid more than the new total. Cancel this order and take a new one");
  return { order: await save(tx, order, { items, ...totals, charge, dueAt: new Date(input.dueAt), customer: input.customer, orderType: input.orderType ?? null, note: input.note }) };
}

async function payAdvance({ tx, settings, order, input, user }) {
  if (cents(input.amount) > cents(balanceOf(order))) fail(400, "This is more than is left to pay");
  const payment = await takeAdvance({ tx, settings, input, user, orderNumber: order.orderNumber });
  return { order: await save(tx, order, { payments: [...order.payments, payment] }) };
}

async function billOrder({ tx, settings, order, input, user }) {
  const day = await openDay(tx);
  const balance = balanceOf(order), advance = paidOn(order);
  if (cents(input.balance) !== cents(balance)) fail(409, "This order changed since you opened it. Open it again");
  let paid = { payments: [] };
  try {
    if (balance || !advance) paid = normalizePayment({ ...input, paymentMethod: input.paymentMethod || (balance ? undefined : "Cash") }, balance, settings.paymentMethods);
  } catch (error) {
    fail(400, error.message);
  }
  // One row for each method, the advance and the balance together.
  const byMethod = new Map();
  for (const { method, amount } of [...order.payments, ...paid.payments]) byMethod.set(method, (byMethod.get(method) || 0) + cents(amount));
  const payments = [...byMethod].map(([method, amount]) => ({ method, amount: money(amount) }));
  const cash = cashPaid(order);
  if (cash) await drawer(tx, day, user, { type: "OUT", category: "Advance used", amount: cash, requestId: newId(), orderNumber: order.orderNumber });
  const customer = await saveCustomer(tx, order.customer);
  const sale = await createSale({
    tx, settings, day, actor: user, cashier: user, customer,
    items: order.items,
    totals: { subtotal: order.subtotal, discount: order.discount, tax: order.tax, loyaltyDiscount: 0, ...(order.charge ? { charge: order.charge } : {}), total: order.total },
    payment: { ...paid, payments, paymentMethod: payments.length > 1 ? "Split" : payments[0].method },
    fields: {
      requestId: order.requestId,
      requestFingerprint: "advance-order",
      orderType: order.orderType,
      advance: { orderId: order._id, number: order.orderNumber, amount: advance },
    },
  });
  return { order: await save(tx, order, { status: "COMPLETED", saleId: sale._id }), sale };
}

async function cancelOrder({ tx, order, input, user }) {
  const cash = cashPaid(order), paid = paidOn(order);
  // Keeping someone's money is as serious as giving it back.
  if (paid) allow(user, "sales.refund", "Your role cannot cancel an order that has an advance");
  if (cash && !input.keepAdvance)
    await drawer(tx, await openDay(tx), user, { type: "OUT", category: "Advance returned", amount: cash, requestId: newId(), orderNumber: order.orderNumber });
  return { order: await save(tx, order, { status: "CANCELLED", cancelReason: input.reason, advanceKept: paid ? input.keepAdvance : null }) };
}
