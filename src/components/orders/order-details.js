import { useId, useRef, useState } from "react";
import Link from "next/link";
import { Ban, CalendarClock, LoaderCircle, Minus, Pencil, Phone, Plus, Printer, Wallet } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/modal";
import CustomerPicker from "@/components/pos/customer-picker";
import CheckoutPayment, { rememberPaymentMethod, usePaymentDraft } from "@/components/pos/checkout-payment";
import { DueFields, OrderTypePills, dueAt, dueFields } from "@/components/pos/advance-order-modal";
import { OrderSlipModal } from "@/components/sales/receipt";
import { saleDate, saleDay } from "@/components/sales/history-utils";
import { Notice } from "@/components/ui/shared";
import { alert, badge, btn, control, cx, label, modalBody, modalFooter, pill, textarea } from "@/components/ui/kit";
import { useData } from "@/hooks/useData";
import { dueGroup } from "@/lib/advance-orders";
import { cents, money } from "@/lib/calculations";
import { api, formatCurrency, formatPhone } from "@/lib/client";
import { comboLine } from "@/lib/combos";
import { paymentLabel, saleMethods } from "@/lib/payments";
import { can } from "@/lib/permissions";
import { businessSnapshot, orderTypesOf, settingsWithDefaults } from "@/lib/settings-config";
import { customerSchema } from "@/lib/validation";

const box = "rounded-card border border-line bg-surface";
const lineName = (item) => `${item.productName}${item.variant ? ` (${item.variant.name})` : ""}`;
const wanted = (order) => {
  const group = dueGroup(order);
  return `${["Today", "Tomorrow"].includes(group) ? group : saleDay(order.dueAt)}, ${saleDate(order.dueAt, true)}`;
};

