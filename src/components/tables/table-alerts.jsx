"use client";
import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { useChime, useLive } from "@/hooks/useLive";
import { usePush } from "@/hooks/usePush";
import { safeReturnPath } from "@/lib/navigation";

const TableAlerts = createContext({ waiting: 0, due: 0, sound: null });
export const useTableAlerts = () => useContext(TableAlerts);

// Watches for orders sent from the tables on every page, so nobody has to
// keep the Orders page open. Only runs while the QR menu sends something here.
// `owner`: this person also gets the owner's notifications.
export function TableAlertsProvider({ on, owner, push, children }) {
  // One shape on or off: switching it in Settings must not rebuild the page.
  const live = useLive(on ? "/table-orders?view=waiting" : null, { fast: 8000, slow: 15000 });
  // Advance orders for today, so they are not forgotten.
  const due = useLive("/advance-orders?view=due", { fast: 120000, slow: 300000 }).data?.today || 0;
  const sound = useChime("tables", on);
  const router = useRouter(), pathname = usePathname();
  const seen = useRef(null), pushed = useRef(new Set());
  const { ring } = sound;
  // A notification that arrives with the app open. It has its own way to the
  // phone, so on a weak signal it is often here before this page's own check.
  const blocked = usePush((on || owner) && push, ({ title, body, data = {} }) => {
    const table = data.path === "/orders";
    if (table) live.refresh();
    // From before the connection was lost: the check above tells what is still open.
    if (!title || (table && Date.now() - Number(data.at) > 120000)) return;
    if (table && (seen.current?.has(data.id) || pushed.current.has(data.id))) return;
    pushed.current.add(data.id);
    if (table) ring();
    if (pathname === data.path) return;
    toast(title, {
      id: table ? "table-orders" : data.id,
      description: body,
      duration: 20000,
      position: "top-center",
      ...(data.path ? { action: { label: "Open", onClick: () => router.push(safeReturnPath(data.path)) } } : {}),
    });
  });
  useEffect(() => {
    if (!live.data) return;
    const { orders, calls = [] } = live.data, all = [...calls, ...orders];
    const fresh = all.filter((one) => !seen.current?.has(one._id) && !pushed.current.has(one._id));
    // Orders already waiting when the app opens are told about too.
    seen.current = new Set(all.map((one) => one._id));
    if (!all.length) toast.dismiss("table-orders");
    if (!fresh.length) return;
    ring();
    if (pathname === "/orders") return;
    // A call matters more than an order: someone is waiting for a person.
    const from = (rows) => { const names = [...new Set(rows.map((row) => row.tableName))]; return names.length > 2 ? `${names.length} tables` : names.join(" and "); };
    const called = fresh.filter((one) => one.kind), wantsBill = called.every((one) => one.kind === "BILL");
    toast(called.length ? `${from(called)}: ${wantsBill ? "bring the bill" : "calling staff"}` : `New order from ${from(orders)}`, {
      id: "table-orders",
      duration: 20000,
      position: "top-center", // Not over the Charge button.
      action: { label: "Open", onClick: () => router.push("/orders") },
    });
  }, [live.data, ring, pathname, router]);
  const orders = live.data?.orders.length || 0, calls = live.data?.calls?.length || 0, waiting = orders + calls, { refresh } = live;
  const value = useMemo(() => ({ waiting, calls, due, sound, refresh, blocked }), [waiting, calls, due, sound, refresh, blocked]);
  return <TableAlerts.Provider value={value}>{children}</TableAlerts.Provider>;
}

export function WaitingBadge({ className = "" }) {
  const { waiting, calls, due } = useTableAlerts();
  // Quieter than an order someone is waiting for right now.
  if (!waiting) return due > 0 && <span className={`orders-due grid h-5.5 min-w-5.5 place-items-center rounded-full bg-info-soft px-1.5 text-[12px] font-bold leading-none text-info ${className}`} aria-label={`${due} advance ${due === 1 ? "order" : "orders"} due today`}>{due}</span>;
  const orders = waiting - calls;
  const said = [orders && `${orders} table ${orders === 1 ? "order" : "orders"}`, calls && `${calls} ${calls === 1 ? "call" : "calls"}`].filter(Boolean).join(" and ");
  return <span className={`tables-waiting grid h-5.5 min-w-5.5 place-items-center rounded-full bg-accent px-1.5 text-[12px] font-bold leading-none text-on-accent ${className}`} aria-label={`${said} waiting`}>{waiting}</span>;
}
