import { useId, useState } from "react";
import { Check, LoaderCircle, Printer, Wallet, X } from "lucide-react";
import Modal from "@/components/modal";
import { KitchenTicketModal } from "@/components/sales/receipt";
import CustomerPicker from "./customer-picker";
import PaymentModal from "./payment-modal";
import { useNow } from "@/hooks/useLive";
import { cents, money } from "@/lib/calculations";
import { api, formatCurrency } from "@/lib/client";
import { comboLine } from "@/lib/combos";
import { orderName } from "@/lib/counter-orders";
import { businessSnapshot, settingsWithDefaults } from "@/lib/settings-config";
import { customerSchema } from "@/lib/validation";
import { alert, badge, btn, control, cx, emptyState, emptyText, emptyTitle, iconBtn, label, modalBody, modalFooter, pill } from "@/components/ui/kit";

// Orders sent to the kitchen from New sale and paid later.

const ago = (minutes) => (minutes < 1 ? "Just now" : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ${minutes % 60} min ago`);
const itemName = (item) => `${item.productName}${item.variant ? ` (${item.variant.name})` : ""}`;
export const lateTicket = (order, settings) => ({
  invoiceNumber: order.tokenNumber ? "Not paid yet" : orderName(order),
  tokenNumber: order.tokenNumber, business: businessSnapshot(settingsWithDefaults(settings)), items: order.items, orderType: order.orderType, createdAt: order.createdAt, customer: order.customer, unsent: true,
});
// The same shape as the cart's lines, for the payment window and the customer's screen.
export const orderLines = (order) => order.items.map((item) => ({
  name: item.productName, variantName: item.variant?.name || "", quantity: item.quantity,
  comboNames: (item.combo || []).map(comboLine), addonNames: (item.addons || []).map((addon) => addon.name),
  unitTotal: money(cents(item.unitPrice) + cents(item.addonTotal || 0)),
}));

export function UnpaidOrder({ order, now, kitchen, onPay, onTicket, onCancel, children }) {
  const name = orderName(order);
  const state = order.collectedAt ? ["neutral", "Served"] : order.readyAt ? ["success", "Ready"] : kitchen.screen ? ["info", "Being made"] : null;
  return (
    <li className="unpaid-order rounded-card border border-line bg-surface p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <strong className="block truncate font-display text-[20px] font-semibold leading-tight">{name}</strong>
          <small className="block text-[12.5px] text-fg-2 wrap-anywhere">{[order.tokenNumber && order.customer?.name, order.orderType, ago(Math.max(0, Math.floor((now - Date.parse(order.createdAt)) / 60000))), `by ${order.createdBy.name}`].filter(Boolean).join(" · ")}</small>
        </div>
        {state && <span className={cx(badge(state[0]), "shrink-0")}>{state[1]}</span>}
      </div>
      <p className="mt-2 text-[13.5px] text-fg-2 wrap-anywhere">{order.items.map((item) => `${item.quantity} × ${itemName(item)}`).join(", ")}</p>
      {children}
      <div className="mt-3 flex items-center gap-2">
        <button type="button" className={cx(btn("primary"), "min-w-0 flex-1")} aria-label={`Take payment for ${name}, ${formatCurrency(order.total)}`} onClick={() => onPay(order)}>Take payment · {formatCurrency(order.total)}</button>
        {kitchen.ticket && <button type="button" className={iconBtn} aria-label={`Print kitchen ticket for ${name}`} title="Print kitchen ticket" onClick={() => onTicket(order)}><Printer size={18} aria-hidden="true" /></button>}
        <button type="button" className={cx(iconBtn, "hover:enabled:text-danger-ink")} aria-label={`Cancel ${name}`} title="Cancel this order" onClick={() => onCancel(order)}><X size={18} aria-hidden="true" /></button>
      </div>
    </li>
  );
}

export function UnpaidOrdersModal({ orders, clock, settings, onPay, onChanged, onClose }) {
  const now = useNow() + clock;
  const { kitchen } = settingsWithDefaults(settings);
  const [cancelling, setCancelling] = useState(null);
  const [ticket, setTicket] = useState(null);
  if (cancelling) return <CancelOrder order={cancelling} onClose={() => setCancelling(null)} onDone={() => { setCancelling(null); onChanged(); }} />;
  if (ticket) return <KitchenTicketModal sale={lateTicket(ticket, settings)} onClose={() => setTicket(null)} />;
  return (
    <Modal title="Not paid" description="Orders the kitchen already has. Take the payment when the customer is ready." onClose={onClose}>
      <div className={modalBody}>
        {orders.length ? (
          <ul className="unpaid-list m-0 flex list-none flex-col gap-3 p-0">
            {orders.map((order) => <UnpaidOrder key={order._id} order={order} now={now} kitchen={kitchen} onPay={onPay} onTicket={setTicket} onCancel={setCancelling} />)}
          </ul>
        ) : (
          <div className={emptyState}>
            <Wallet size={28} className="text-fg-3" aria-hidden="true" />
            <strong className={emptyTitle}>Everything is paid</strong>
            <p className={emptyText}>Orders sent to the kitchen before payment show here.</p>
          </div>
        )}
      </div>
    </Modal>
  );
}

const reasons = ["Customer left", "Customer changed their mind", "Wrong order"];
export function CancelOrder({ order, onDone, onClose }) {
  const formId = useId();
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function cancel(event) {
    event.preventDefault();
    if (pending || !reason.trim()) return;
    setPending(true);
    setError("");
    try {
      await api(`/counter-orders/${order._id}`, { method: "PATCH", body: { action: "cancel", reason: reason.trim() } });
      onDone();
    } catch (problem) {
      setError(problem.message);
      setPending(false);
    }
  }
  return (
    <Modal title={`Cancel ${orderName(order)}`} description={`${formatCurrency(order.total)}, not paid`} closable={!pending} onClose={onClose}>
      <form id={formId} noValidate onSubmit={cancel}>
        <fieldset disabled={pending} className={cx(modalBody, "m-0 min-w-0 border-0")}>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Common reasons">{reasons.map((text) => <button key={text} type="button" className={pill} aria-pressed={reason === text} onClick={() => setReason(text)}>{text}</button>)}</div>
          <label className={label}>Reason<input className={control} maxLength={300} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
          <p className="text-[13px] text-fg-2">It leaves the kitchen screen, and no bill is made.</p>
          {error && <p className={alert("danger")} role="alert">{error}</p>}
        </fieldset>
      </form>
      <footer className={modalFooter}>
        <button type="button" className={btn("secondary")} disabled={pending} onClick={onClose}>Back</button>
        <button type="submit" form={formId} className={btn("danger")} disabled={pending || !reason.trim()}>{pending && <LoaderCircle size={17} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}Cancel order</button>
      </footer>
    </Modal>
  );
}

export function PayOrder({ order, settings, onStage, onPaid, onGone, onClose }) {
  const { checkout } = settingsWithDefaults(settings);
  const asked = checkout.customerPrompt !== "NEVER";
  const [customer, setCustomer] = useState(() => ({ name: "", phone: "", ...(asked ? order.customer : {}) }));
  const [requestId] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [lines] = useState(() => orderLines(order));
  async function pay(payment) {
    const named = asked && Boolean(customer.name.trim() || customer.phone.trim()), parsed = named ? customerSchema.safeParse({ name: customer.name, phone: customer.phone }) : null;
    if (parsed && !parsed.success) return setError(parsed.error.issues[0].message);
    setPending(true);
    setError("");
    try {
      onPaid(await api(`/counter-orders/${order._id}`, { method: "PATCH", body: { action: "pay", requestId, ...payment, ...(parsed ? { customer: parsed.data } : {}) } }));
    } catch (problem) {
      setError(problem.message);
      setPending(false);
      onGone();
    }
  }
  return (
    <PaymentModal
      title={`Payment for ${orderName(order)}`}
      backLabel="Back"
      cart={{ items: lines, calculateSubtotal: () => order.subtotal }}
      totals={{ loyaltyDiscount: 0, ...order }}
      methods={settings.paymentMethods}
      checkoutSettings={{ ...checkout, upiId: settings.upiId, businessName: settings.businessName }}
      loyaltyEnabled={settings.loyaltyEnabled && asked}
      customer={customer}
      setCustomer={setCustomer}
      customerField={asked && <CustomerPicker customer={customer} setCustomer={setCustomer} required={checkout.customerPrompt === "REQUIRED"} />}
      pending={pending}
      error={error}
      onPay={pay}
      onStage={onStage}
      onClose={onClose}
    />
  );
}

export function SentModal({ order, settings, onClose }) {
  const { kitchen } = settingsWithDefaults(settings);
  const [ticket, setTicket] = useState(false);
  if (ticket) return <KitchenTicketModal sale={lateTicket(order, settings)} onClose={() => setTicket(false)} />;
  return (
    <Modal title="Sent to the kitchen" onClose={onClose}>
      <div className={cx(modalBody, "items-center text-center")}>
        <span className="grid size-14 place-items-center rounded-full bg-brand-soft text-brand-ink" aria-hidden="true"><Check size={30} /></span>
        {order.tokenNumber ? (
          <p><span className="block text-[14px] text-fg-2">Tell the customer their token</span><strong className="sent-token block font-display text-[64px] font-bold leading-none tabular-nums">{order.tokenNumber}</strong></p>
        ) : <strong className="font-display text-[22px] font-semibold">{orderName(order)}</strong>}
        <p className="text-[15px]"><b className="tabular-nums">{formatCurrency(order.total)}</b> to pay later. Open <b>Orders</b>, or <b>Not paid</b> on New sale, to take the payment.</p>
      </div>
      <footer className={modalFooter}>
        {kitchen.ticket && <button type="button" className={btn("secondary")} onClick={() => setTicket(true)}><Printer size={17} aria-hidden="true" />Kitchen ticket</button>}
        <button type="button" className={btn("primary")} onClick={onClose}>New sale</button>
      </footer>
    </Modal>
  );
}
