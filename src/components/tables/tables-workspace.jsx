"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowRightLeft, Bell, BellOff, Check, ConciergeBell, HandPlatter, LoaderCircle, Minus, Pencil, Plus, Printer, QrCode, ReceiptText, Split, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/modal";
import CustomerPicker from "@/components/pos/customer-picker";
import CheckoutPayment, { rememberPaymentMethod, usePaymentDraft } from "@/components/pos/checkout-payment";
import { SplitPicker } from "@/components/pos/split-picker";
import { OrderTypePills } from "@/components/pos/advance-order-modal";
import { AutomaticReceiptPrint, KitchenTicketModal, ReceiptModal } from "@/components/sales/receipt";
import { Lost } from "@/components/screens/screen-bits";
import { EmptyState, ErrorBanner, Notice, PageHeading } from "@/components/ui/shared";
import { alert, badge, btn, checkbox, control, cx, iconBtn, label, modalBody, modalFooter, pageStack, pill } from "@/components/ui/kit";
import { useAuth } from "@/components/layout/app-shell";
import { useLive, useNow } from "@/hooks/useLive";
import { clearNotifications } from "@/hooks/usePush";
import { calculateTotals, cents, money } from "@/lib/calculations";
import { chargeFor } from "@/lib/charges";
import { api, formatCurrency } from "@/lib/client";
import { comboLine } from "@/lib/combos";
import { isAdmin } from "@/lib/permissions";
import { businessSnapshot, orderTypesOf, settingsWithDefaults, tablesOn } from "@/lib/settings-config";
import { mergeItems, ofQuantity, placeName, unpaid } from "@/lib/table-orders";
import { customerSchema } from "@/lib/validation";
import { useTableAlerts } from "./table-alerts";