export default function OrderDetails({ id, user, settings, onChanged, onBilled }) {
  const result = useData(`/advance-orders/${id}`);
  const [step, setStep] = useState("");
  const order = result.data;
  if (!order) return <div className="p-5"><Notice loading={result.loading} error={result.error} retry={result.refresh} /></div>;
  const open = order.status === "OPEN", late = open && dueGroup(order) === "Late";
  const close = () => setStep("");
  const changed = () => {
    setStep("");
    result.refresh();
    onChanged();
  };
  const props = { order, settings, onDone: changed, onClose: close };
  const mayCancel = !order.paid || can(user, "sales.refund");
  return (
    <div className="order-details flex min-h-full flex-col">
      <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
        <section className={cx("rounded-card p-4", late ? "bg-warning-soft" : open ? "bg-brand-soft" : "bg-surface-2")}>
          <div className="flex items-start justify-between gap-3">
            <p className="text-[13px] font-medium text-fg-2">Order #{order.orderNumber}</p>
            <span className={badge(open ? (late ? "warning" : "info") : order.status === "COMPLETED" ? "success" : "danger")}>{open ? (late ? "Late" : "Waiting") : order.status === "COMPLETED" ? "Billed" : "Cancelled"}</span>
          </div>
          <p className="mt-1 flex items-center gap-2 font-display text-[22px] font-semibold leading-tight"><CalendarClock size={20} className="shrink-0" aria-hidden="true" />{wanted(order)}</p>
          {order.orderType && <p className="mt-1 text-[14px] font-medium">{order.orderType}</p>}
          {order.note && <p className="mt-3 whitespace-pre-line rounded-control bg-surface/70 px-3 py-2 text-[14px] wrap-anywhere">{order.note}</p>}
          {order.cancelReason && (
            <p className="mt-3 rounded-control bg-surface/70 px-3 py-2 text-[14px] wrap-anywhere">
              <b>Reason:</b> {order.cancelReason}
              {order.paid > 0 && <span className="block text-fg-2">{formatCurrency(order.paid)} advance was {order.advanceKept ? "kept" : "given back"}.</span>}
            </p>
          )}
        </section>
        <section className={cx(box, "flex items-center justify-between gap-3 px-4 py-3")}>
          <div className="min-w-0"><small className="block text-[12px] text-fg-2">Customer</small><b className="block truncate text-[15px] font-semibold">{order.customer.name}</b></div>
          <a href={`tel:${order.customer.phone}`} className={cx(btn("secondary"), "shrink-0")}><Phone size={16} aria-hidden="true" />{formatPhone(order.customer.phone)}</a>
        </section>
        <section className={box} aria-label="Items">
          <ul className="m-0 list-none divide-y divide-line-soft p-0">
            {order.items.map((item, i) => (
              <li key={i} className="flex gap-3 px-4 py-3 text-[14px]">
                <span className="grid h-7 min-w-7 shrink-0 place-items-center rounded-lg bg-brand-soft px-1.5 text-[13px] font-bold tabular-nums text-brand-ink">{item.quantity}×</span>
                <div className="min-w-0 flex-1 wrap-anywhere">
                  <strong className="block font-semibold">{lineName(item)}</strong>
                  {item.combo?.length > 0 && <p className="text-[12.5px] text-fg-2">{item.combo.map(comboLine).join(", ")}</p>}
                  {item.addons.map((addon, n) => <p key={n} className="text-[12.5px] text-fg-2">+ {addon.name}</p>)}
                  {item.note && <p className="text-[12.5px] italic text-fg-2">“{item.note}”</p>}
                </div>
                <strong className="tabular-nums">{formatCurrency(item.lineTotal)}</strong>
              </li>
            ))}
          </ul>
          <dl className="m-0 flex flex-col gap-1.5 border-t border-line-soft bg-surface-2/60 px-4 py-3 text-[14px] text-fg-2 [&>div]:flex [&>div]:justify-between [&_dd]:m-0 [&_dd]:tabular-nums">
            {order.discount?.amount > 0 && <div><dt>Discount</dt><dd>−{formatCurrency(order.discount.amount)}</dd></div>}
            {order.charge && <div><dt>{order.charge.label}</dt><dd>{formatCurrency(order.charge.amount)}</dd></div>}
            {order.tax?.enabled && <div><dt>GST ({order.tax.rate}%)</dt><dd>{formatCurrency(order.tax.amount)}</dd></div>}
            <div className="text-[16px] font-bold text-fg"><dt>Total</dt><dd>{formatCurrency(order.total)}</dd></div>
            {order.payments.map((payment) => (
              <div key={payment.requestId}><dt>Advance by {paymentLabel(payment.method)}, {saleDay(payment.at)}</dt><dd>−{formatCurrency(payment.amount)}</dd></div>
            ))}
            {open && <div className="order-balance text-[16px] font-bold text-fg"><dt>Left to pay</dt><dd>{formatCurrency(order.balance)}</dd></div>}
          </dl>
        </section>
        {order.invoiceNumber && <p className="text-[14px] text-fg-2">Bill <Link className="font-semibold text-brand-fg" href="/sales">{order.invoiceNumber}</Link></p>}
        <p className="text-[12.5px] text-fg-2">Taken by {order.createdBy.name}, {saleDay(order.createdAt)}, {saleDate(order.createdAt, true)}</p>
        <div className="flex flex-wrap gap-2.5">
          <button type="button" className={btn("secondary")} onClick={() => setStep("slip")}><Printer size={16} aria-hidden="true" />Print slip</button>
          {open && <button type="button" className={btn("secondary")} onClick={() => setStep("edit")}><Pencil size={16} aria-hidden="true" />Edit</button>}
          {open && order.balance > 0 && <button type="button" className={btn("secondary")} onClick={() => setStep("pay")}><Wallet size={16} aria-hidden="true" />Take advance</button>}
          {open && mayCancel && <button type="button" className={btn("dangerText")} onClick={() => setStep("cancel")}><Ban size={16} aria-hidden="true" />Cancel order</button>}
        </div>
        {open && !mayCancel && <p className="text-[13px] text-fg-2">An advance was paid, so only someone who can refund bills can cancel this order.</p>}
      </div>
      {open && (
        <footer className="sticky bottom-0 border-t border-line-soft bg-surface p-4 pb-[max(16px,env(safe-area-inset-bottom))]">
          <button type="button" className={cx(btn("primary", "lg"), "w-full")} onClick={() => setStep("bill")}>{order.balance ? `Collect ${formatCurrency(order.balance)} and bill` : "Make the bill"}</button>
        </footer>
      )}
      {step === "slip" && <OrderSlipModal order={order} business={businessSnapshot(settingsWithDefaults(settings))} onClose={close} />}
      {step === "edit" && <EditOrder {...props} />}
      {step === "pay" && <TakeAdvance {...props} />}
      {step === "bill" && <BillOrder {...props} onBilled={(sale) => { onChanged(); onBilled(sale); }} />}
      {step === "cancel" && <CancelOrder {...props} />}
    </div>
  );
}

