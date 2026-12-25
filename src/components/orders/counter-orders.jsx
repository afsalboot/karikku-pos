import { useState } from "react";
import { Check, HandPlatter } from "lucide-react";
import { toast } from "sonner";
import { CancelOrder, PayOrder, UnpaidOrder, lateTicket } from "@/components/pos/unpaid-orders";
import { AutomaticReceiptPrint, KitchenTicketModal, ReceiptModal } from "@/components/sales/receipt";
import { alert, badge, btn } from "@/components/ui/kit";
import { useNow } from "@/hooks/useLive";
import { api } from "@/lib/client";
import { settingsWithDefaults } from "@/lib/settings-config";

const ago = (minutes) => (minutes < 1 ? "Just now" : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ${minutes % 60} min ago`);

// Orders taken at the counter that are not finished: still to be paid, or paid
// and still being made (known only while the kitchen screen is on).
export default function CounterOrders({ unpaid, making, clock, settings, refresh }) {
  const now = useNow() + clock, { kitchen, checkout } = settingsWithDefaults(settings);
  const [step, setStep] = useState(null);
  const [sale, setSale] = useState(null);
  const [busy, setBusy] = useState({});
  const [error, setError] = useState("");
  const close = () => setStep(null);
  async function mark(order, state) {
    setBusy((old) => ({ ...old, [order._id]: true }));
    setError("");
    try { await api(`/kitchen/${order._id}`, { method: "PATCH", body: { state } }); } catch (problem) { setError(problem.message); }
    await refresh();
    setBusy((old) => ({ ...old, [order._id]: false }));
  }
  const steps = (order, name) => kitchen.screen && !order.collectedAt && (
    <div className="mt-3 flex gap-2">
      {!order.readyAt && <button type="button" className={btn("soft", "sm")} aria-label={`${name} is ready`} disabled={busy[order._id]} onClick={() => mark(order, "ready")}><Check size={16} aria-hidden="true" />Ready</button>}
      <button type="button" className={btn("soft", "sm")} aria-label={`${name} was served`} disabled={busy[order._id]} onClick={() => mark(order, "collected")}><HandPlatter size={16} aria-hidden="true" />Served</button>
    </div>
  );
  return (
    <>
      {error && <p className={alert("danger")} role="alert">{error}</p>}
      {unpaid.length + making.length > 0 && <ul className="counter-orders m-0 grid list-none items-start gap-4 p-0 [grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr))]">
        {unpaid.map((order) => (
          <UnpaidOrder key={order._id} order={order} now={now} kitchen={kitchen} onPay={() => setStep({ kind: "pay", order })} onTicket={() => setStep({ kind: "ticket", order })} onCancel={() => setStep({ kind: "cancel", order })}>
            {steps(order, order.tokenNumber ? `Token ${order.tokenNumber}` : "This order")}
          </UnpaidOrder>
        ))}
        {making.map((order) => {
          const name = order.token ? `Token ${order.token}` : order.invoiceNumber;
          return (
            <li key={order._id} className="paid-order rounded-card border border-line bg-surface p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <strong className="block truncate font-display text-[20px] font-semibold leading-tight">{name}</strong>
                  <small className="block text-[12.5px] text-fg-2 wrap-anywhere">{[order.customerName, order.orderType, ago(Math.max(0, Math.floor((now - Date.parse(order.createdAt)) / 60000)))].filter(Boolean).join(" · ")}</small>
                </div>
                <span className="flex shrink-0 gap-1.5"><span className={badge("success")}>Paid</span><span className={badge(order.readyAt ? "success" : "info")}>{order.readyAt ? "Ready" : "Being made"}</span></span>
              </div>
              <p className="mt-2 text-[13.5px] text-fg-2 wrap-anywhere">{order.items.map((item) => `${item.quantity} × ${item.name}${item.size ? ` (${item.size})` : ""}`).join(", ")}</p>
              {steps(order, name)}
            </li>
          );
        })}
      </ul>}
      {step?.kind === "cancel" && <CancelOrder order={step.order} onClose={close} onDone={() => { close(); toast.success("Order cancelled"); refresh(); }} />}
      {step?.kind === "ticket" && <KitchenTicketModal sale={lateTicket(step.order, settings)} onClose={close} />}
      {step?.kind === "pay" && <PayOrder key={step.order._id} order={step.order} settings={settings} onGone={refresh} onClose={close} onPaid={(paid) => {
        close();
        refresh();
        if (!checkout.showSuccess) toast.success("Sale completed successfully");
        if (checkout.showSuccess || checkout.autoPrint) setSale(paid);
      }} />}
      {sale && (checkout.showSuccess
        ? <ReceiptModal sale={sale} success doneLabel="Done" autoPrint={checkout.autoPrint} onClose={() => setSale(null)} />
        : <AutomaticReceiptPrint key={sale._id} sale={sale} receipt ticket={false} onDone={() => setSale(null)} />)}
    </>
  );
}
