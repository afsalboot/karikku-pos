import { useRef, useState } from "react";
import { Minus, Plus, Undo2 } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/modal";
import { api, formatCurrency } from "@/lib/client";
import { refundPayments, refundTotals } from "@/lib/partial-refund";
import { paymentLabel, salePayments } from "@/lib/payments";
import { undoneMessage } from "@/lib/loyalty-reversal";
import { alert, btn, cx, label as fieldLabel, modalBody, modalFooter, pill, textarea } from "@/components/ui/kit";

const reasons = ["Wrong item served", "Quality problem", "Customer changed mind", "Charged twice"];
const methodNames = (rows) => rows.map((row) => `${formatCurrency(row.amount)} ${row.method === "Cash" ? "in cash" : `by ${paymentLabel(row.method)}`}`).join(" and ");

// Some items of a paid bill come back. The rest of the bill stays as it was.
export default function ItemRefundModal({ sale, onWholeBill, onDone, onClose }) {
  const [picked, setPicked] = useState(() => sale.items.map(() => 0));
  const [reason, setReason] = useState("");
  const payments = salePayments(sale);
  const [method, setMethod] = useState(payments[0].method);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef(null);
  const items = picked.flatMap((quantity, line) => (quantity ? [{ line, quantity }] : []));
  const everything = sale.items.every((item, i) => picked[i] === item.quantity);
  let amount = 0, back = [];
  if (items.length && !everything) {
    amount = refundTotals(sale, items).amount;
    back = refundPayments(sale, amount, method).back;
  }
  const pick = (line, quantity) => setPicked((now) => now.map((value, i) => (i === line ? quantity : value)));
  async function submit(event) {
    event.preventDefault();
    if (pending || !items.length || everything || !reason.trim()) return;
    const body = { items, reason: reason.trim(), billTotal: sale.total, ...(payments.length > 1 ? { method } : {}) };
    // The same refund sent again after a lost reply is recorded once.
    const key = JSON.stringify(body);
    if (attempt.current?.key !== key) attempt.current = { key, requestId: crypto.randomUUID() };
    setPending(true);
    setError("");
    try {
      const updated = await api(`/sales/${sale._id}`, { method: "PATCH", body: { ...body, requestId: attempt.current.requestId } });
      const refund = updated.refunds.at(-1);
      toast.success(refund.amount ? `Give back ${methodNames(refund.payments)}` : "Items returned", { description: undoneMessage(refund.loyalty, formatCurrency) || undefined });
      onDone();
    } catch (problem) {
      setError(problem.message);
      setPending(false);
    }
  }
  const step = "grid size-11 place-items-center text-fg hover:enabled:bg-surface-3 disabled:text-disabled";
  return (
    <Modal title="Return items" description={`${sale.invoiceNumber} · ${formatCurrency(sale.total)}`} closable={!pending} onClose={onClose}>
      <form onSubmit={submit}>
        <fieldset disabled={pending} className={cx(modalBody, "m-0 min-w-0 border-0")}>
          <ul className="m-0 flex list-none flex-col divide-y divide-line-soft rounded-card border border-line p-0">
            {sale.items.map((item, i) => (
              <li key={i} className="flex items-center gap-3 px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <strong className="block text-[14.5px] font-semibold wrap-break-word">{item.productName}{item.variant && ` (${item.variant.name})`}</strong>
                  <small className="text-[12.5px] text-fg-2">{item.quantity} on the bill · {formatCurrency(item.unitPrice + (item.addonTotal || 0))} each</small>
                </div>
                <div className="flex shrink-0 items-center overflow-hidden rounded-control border border-line">
                  <button type="button" className={step} aria-label={`Return one fewer ${item.productName}`} disabled={!picked[i]} onClick={() => pick(i, picked[i] - 1)}><Minus size={16} /></button>
                  <output className="w-8 text-center text-[16px] font-semibold tabular-nums" aria-label={`${item.productName} returned`}>{picked[i]}</output>
                  <button type="button" className={step} aria-label={`Return one more ${item.productName}`} disabled={picked[i] >= item.quantity} onClick={() => pick(i, picked[i] + 1)}><Plus size={16} /></button>
                </div>
              </li>
            ))}
          </ul>
          {everything ? (
            <div className={cx(alert("warning"), "flex flex-wrap items-center gap-3")}>
              <span className="min-w-0 flex-1">That is everything on the bill. Refund the whole bill instead.</span>
              <button type="button" className={btn("secondary")} onClick={onWholeBill}>Refund whole bill</button>
            </div>
          ) : items.length > 0 && (
            <>
              {payments.length > 1 && (
                <div className="flex flex-col gap-2">
                  <span className="text-[13px] font-semibold">Give back by</span>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Give back by">
                    {payments.map((row) => (
                      <button key={row.method} type="button" className={pill} aria-pressed={method === row.method} onClick={() => setMethod(row.method)}>{paymentLabel(row.method)}</button>
                    ))}
                  </div>
                </div>
              )}
              <div className="rounded-card bg-warning-soft px-4 py-3 text-warning" aria-live="polite">
                <p className="text-[13px] font-semibold">Give back</p>
                <p className="refund-amount font-display text-[28px] font-bold leading-tight tabular-nums">{formatCurrency(amount)}</p>
                <p className="text-[13px]">{back.length > 1 ? `${methodNames(back)}. ` : back.length ? `${back[0].method === "Cash" ? "In cash" : `By ${paymentLabel(back[0].method)}`}. ` : ""}The bill becomes {formatCurrency(sale.total - amount)}.</p>
              </div>
            </>
          )}
          <div className="flex flex-wrap gap-2" role="group" aria-label="Common choices">
            {reasons.map((option) => <button key={option} type="button" className={pill} aria-pressed={reason === option} onClick={() => setReason(option)}>{option}</button>)}
          </div>
          <label className={fieldLabel}>
            Reason
            <textarea name="reason" className={textarea} required maxLength={300} placeholder="Why did these items come back?" value={reason} onChange={(event) => setReason(event.target.value)} />
          </label>
          {error && <p className={alert("danger")} role="alert">{error}</p>}
        </fieldset>
        <footer className={modalFooter}>
          <button type="button" className={btn("secondary")} disabled={pending} onClick={onClose}>Close</button>
          <button className={btn("danger")} disabled={pending || !items.length || everything || !reason.trim()}>
            <Undo2 size={17} aria-hidden="true" />
            {pending ? "Saving…" : amount ? `Give back ${formatCurrency(amount)}` : "Return items"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
