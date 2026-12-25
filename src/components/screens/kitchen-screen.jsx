"use client";
import { useEffect, useRef, useState } from "react";
import { Check, CookingPot, HandPlatter, Undo2 } from "lucide-react";
import { api } from "@/lib/client";
import { useAwake, useChime, useLive, useNow } from "@/hooks/useLive";
import ClosingReminder from "@/components/closing-reminder";
import { ConfirmModal } from "@/components/ui/shared";
import { alert, btn, cx } from "@/components/ui/kit";
import { Lost, ScreenOff, ScreenTools } from "./screen-bits";

// Minutes until a waiting order turns amber, then red.
const SLOW = 5, LATE = 10;
const ago = (minutes) => (minutes < 1 ? "Just now" : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`);
const label = (order) => order.token || order.invoiceNumber;

export default function KitchenScreen({ register = false }) {
  useAwake();
  const live = useLive("/kitchen");
  const sound = useChime("kitchen");
  const now = useNow() + live.clock;
  const [busy, setBusy] = useState({});
  const [error, setError] = useState("");
  const [clearing, setClearing] = useState(false);
  const orders = live.data?.orders || [];
  const waiting = orders.filter((order) => !order.readyAt);
  const ready = orders.filter((order) => order.readyAt).sort((a, b) => b.readyAt.localeCompare(a.readyAt));

  // The bell rings for orders this page has not shown before.
  const seen = useRef(null);
  const { ring } = sound;
  useEffect(() => {
    if (!live.data) return;
    const ids = live.data.orders.map((order) => order._id);
    if (seen.current && ids.some((id) => !seen.current.has(id))) ring();
    seen.current = new Set([...(seen.current || []), ...ids]);
  }, [live.data, ring]);

  async function run(ids, work) {
    setBusy((old) => ({ ...old, ...Object.fromEntries(ids.map((id) => [id, true])) }));
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e.message);
    }
    await live.refresh();
    setBusy((old) => Object.fromEntries(Object.entries(old).filter(([id]) => !ids.includes(id))));
  }
  const mark = (order, state) => run([order._id], () => api(`/kitchen/${order._id}`, { method: "PATCH", body: { state } }));
  const clear = () => {
    const ids = waiting.map((order) => order._id);
    setClearing(false);
    if (ids.length) run(ids, () => api("/kitchen", { method: "POST", body: { ids } }));
  };

  if (live.data && !live.data.enabled)
    return <ScreenOff title="The kitchen screen is off" text="An admin can turn it on in Settings, Extra screens." />;
  return (
    <main className="kitchen-screen flex min-h-dvh flex-1 flex-col bg-bg pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      <header className="sticky top-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-3 md:px-6">
        <h1 className="flex items-center gap-2.5 font-display text-[22px] font-semibold"><CookingPot size={24} className="text-brand-fg" aria-hidden="true" />Kitchen</h1>
        <p className="text-[15px] text-fg-2" aria-live="polite">{live.data ? `${waiting.length} ${waiting.length === 1 ? "order" : "orders"} to make` : ""}</p>
        <Lost show={Boolean(live.error)} />
        {/* In the header: orders fill the rest of the screen. */}
        {register && <ClosingReminder floating={false} />}
        <div className="ml-auto flex items-center gap-2">
          {waiting.length > 1 && <button type="button" className={btn("ghost")} onClick={() => setClearing(true)}>Clear all</button>}
          <ScreenTools tone="light" sound={sound} />
        </div>
      </header>
      {error && <p role="alert" className={cx(alert("danger"), "mx-4 mt-4 md:mx-6")}>{error}</p>}
      {live.data && !waiting.length && (
        <div className="grid flex-1 place-items-center p-8 text-center">
          <div className="flex flex-col items-center gap-3">
            <span className="grid size-20 place-items-center rounded-full bg-brand-soft text-brand-ink" aria-hidden="true"><Check size={40} /></span>
            <p className="font-display text-[26px] font-semibold">Nothing to make</p>
            <p className="text-[16px] text-fg-2">New orders show here by themselves.</p>
          </div>
        </div>
      )}
      {waiting.length > 0 && (
        <ul className="m-0 grid flex-1 list-none content-start items-start gap-4 p-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))] md:p-6" aria-label="Orders to make">
          {waiting.map((order) => {
            const minutes = Math.max(0, Math.floor((now - Date.parse(order.createdAt)) / 60000));
            return (
              <li key={order._id} className={cx("kitchen-order flex flex-col overflow-hidden rounded-card border-2 bg-surface animate-fade-in", minutes >= LATE ? "border-danger" : minutes >= SLOW ? "border-warning" : "border-line")}>
                <div className="flex items-center justify-between gap-3 border-b border-line-soft px-4 py-3">
                  <strong className={cx("min-w-0 break-words font-display font-bold leading-none", order.token ? "text-[44px]" : order.table ? "text-[30px]" : "text-[22px]")}>{label(order)}</strong>
                  <span className="flex min-w-0 flex-col items-end gap-0.5 text-right">
                    <b className={cx("whitespace-nowrap text-[16px]", minutes >= LATE ? "text-danger-ink" : minutes >= SLOW ? "text-warning" : "text-fg-2")}>{ago(minutes)}</b>
                    {order.orderType && <span className="line-clamp-1 text-[14px] font-semibold text-fg">{order.orderType}</span>}
                    {order.customerName && <span className="line-clamp-1 text-[13px] text-fg-2">{order.customerName}</span>}
                  </span>
                </div>
                <ul className="m-0 flex list-none flex-col gap-3 px-4 py-3.5">
                  {order.items.map((item, i) => (
                    <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
                      <b className="font-display text-[24px] font-bold leading-7 tabular-nums">{item.quantity}×</b>
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        <strong className="block text-[19px] font-semibold leading-7">{item.name}{item.size && ` (${item.size})`}</strong>
                        {item.combo?.map((part, n) => <span key={`c${n}`} className="block text-[16px] text-fg-2">{part}</span>)}
                        {item.addons.map((addon, n) => <span key={n} className="block text-[16px] text-fg-2">+ {addon}</span>)}
                        {item.note && <span className="mt-1 block rounded-lg bg-warning-soft px-2.5 py-1 text-[16px] font-semibold text-warning">{item.note}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
                {order.note && <p className="mx-4 mb-3 rounded-lg bg-warning-soft px-2.5 py-1 text-[16px] font-semibold text-warning [overflow-wrap:anywhere]">{order.note}</p>}
                <div className="px-4 pb-4 pt-1">
                  <button type="button" className={cx(btn("primary", "lg"), "w-full")} disabled={busy[order._id]} aria-label={`Order ${label(order)} is ready`} onClick={() => mark(order, "ready")}>
                    <Check size={22} aria-hidden="true" />Ready
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {ready.length > 0 && (
        <section className="sticky bottom-0 border-t border-line bg-surface px-4 py-3 md:px-6" aria-label="Ready orders">
          <h2 className="text-[13px] font-bold text-fg-2">{live.data.orderScreen ? "Ready to collect" : "Just made"}</h2>
          <ul className="m-0 mt-2 flex list-none gap-2.5 overflow-x-auto p-0 pb-1">
            {ready.map((order) => (
              <li key={order._id} className="flex shrink-0 items-center gap-1 rounded-control border border-line bg-surface-2 py-1 pl-3.5 pr-1">
                <strong className="mr-1.5 font-display text-[22px] font-bold">{label(order)}</strong>
                <button type="button" className={btn("ghost", "sm")} disabled={busy[order._id]} aria-label={`Order ${label(order)} is not ready`} onClick={() => mark(order, "waiting")}><Undo2 size={17} aria-hidden="true" />Undo</button>
                {(order.unpaid || order.payLater) && <span className="mr-2 rounded-full bg-warning-soft px-2.5 py-1 text-[13px] font-semibold text-warning">Not paid</span>}
                {live.data.orderScreen && !order.unpaid && <button type="button" className={btn("soft", "sm")} disabled={busy[order._id]} aria-label={`Order ${label(order)} was collected`} onClick={() => mark(order, "collected")}><HandPlatter size={17} aria-hidden="true" />Collected</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {clearing && <ConfirmModal title={`Clear ${waiting.length} orders?`} message="They leave the kitchen screen as made. The bills are not changed." confirmLabel="Clear" onClose={() => setClearing(false)} onConfirm={clear} />}
    </main>
  );
}