const ago = (minutes) => (minutes < 1 ? "Just now" : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ${minutes % 60} min ago`);
const itemName = (item) => `${item.productName}${item.variant ? ` (${item.variant.name})` : ""}`;
// What the kitchen ticket prints: the order, under the table's name.
const ticketOf = (order, settings) => ({ invoiceNumber: order.tableName, business: businessSnapshot(settingsWithDefaults(settings)), items: order.items, createdAt: order.acceptedAt || order.createdAt, note: order.note, customer: order.customerName ? { name: order.customerName } : undefined, unsent: true });

export default function TablesWorkspace() {
  const { user, settings } = useAuth();
  if (tablesOn(settings)) return <Tables settings={settings} />;
  return (
    <div className={pageStack}>
      <PageHeading title="Tables" description="Orders customers send from the QR code on their table or from the menu book." />
      <section className="rounded-card border border-line bg-surface">
        <EmptyState icon={QrCode} message="Table ordering is off" description="An admin can turn it on in Settings, QR menu and tables.">
          {isAdmin(user) && <Link className={btn("primary")} href="/settings?section=tables">Open Settings</Link>}
        </EmptyState>
      </section>
    </div>
  );
}

function Tables({ settings }) {
  const live = useLive("/table-orders");
  const alerts = useTableAlerts();
  // This page shows them all, so the phone's list can be emptied.
  useEffect(() => { clearNotifications(); }, [alerts.waiting]);
  const now = useNow() + live.clock;
  const [busy, setBusy] = useState({});
  const [error, setError] = useState("");
  const [step, setStep] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [sale, setSale] = useState(null);
  const { kitchen, qrMenu: { payFirst } } = settingsWithDefaults(settings);
  const refresh = () => { alerts.refresh?.(); return live.refresh(); };
  const close = () => setStep(null);

  async function act(order, action) {
    setBusy((old) => ({ ...old, [order._id]: true }));
    setError("");
    try {
      const saved = await api(`/table-orders/${order._id}`, { method: "PATCH", body: { action } });
      if (action === "accept" && kitchen.ticket && kitchen.autoPrint) setTickets((list) => [...list, saved]);
    } catch (problem) {
      setError(problem.message);
    }
    await refresh();
    setBusy((old) => ({ ...old, [order._id]: false }));
  }
  async function answered(call) {
    setBusy((old) => ({ ...old, [call._id]: true }));
    setError("");
    try { await api(`/table-calls/${call._id}`, { method: "PATCH", body: {} }); } catch (problem) { setError(problem.message); }
    await refresh();
    setBusy((old) => ({ ...old, [call._id]: false }));
  }
  const tables = new Map();
  const group = (row) => tables.get(row.tableId) || tables.set(row.tableId, { id: row.tableId, name: row.tableName, orders: [], calls: [] }).get(row.tableId);
  for (const call of live.data?.calls || []) group(call).calls.push(call);
  for (const order of live.data?.orders || []) { const table = group(order); table.orders.push(order); table.name = placeName(order); }
  // Someone waiting for a person, then tables with something to accept.
  const urgency = ({ calls, orders }) => (calls.length ? 2 : orders.some((order) => order.status === "NEW") ? 1 : 0);
  const groups = [...tables.values()].sort((a, b) => urgency(b) - urgency(a));
  // A friend has paid their part: the same table's bill opens for the next one.
  function nextPerson() {
    const table = groups.find((one) => one.id === sale.splitTable), left = table?.orders.filter((order) => order.status === "ACCEPTED") || [];
    setSale(null);
    if (left.length) setStep({ kind: "bill", orders: left, waiting: table.orders.filter((order) => order.status === "NEW").length, split: true });
  }
  const { sound } = alerts;
  return (
    <div className={cx(pageStack, "tables-page")}>
      <PageHeading title="Tables" description="Orders and calls customers send from their table or the menu book.">
        {sound && <button type="button" className={btn("secondary")} aria-pressed={sound.on} onClick={sound.toggle}>{sound.on ? <Bell size={17} aria-hidden="true" /> : <BellOff size={17} aria-hidden="true" />}{sound.on ? "Sound on" : "Sound off"}</button>}
      </PageHeading>
      {live.data && <Lost show={Boolean(live.error)} className="self-start" />}
      {alerts.blocked && <p className={alert("warning")}>Notifications are off on this phone. To be told about new orders with the app closed, turn them on in Android’s Settings, Apps, Karikku POS.</p>}
      {error && <p className={alert("danger")} role="alert">{error}</p>}
      {!live.data && (live.error ? <ErrorBanner message={live.error} retry={live.refresh} /> : <Notice loading />)}
      {live.data && !groups.length && (
        <section className="rounded-card border border-line bg-surface"><EmptyState icon={HandPlatter} message="Nothing from the tables" description="New ones show here by themselves, with a sound." /></section>
      )}
      <div className="grid items-start gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr))]">
        {groups.map((table) => {
          const { id, name, orders, calls } = table;
          const accepted = orders.filter((order) => order.status === "ACCEPTED"), fresh = orders.filter((order) => order.status === "NEW").length, due = money(accepted.reduce((sum, order) => sum + cents(unpaid(order).total), 0));
          return (
            <section key={id} className={cx("table-card overflow-hidden rounded-card border-2 bg-surface", urgency(table) ? "border-accent" : "border-line")} aria-label={name}>
              <h2 className="flex items-center justify-between gap-3 border-b border-line-soft px-4 py-3">
                <span className="min-w-0 truncate font-display text-[22px] font-semibold">{name}</span>
                <span className="flex shrink-0 items-center gap-1.5">
                  {fresh > 0 && <span className={badge("warning")}>{fresh} new</span>}
                  {orders.length > 0 && live.data.tables.some((one) => one.id !== id) && <button type="button" className={cx(iconBtn, "-my-2 -mr-2")} aria-label={`Move or join ${name}`} title="Move or join" onClick={() => setStep({ kind: "move", table })}><ArrowRightLeft size={18} /></button>}
                </span>
              </h2>
              {calls.map((call) => (
                <p key={call._id} className="table-call flex items-center gap-2.5 border-b border-line-soft bg-accent/25 px-4 py-2.5 text-[15px] font-semibold">
                  {call.kind === "BILL" ? <ReceiptText size={19} className="shrink-0" aria-hidden="true" /> : <ConciergeBell size={19} className="shrink-0" aria-hidden="true" />}
                  <span className="min-w-0 flex-1">{call.kind === "BILL" ? "Wants the bill" : "Calling staff"}<small className="block text-[12.5px] font-normal text-fg-2">{ago(Math.max(0, Math.floor((now - Date.parse(call.createdAt)) / 60000)))}</small></span>
                  <button type="button" className={btn("primary", "sm")} disabled={busy[call._id]} onClick={() => answered(call)}><Check size={16} aria-hidden="true" />Done</button>
                </p>
              ))}
              <ul className="m-0 list-none divide-y divide-line-soft p-0">
                {orders.map((order) => <Order key={order._id} order={order} now={now} busy={busy[order._id]} ticket={kitchen.ticket} payFirst={payFirst} act={act} open={(kind) => setStep({ kind, order })} />)}
              </ul>
              {accepted.length > 0 && (
                <div className="border-t border-line-soft bg-surface-2/60 p-3.5">
                  <button type="button" className={cx(btn("primary", "lg"), "w-full")} onClick={() => setStep({ kind: "bill", orders: accepted, waiting: fresh })}>Bill {name} · {formatCurrency(due)}</button>
                </div>
              )}
            </section>
          );
        })}
      </div>
      {step?.kind === "decline" && <Decline order={step.order} onClose={close} onDone={() => { close(); refresh(); }} />}
      {step?.kind === "change" && <Change order={step.order} onClose={close} onDone={() => { close(); refresh(); }} />}
      {step?.kind === "ticket" && <KitchenTicketModal sale={ticketOf(step.order, settings)} onClose={close} />}
      {step?.kind === "move" && <Move table={step.table} tables={live.data?.tables || []} groups={groups} onClose={close} onDone={() => { close(); refresh(); }} />}
      {step?.kind === "bill" && <Bill orders={step.orders} waiting={step.waiting} startSplit={step.split} settings={settings} onClose={close} onBilled={(bill, more) => { close(); refresh(); setSale({ ...bill, ...(more ? { splitTable: step.orders[0].tableId } : {}) }); }} />}
      {tickets[0] && <AutomaticReceiptPrint key={tickets[0]._id} sale={ticketOf(tickets[0], settings)} receipt={false} ticket onDone={() => setTickets((list) => list.slice(1))} />}
      {sale && <ReceiptModal sale={sale} success doneLabel={sale.splitTable ? "Next person" : "Done"} onClose={nextPerson} />}
    </div>
  );
}

function Order({ order, now, busy, ticket, payFirst, act, open }) {
  const fresh = order.status === "NEW", paid = order.status === "BILLED", minutes = Math.max(0, Math.floor((now - Date.parse(fresh ? order.createdAt : order.acceptedAt)) / 60000));
  const state = fresh ? null : order.collectedAt ? ["neutral", "Served"] : order.readyAt ? ["success", "Ready"] : ["info", "Being made"];
  return (
    <li className={cx("table-order-row flex flex-col gap-2.5 px-4 py-3.5", fresh && "bg-warning-soft/40")}>
      <div className="flex items-center justify-between gap-3 text-[13px] text-fg-2">
        <span className="min-w-0 truncate">{order.customerName && <b className="text-fg">{order.customerName} · </b>}{ago(minutes)}</span>
        {state && <span className="flex shrink-0 gap-1.5">{payFirst && (paid || !order.collectedAt) && <span className={badge(paid ? "success" : "warning")}>{paid ? "Paid" : "Not paid"}</span>}<span className={badge(state[0])}>{state[1]}</span></span>}
      </div>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[14.5px]">
        {order.items.map((item, i) => (
          <li key={i} className="flex gap-2.5">
            <b className="tabular-nums">{item.quantity}×</b>
            <span className="min-w-0 flex-1 wrap-anywhere">
              {itemName(item)}
              {item.combo?.length > 0 && <span className="block text-[12.5px] text-fg-2">{item.combo.map(comboLine).join(", ")}</span>}
              {item.addons.map((addon, n) => <span key={n} className="block text-[12.5px] text-fg-2">+ {addon.name}</span>)}
              {item.note && <span className="block text-[13px] font-semibold text-warning">{item.note}</span>}
              {order.paid?.[i] > 0 && <span className="block text-[12.5px] font-semibold text-brand-fg">{order.paid[i] === item.quantity ? "Paid" : `${order.paid[i]} of ${item.quantity} paid`}</span>}
            </span>
            <span className="tabular-nums">{formatCurrency(item.lineTotal)}</span>
          </li>
        ))}
      </ul>
      {order.note && <p className="rounded-control bg-warning-soft px-3 py-2 text-[14px] font-medium text-warning wrap-anywhere">{order.note}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {fresh ? <>
          <button type="button" className={cx(btn("primary"), "flex-1")} disabled={busy} onClick={() => act(order, "accept")}><Check size={18} aria-hidden="true" />Accept · {formatCurrency(order.total)}</button>
          <button type="button" className={btn("dangerOutline")} disabled={busy} onClick={() => open("decline")}>Decline</button>
        </> : <>
          {!order.readyAt && <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => act(order, "ready")}><Check size={16} aria-hidden="true" />Ready</button>}
          {!order.collectedAt && (paid || !payFirst) && <button type="button" className={btn("soft", "sm")} disabled={busy} onClick={() => act(order, "served")}><HandPlatter size={16} aria-hidden="true" />Served</button>}
          <span className="ml-auto flex">
            {ticket && <button type="button" className={iconBtn} aria-label="Print kitchen ticket" title="Print kitchen ticket" onClick={() => open("ticket")}><Printer size={17} /></button>}
            {!paid && <button type="button" className={iconBtn} aria-label="Take items off" title="Take items off" disabled={busy} onClick={() => open("change")}><Pencil size={17} /></button>}
            {!order.paid && !paid && <button type="button" className={iconBtn} aria-label="Cancel this order" title="Cancel this order" disabled={busy} onClick={() => open("decline")}><X size={18} /></button>}
          </span>
          {payFirst && !paid && !order.collectedAt && <p className="w-full text-[13px] text-fg-2">Serve it after the bill is paid.</p>}
        </>}
      </div>
    </li>
  );
}

function useSend(path, method) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function run(body, done) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      done(await api(path, { method, body }));
    } catch (problem) {
      setError(problem.message);
      setPending(false);
    }
  }
  return { pending, error, setError, run };
}
function Step({ title, description, action, confirm, tone = "primary", disabled, onSubmit, onClose, children }) {
  const formId = useId();
  return (
    <Modal title={title} description={description} closable={!action.pending} onClose={onClose}>
      <form id={formId} noValidate onSubmit={(event) => { event.preventDefault(); if (!disabled) onSubmit(); }}>
        <fieldset disabled={action.pending} className={cx(modalBody, "m-0 min-w-0 border-0")}>
          {children}
          {action.error && <p className={alert("danger")} role="alert">{action.error}</p>}
        </fieldset>
      </form>
      <footer className={modalFooter}>
        <button type="button" className={btn("secondary")} disabled={action.pending} onClick={onClose}>Back</button>
        <button type="submit" form={formId} className={btn(tone)} disabled={action.pending || disabled}>
          {action.pending && <LoaderCircle size={17} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}{confirm}
        </button>
      </footer>
    </Modal>
  );
}

const reasons = ["Sold out", "We are closing", "Please come to the counter"];
function Decline({ order, onDone, onClose }) {
  const action = useSend(`/table-orders/${order._id}`, "PATCH");
  const [reason, setReason] = useState("");
  const fresh = order.status === "NEW";
  return (
    <Step title={fresh ? "Decline this order" : "Cancel this order"} description={order.tableName} action={action} tone="danger" confirm={fresh ? "Decline order" : "Cancel order"} disabled={!reason.trim()} onClose={onClose} onSubmit={() => action.run({ action: "decline", reason: reason.trim() }, () => { toast.success(fresh ? "Order declined" : "Order cancelled"); onDone(); })}>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Common reasons">{reasons.map((text) => <button key={text} type="button" className={pill} aria-pressed={reason === text} onClick={() => setReason(text)}>{text}</button>)}</div>
      <label className={label}>Reason<input className={control} maxLength={200} placeholder="The customer sees this on their phone" value={reason} onChange={(event) => setReason(event.target.value)} /></label>
    </Step>
  );
}

function Change({ order, onDone, onClose }) {
  const action = useSend(`/table-orders/${order._id}`, "PATCH");
  const [quantities, setQuantities] = useState(() => order.items.map((item) => item.quantity));
  const set = (at, quantity) => setQuantities((now) => now.map((value, i) => (i === at ? quantity : value)));
  const step = "grid size-11 place-items-center text-fg hover:enabled:bg-surface-3 disabled:text-disabled";
  return (
    <Step title="Take items off" description={order.tableName} action={action} confirm="Save" disabled={!quantities.some(Boolean) || quantities.every((quantity, i) => quantity === order.items[i].quantity)} onClose={onClose} onSubmit={() => action.run({ action: "update", quantities }, () => { toast.success("Order changed"); onDone(); })}>
      <ul className="m-0 flex list-none flex-col divide-y divide-line-soft rounded-card border border-line p-0">
        {order.items.map((item, i) => (
          <li key={i} className="flex items-center gap-3 px-3.5 py-2.5">
            <span className={cx("min-w-0 flex-1 text-[14.5px] font-semibold wrap-anywhere", !quantities[i] && "text-fg-3 line-through")}>{itemName(item)}</span>
            <span className="flex shrink-0 items-center overflow-hidden rounded-control border border-line">
              <button type="button" className={step} aria-label={`One fewer ${item.productName}`} disabled={quantities[i] <= (order.paid?.[i] || 0)} onClick={() => set(i, quantities[i] - 1)}><Minus size={16} /></button>
              <output className="w-9 text-center text-[16px] font-semibold tabular-nums">{quantities[i]}</output>
              <button type="button" className={step} aria-label={`Put back one ${item.productName}`} disabled={quantities[i] >= item.quantity} onClick={() => set(i, quantities[i] + 1)}>{quantities[i] ? <Plus size={16} /> : <Undo2 size={16} />}</button>
            </span>
          </li>
        ))}
      </ul>
      <p className="text-[13px] text-fg-2">To add something, the customer sends another order, or you bill it in New sale.</p>
    </Step>
  );
}

function Move({ table, tables, groups, onDone, onClose }) {
  const action = useSend("/table-orders/move", "PATCH");
  const [chosen, setChosen] = useState(() => table.orders.map((order) => order._id));
  const [to, setTo] = useState("");
  const target = tables.find((one) => one.id === to), joins = groups.some((group) => group.id === to && group.orders.length);
  return (
    <Step title={`Move ${table.name}`} description="For customers who changed seats, or two tables on one bill." action={action} confirm={!target ? "Move" : joins ? `Join with ${target.name}` : `Move to ${target.name}`} disabled={!target || !chosen.length} onClose={onClose} onSubmit={() => action.run({ ids: chosen, to }, () => { toast.success(joins ? `${table.name} joined with ${target.name}` : `Moved to ${target.name}`); onDone(); })}>
      {table.orders.length > 1 && <OrderChoice legend="Orders to move" orders={table.orders} chosen={chosen} setChosen={setChosen} />}
      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold">Which table?</span>
        <div className="flex max-h-64 flex-wrap gap-2 overflow-y-auto" role="group" aria-label="Which table">
          {tables.filter((one) => one.id !== table.id).map((one) => {
            const taken = groups.some((group) => group.id === one.id && group.orders.length);
            return <button key={one.id} type="button" className={pill} aria-pressed={to === one.id} onClick={() => setTo(one.id)}>{one.name}{taken && " · has orders"}</button>;
          })}
        </div>
      </div>
      {joins && <p className={alert("info")}>Both tables’ orders will be under {target.name}, ready for one bill.</p>}
      <p className="text-[13px] text-fg-2">If they order again from the QR code on {table.name}, that order still comes in under {table.name}. Ask them to scan the code on their new table.</p>
    </Step>
  );
}

function OrderChoice({ legend, orders, chosen, setChosen }) {
  return (
    <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
      <legend className="mb-2 text-[13px] font-semibold">{legend}</legend>
      {orders.map((order) => (
        <label key={order._id} className="flex cursor-pointer items-center gap-3 rounded-control border border-line px-3.5 py-2.5 text-[14px]">
          <input type="checkbox" className={checkbox} checked={chosen.includes(order._id)} onChange={(event) => setChosen(event.target.checked ? [...chosen, order._id] : chosen.filter((id) => id !== order._id))} />
          <span className="min-w-0 flex-1 wrap-anywhere">{order.customerName && <b className="block">{order.customerName}</b>}{order.items.map((item) => `${item.quantity} × ${itemName(item)}`).join(", ")}</span>
          <b className="tabular-nums">{formatCurrency(order.total)}</b>
        </label>
      ))}
    </fieldset>
  );
}

function Bill({ orders, waiting, startSplit = false, settings, onBilled, onClose }) {
  const action = useSend("/table-orders", "POST");
  const { checkout } = settingsWithDefaults(settings), types = orderTypesOf(settings), required = checkout.customerPrompt === "REQUIRED";
  const [chosen, setChosen] = useState(() => orders.map((order) => order._id));
  const [orderType, setOrderType] = useState(types[0] || "");
  const [customer, setCustomer] = useState({ name: "", phone: "" });
  // Friends paying apart: how many of each line this person pays for.
  const [split, setSplit] = useState(startSplit);
  const [parts, setParts] = useState({});
  const lines = orders.flatMap((order) => order.items.flatMap((item, i) => {
    const left = item.quantity - (order.paid?.[i] || 0);
    return left > 0 ? [{ key: `${order._id}:${i}`, name: itemName(item), detail: [order.customerName, ...item.addons.map((addon) => `+ ${addon.name}`)].filter(Boolean).join(" · "), quantity: left, price: money(cents(item.unitPrice) + cents(item.addonTotal || 0)) }] : [];
  }));
  const quantities = Object.fromEntries(orders.map((order) => [order._id, order.items.map((_, i) => parts[`${order._id}:${i}`] || 0)]).filter(([, counts]) => counts.some(Boolean)));
  const ids = split ? Object.keys(quantities) : chosen;
  const picked = split
    ? orders.filter((order) => quantities[order._id]).map((order) => ({ items: order.items.flatMap((item, i) => (quantities[order._id][i] ? [ofQuantity(item, quantities[order._id][i])] : [])) }))
    : orders.filter((order) => chosen.includes(order._id)).map(unpaid);
  const items = mergeItems(picked), charge = chargeFor(settings, orderType, items);
  // A charge for the whole bill was on the first friend's part.
  const [skipCharge, setSkipCharge] = useState(() => orders.some((order) => order.paid) && settings.orderTypes?.charges?.some((one) => one.per === "BILL") === true);
  const totals = calculateTotals(items, { type: "fixed", value: 0 }, settings, null, 0, skipCharge ? null : charge);
  const more = split && lines.some((line) => (parts[line.key] || 0) < line.quantity);
  const draft = usePaymentDraft(totals.total, settings.paymentMethods, { ...checkout, upiId: settings.upiId, businessName: settings.businessName });
  const attempt = useRef(null);
  function save() {
    const named = Boolean(customer.name.trim() || customer.phone.trim()), parsed = named ? customerSchema.safeParse({ name: customer.name, phone: customer.phone }) : null;
    if (required && !named) return action.setError("Enter the customer’s name and phone");
    if (parsed && !parsed.success) return action.setError(parsed.error.issues[0].message);
    const body = { ids, ...(split ? { quantities } : {}), shownTotal: totals.total, ...(orderType ? { orderType } : {}), ...(skipCharge && charge ? { skipCharge } : {}), ...(parsed ? { customer: parsed.data } : {}), ...draft.payload };
    // The same bill sent again after a lost reply is made once.
    const key = JSON.stringify([[...ids].sort(), split && quantities]);
    if (attempt.current?.key !== key) attempt.current = { key, requestId: crypto.randomUUID() };
    rememberPaymentMethod(draft.payload.paymentMethod);
    action.run({ ...body, requestId: attempt.current.requestId }, (bill) => onBilled(bill, more));
  }
  return (
    <Step title={`Bill ${placeName(orders.at(-1))}`} action={action} confirm={`Complete sale · ${formatCurrency(totals.total)}`} disabled={!items.length || !draft.payload} onSubmit={save} onClose={onClose}>
      {waiting > 0 && <p className={alert("warning")}>{waiting === 1 ? "One new order is" : `${waiting} new orders are`} not accepted yet, and not on this bill.</p>}
      {lines.reduce((sum, line) => sum + line.quantity, 0) > 1 && (
        <button type="button" className={cx(btn(split ? "soft" : "secondary"), "self-start")} aria-pressed={split} onClick={() => setSplit(!split)}><Split size={16} aria-hidden="true" />{split ? "One bill for all" : "Split between friends"}</button>
      )}
      {split && <>
        <p className="text-[14px] text-fg-2">Choose what this person pays for. The rest stays on the table for the next one.</p>
        <SplitPicker lines={lines} picked={parts} onChange={setParts} />
      </>}
      {!split && orders.length > 1 && <OrderChoice legend="Orders on this bill" orders={orders.map(unpaid)} chosen={chosen} setChosen={setChosen} />}
      {!split && orders.length === 1 && <ul className="m-0 flex list-none flex-col gap-1 rounded-card border border-line px-4 py-3 text-[14px]">{items.map((item, i) => <li key={i} className="flex justify-between gap-3"><span className="min-w-0 wrap-anywhere">{item.quantity} × {itemName(item)}</span><span className="tabular-nums">{formatCurrency(item.lineTotal)}</span></li>)}</ul>}
      <div className="rounded-card bg-surface-2 px-4 py-3">
        <p className="text-[13px] text-fg-2">To pay{totals.tax?.enabled ? `, with ${formatCurrency(totals.tax.amount)} GST` : ""}</p>
        <strong className="block font-display text-[32px] font-bold leading-tight tabular-nums">{formatCurrency(totals.total)}</strong>
      </div>
      {types.length > 0 && <OrderTypePills types={types} value={orderType} onChange={(type) => { setOrderType(type); setSkipCharge(false); }} />}
      {charge && <label className="flex cursor-pointer items-center gap-3 text-[14px]"><input type="checkbox" className={checkbox} checked={!skipCharge} onChange={(event) => setSkipCharge(!event.target.checked)} /><span className="flex-1">{charge.label}</span><b className="tabular-nums">{formatCurrency(charge.amount)}</b></label>}
      {checkout.customerPrompt !== "NEVER" && <CustomerPicker customer={customer} setCustomer={setCustomer} required={required} />}
      <CheckoutPayment draft={draft} total={totals.total} />
    </Step>
  );
}