// Sends one change to an order; the button waits and errors stay in the form.
function useAction(order) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function run(body, done) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      done(await api(`/advance-orders/${order._id}`, { method: "PATCH", body }));
    } catch (problem) {
      setError(problem.message);
      setPending(false);
    }
  }
  return { pending, error, setError, run };
}
function Step({ title, description, action, confirm, tone = "primary", disabled, onSubmit, onClose, children, wide }) {
  const formId = useId();
  return (
    <Modal title={title} description={description} closable={!action.pending} onClose={onClose} className={wide}>
      <form id={formId} noValidate onSubmit={(event) => { event.preventDefault(); if (!disabled) onSubmit(); }}>
        <fieldset disabled={action.pending} className={cx(modalBody, "m-0 min-w-0 border-0")}>
          {children}
          {action.error && <p className={alert("danger")} role="alert">{action.error}</p>}
        </fieldset>
      </form>
      <footer className={modalFooter}>
        <button type="button" className={btn("secondary")} disabled={action.pending} onClick={onClose}>Back</button>
        <button type="submit" form={formId} className={btn(tone)} disabled={action.pending || disabled}>
          {action.pending && <LoaderCircle size={17} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          {action.pending ? "Saving…" : confirm}
        </button>
      </footer>
    </Modal>
  );
}

function EditOrder({ order, settings, onDone, onClose }) {
  const action = useAction(order);
  const [due, setDue] = useState(() => dueFields(order.dueAt));
  const [customer, setCustomer] = useState(order.customer);
  const [orderType, setOrderType] = useState(order.orderType || "");
  const [note, setNote] = useState(order.note || "");
  const [quantities, setQuantities] = useState(() => order.items.map((item) => item.quantity));
  const types = [...new Set([...orderTypesOf(settings), ...(order.orderType ? [order.orderType] : [])])];
  const set = (line, quantity) => setQuantities((now) => now.map((value, i) => (i === line ? quantity : value)));
  function save() {
    const parsed = customerSchema.safeParse(customer), when = dueAt(due.date, due.time);
    if (!parsed.success) return action.setError(parsed.error.issues[0].message);
    if (!when) return action.setError("Choose the date and time");
    const before = dueFields(order.dueAt), same = before.date === due.date && before.time === due.time;
    if (!same && when < new Date()) return action.setError("Choose a time that is still to come");
    action.run({
      action: "update",
      dueAt: same ? order.dueAt : when.toISOString(),
      customer: { name: parsed.data.name, phone: parsed.data.phone },
      ...(orderType ? { orderType } : {}),
      note,
      quantities,
    }, () => { toast.success("Order saved"); onDone(); });
  }
  const step = "grid size-11 place-items-center text-fg hover:enabled:bg-surface-3 disabled:text-disabled";
  return (
    <Step title="Edit order" description={`Order #${order.orderNumber}. Items keep the price agreed.`} action={action} confirm="Save" disabled={!quantities.some(Boolean)} onSubmit={save} onClose={onClose}>
      <DueFields due={due} setDue={setDue} />
      <CustomerPicker customer={customer} setCustomer={setCustomer} required />
      {types.length > 0 && <OrderTypePills types={types} value={orderType} onChange={setOrderType} />}
      <ul className="m-0 flex list-none flex-col divide-y divide-line-soft rounded-card border border-line p-0">
        {order.items.map((item, i) => (
          <li key={i} className="flex items-center gap-3 px-3.5 py-2.5">
            <span className={cx("min-w-0 flex-1 text-[14.5px] font-semibold wrap-anywhere", !quantities[i] && "text-fg-3 line-through")}>{lineName(item)}</span>
            <span className="flex shrink-0 items-center overflow-hidden rounded-control border border-line">
              <button type="button" className={step} aria-label={`One fewer ${item.productName}`} disabled={!quantities[i]} onClick={() => set(i, quantities[i] - 1)}><Minus size={16} /></button>
              <output className="w-9 text-center text-[16px] font-semibold tabular-nums">{quantities[i]}</output>
              <button type="button" className={step} aria-label={`One more ${item.productName}`} disabled={quantities[i] >= 999} onClick={() => set(i, quantities[i] + 1)}><Plus size={16} /></button>
            </span>
          </li>
        ))}
      </ul>
      <label className={label}>Note<textarea className={textarea} maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} /></label>
    </Step>
  );
}

