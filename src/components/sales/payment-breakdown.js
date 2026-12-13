import { salePayments, paymentLabel } from "@/lib/payments";
import { formatCurrency } from "@/lib/client";
export default function PaymentBreakdown({ sale, showAmountPaid = false, compact = false }) {
  const payments = salePayments(sale);
  const isSplitPayment = sale.paymentMethod === "Split";
  const rowClass = compact
    ? "receipt-payment-row my-px flex justify-between gap-3 text-[10px] [&>:last-child]:whitespace-nowrap [&>:last-child]:text-right"
    : "receipt-payment-row flex justify-between gap-3 py-1 text-[13px] text-fg-2 [&>:last-child]:whitespace-nowrap [&>:last-child]:text-right [&>:last-child]:text-fg";
  return (
    <section className={compact ? "sale-payment-breakdown my-2.5" : "sale-payment-breakdown flex flex-col"}>
      <strong className={compact ? "receipt-section-heading mb-0.5 block text-[12px]" : "receipt-section-heading mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em] text-fg-3"}>PAYMENT</strong>
      {!isSplitPayment && (
        <div className={rowClass}>
          <span>Method</span>
          <strong>{paymentLabel(sale.paymentMethod)}</strong>
        </div>
      )}
      {isSplitPayment && payments.map((p) => (
        <div className={rowClass} key={p.method}>
          <span>{paymentLabel(p.method)}</span>
          <span>{formatCurrency(p.amount)}</span>
        </div>
      ))}
      {showAmountPaid && <div className={rowClass}><span>Amount Paid</span><span>{formatCurrency(payments.reduce((sum, payment) => sum + payment.amount, 0))}</span></div>}
      {sale.cashReceived !== undefined && (
        <>
          <div className={rowClass}>
            <span>Cash Received</span>
            <span>{formatCurrency(sale.cashReceived)}</span>
          </div>
          <div className={rowClass}>
            <span>Change</span>
            <span>{formatCurrency(sale.changeGiven)}</span>
          </div>
        </>
      )}
    </section>
  );
}
