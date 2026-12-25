import { newId } from "../lib/db.js";
import { fail } from "../lib/auth.js";
import { itemRefundSchema } from "../lib/validation.js";
import { cents } from "../lib/calculations.js";
import { refundPayments, refundTotals } from "../lib/partial-refund.js";
import { reduceLoyaltyForSale } from "./loyalty.js";
import { transaction } from "./settings.js";

// Takes returned items off a paid bill and gives their money back.
export async function refundItems(recordId, input, user) {
  const { requestId, items, reason, method, billTotal } = itemRefundSchema.parse(input);
  return transaction(async (tx, settings) => {
    const [sale] = await tx`select * from pos.sales where _id = ${recordId} for update`;
    if (!sale) fail(404, "Sale not found");
    // The same refund sent twice after a lost reply.
    if (sale.refunds?.some((refund) => refund.requestId === requestId)) return sale;
    if (sale.status !== "COMPLETED") fail(409, "Only completed sales can be cancelled or refunded");
    if (cents(sale.total) !== cents(billTotal)) fail(409, "This bill changed since you opened it. Open it again");
    const [day] = await tx`select _id from pos.day_sessions where status = 'OPEN'`;
    if (!day) fail(409, "Open a business day to record this payment reversal");
    let result, money;
    try {
      result = refundTotals(sale, items);
      money = refundPayments(sale, result.amount, method);
    } catch (error) {
      fail(400, error.message);
    }
    const loyalty = await reduceLoyaltyForSale({ sale, bill: result.bill, settings, actor: user, tx });
    const refund = {
      _id: newId(),
      requestId,
      at: new Date().toISOString(),
      amount: result.amount,
      payments: money.back,
      items: result.returned,
      reason,
      by: { userId: String(user._id), name: user.name },
      daySessionId: day._id,
      ...(loyalty ? { loyalty: loyalty.undone } : {}),
    };
    const [updated] = await tx`
      update pos.sales set ${tx({
        ...result.bill,
        payments: money.payments,
        paymentMethod: money.paymentMethod,
        refunds: [...(sale.refunds || []), refund],
        ...(loyalty ? { loyaltySummary: loyalty.summary } : {}),
      })} where _id = ${sale._id} returning *`;
    if (loyalty) await loyalty.updateTier();
    return updated;
  });
}
