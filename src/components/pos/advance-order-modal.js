import { useId, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import Modal from "@/components/modal";
import DateInput from "@/components/ui/date-input";
import CustomerPicker from "./customer-picker";
import { api, formatCurrency } from "@/lib/client";
import { businessDate } from "@/lib/dates";
import { customerSchema } from "@/lib/validation";
import { paymentLabel, saleMethods } from "@/lib/payments";
import { alert, btn, control, cx, label, modalBody, modalFooter, pill, textarea } from "@/components/ui/kit";

// India has no daylight saving, so shop time is always +05:30.
export const dueAt = (date, time) => (date && time ? new Date(`${date}T${time}:00+05:30`) : null);
export const dueFields = (value) => {
  const shop = new Date(new Date(value).getTime() + 330 * 60000).toISOString();
  return { date: shop.slice(0, 10), time: shop.slice(11, 16) };
};

export function DueFields({ due, setDue, required = true }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className={label}>
        Wanted on
        <DateInput type="date" aria-label="Order date" required={required} min={businessDate()} value={due.date} onChange={(event) => setDue({ ...due, date: event.target.value })} />
      </label>
      <label className={label}>
        At
        <input type="time" aria-label="Order time" className={control} required={required} value={due.time} onChange={(event) => setDue({ ...due, time: event.target.value })} />
      </label>
    </div>
  );
}
export function OrderTypePills({ types, value, onChange, disabled }) {
  return (
    <div className="flex gap-2 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Order type">
      {types.map((type) => (
        <button key={type} type="button" disabled={disabled} className={cx(pill, "shrink-0")} aria-pressed={value === type} onClick={() => onChange(type)}>
          {type}
        </button>
      ))}
    </div>
  );
}

// Turns the cart into an order for later: when, for whom and what they pay now.
export default function AdvanceOrderModal({ bill, total, count, methods, orderTypes, orderType, setOrderType, customer, setCustomer, onSaved, onError, onClose }) {
  const formId = useId();
  const [due, setDue] = useState({ date: "", time: "" });
  const [note, setNote] = useState("");
  const [paid, setPaid] = useState("");
  const enabled = saleMethods.filter((method) => methods.includes(method));
  const [method, setMethod] = useState(enabled[0] || "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef(null);
  const advance = Number(paid) || 0;
  async function save(event) {
    event.preventDefault();
    if (pending) return;
    const parsed = customerSchema.safeParse(customer), when = dueAt(due.date, due.time);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (!when || when < new Date()) return setError("Choose a time that is still to come");
    if (advance > total) return setError("The advance is more than the order total");
    const { requestId: _request, ...details } = bill;
    const body = {
      ...details,
      dueAt: when.toISOString(),
      customer: { name: parsed.data.name, phone: parsed.data.phone },
      note,
      ...(advance > 0 ? { advance: { method, amount: advance } } : {}),
    };
    // Sending the same order again after a lost reply must not save it twice.
    const key = JSON.stringify({ ...body, pricedAt: null });
    if (attempt.current?.key !== key) attempt.current = { key, requestId: crypto.randomUUID() };
    setPending(true);
    setError("");
    try {
      onSaved(await api("/advance-orders", { method: "POST", body: { ...body, requestId: attempt.current.requestId } }));
    } catch (problem) {
      setError(problem.message);
      setPending(false);
      onError(problem);
    }
  }
  return (
    <Modal title="Order for later" description={`${count} ${count === 1 ? "item" : "items"} · ${formatCurrency(total)}`} closable={!pending} onClose={onClose}>
      <form id={formId} onSubmit={save}>
        <fieldset disabled={pending} className={cx(modalBody, "m-0 min-w-0 border-0")}>
          <DueFields due={due} setDue={setDue} />
          <CustomerPicker customer={customer} setCustomer={setCustomer} required />
          {orderTypes.length > 0 && <OrderTypePills types={orderTypes} value={orderType} onChange={setOrderType} />}
          <label className={label}>
            Note
            <textarea className={textarea} maxLength={500} placeholder="Like the delivery address or how to pack it" value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          <div className="flex flex-col gap-2.5">
            <label className={label}>
              Advance paid now
              <input className={control} type="number" inputMode="decimal" min="0" max={total} step="0.01" placeholder="0" value={paid} onChange={(event) => setPaid(event.target.value)} />
            </label>
            {advance > 0 && (
              <>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Advance paid by">
                  {enabled.map((option) => (
                    <button key={option} type="button" className={pill} aria-pressed={method === option} onClick={() => setMethod(option)}>
                      {paymentLabel(option)}
                    </button>
                  ))}
                </div>
                <p className="text-[13px] text-fg-2">Left to pay: <b className="text-fg tabular-nums">{formatCurrency(Math.max(0, total - advance))}</b></p>
              </>
            )}
          </div>
          {error && <p className={alert("danger")} role="alert">{error}</p>}
        </fieldset>
      </form>
      <footer className={modalFooter}>
        <button type="button" className={btn("secondary")} disabled={pending} onClick={onClose}>Back to cart</button>
        <button type="submit" form={formId} className={btn("primary")} disabled={pending}>
          {pending && <LoaderCircle size={17} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {pending ? "Saving…" : "Save order"}
        </button>
      </footer>
    </Modal>
  );
}