function TakeAdvance({ order, settings, onDone, onClose }) {
  const action = useAction(order);
  const methods = saleMethods.filter((method) => settings.paymentMethods.includes(method));
  const [method, setMethod] = useState(methods[0] || "");
  const [value, setValue] = useState("");
  const attempt = useRef(null);
  const amount = Number(value) || 0;
  function save() {
    if (amount > order.balance) return action.setError("This is more than is left to pay");
    // The same payment sent again after a lost reply is recorded once.
    const key = `${method}:${amount}`;
    if (attempt.current?.key !== key) attempt.current = { key, requestId: crypto.randomUUID() };
    action.run({ action: "pay", requestId: attempt.current.requestId, method, amount }, () => { toast.success(`${formatCurrency(amount)} advance recorded`); onDone(); });
  }
  return (
    <Step title="Take advance" description={`${formatCurrency(order.balance)} left to pay`} action={action} confirm={amount > 0 ? `Record ${formatCurrency(amount)}` : "Record"} disabled={!(amount > 0) || !method} onSubmit={save} onClose={onClose}>
      <label className={label}>Amount<input className={control} type="number" inputMode="decimal" min="0" max={order.balance} step="0.01" autoFocus value={value} onChange={(event) => setValue(event.target.value)} /></label>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Paid by">
        {methods.map((option) => <button key={option} type="button" className={pill} aria-pressed={method === option} onClick={() => setMethod(option)}>{paymentLabel(option)}</button>)}
      </div>
      <p className="text-[13px] text-fg-2">Left after this: <b className="text-fg tabular-nums">{formatCurrency(money(Math.max(0, cents(order.balance) - cents(amount))))}</b></p>
    </Step>
  );
}

function BillOrder({ order, settings, onBilled, onClose }) {
  const action = useAction(order);
  const checkout = settingsWithDefaults(settings).checkout;
  const draft = usePaymentDraft(order.balance, settings.paymentMethods, { ...checkout, upiId: settings.upiId, businessName: settings.businessName });
  function save() {
    if (order.balance) rememberPaymentMethod(draft.payload.paymentMethod);
    action.run({ action: "bill", balance: order.balance, ...(order.balance ? draft.payload : {}) }, ({ sale }) => onBilled(sale));
  }
  return (
    <Step title="Bill this order" description={`Order #${order.orderNumber} · ${order.customer.name}`} action={action} confirm={order.balance ? `Complete sale · ${formatCurrency(order.balance)}` : "Complete sale"} disabled={order.balance > 0 && !draft.payload} onSubmit={save} onClose={onClose}>
      <div className="rounded-card bg-surface-2 px-4 py-3">
        <p className="text-[13px] text-fg-2">{order.balance ? "Left to pay" : "Already paid"}</p>
        <strong className="block font-display text-[32px] font-bold leading-tight tabular-nums">{formatCurrency(order.balance || order.total)}</strong>
        {order.paid > 0 && order.balance > 0 && <p className="text-[13px] text-fg-2">{formatCurrency(order.total)} total, {formatCurrency(order.paid)} paid in advance</p>}
      </div>
      {order.balance > 0 && <CheckoutPayment draft={draft} total={order.balance} />}
    </Step>
  );
}

function CancelOrder({ order, onDone, onClose }) {
  const action = useAction(order);
  const [reason, setReason] = useState("");
  const [keep, setKeep] = useState(false);
  const byMethod = Object.entries(order.payments.reduce((sums, { method, amount }) => ({ ...sums, [method]: (sums[method] || 0) + cents(amount) }), {}));
  const save = () => action.run({ action: "cancel", reason: reason.trim(), keepAdvance: Boolean(order.paid) && keep }, () => {
    toast.success("Order cancelled", { description: order.paid && !keep ? `Give back ${byMethod.map(([method, amount]) => `${formatCurrency(money(amount))} (${paymentLabel(method)})`).join(" and ")}` : undefined });
    onDone();
  });
  return (
    <Step title="Cancel order" description={`Order #${order.orderNumber} · ${order.customer.name}`} action={action} tone="danger" confirm={order.paid && !keep ? `Cancel and give back ${formatCurrency(order.paid)}` : "Cancel order"} disabled={!reason.trim()} onSubmit={save} onClose={onClose}>
      {order.paid > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-[14px] font-semibold">{formatCurrency(order.paid)} was paid in advance</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="The advance">
            <button type="button" className={pill} aria-pressed={!keep} onClick={() => setKeep(false)}>Give it back</button>
            <button type="button" className={pill} aria-pressed={keep} onClick={() => setKeep(true)}>Keep it</button>
          </div>
          {keep && <p className="text-[13px] text-fg-2">The money stays with the shop. It is not counted as a sale in Reports.</p>}
        </div>
      )}
      <label className={label}>Reason<textarea className={textarea} maxLength={300} placeholder="Why was it cancelled?" value={reason} onChange={(event) => setReason(event.target.value)} /></label>
    </Step>
  );
}
