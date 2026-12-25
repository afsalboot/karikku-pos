"use client";
import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { useChime, useLive } from "@/hooks/useLive";
import { usePush } from "@/hooks/usePush";

const TableAlerts = createContext({ waiting: 0, sound: null });
export const useTableAlerts = () => useContext(TableAlerts);

// Watches for orders sent from the tables on every page, so nobody has to
// keep the Tables page open. Only runs while table ordering is on.
export function TableAlertsProvider({ on, push, children }) {
  const blocked = usePush(on && push);
  // One shape on or off: switching it in Settings must not rebuild the page.
  const live = useLive(on ? "/table-orders?view=waiting" : null, { fast: 8000, slow: 15000 });
  const sound = useChime("tables", on);
  const router = useRouter(), pathname = usePathname();
  const seen = useRef(null);
  const { ring } = sound;
  useEffect(() => {
    if (!live.data) return;
    const fresh = live.data.orders.filter((order) => !seen.current?.has(order._id));
    // Orders already waiting when the app opens are told about too.
    seen.current = new Set(live.data.orders.map((order) => order._id));
    if (!live.data.orders.length) toast.dismiss("table-orders");
    if (!fresh.length) return;
    ring();
    if (pathname === "/tables") return;
    const names = [...new Set(live.data.orders.map((order) => order.tableName))];
    toast(`New order from ${names.length > 2 ? `${names.length} tables` : names.join(" and ")}`, {
      id: "table-orders",
      duration: 20000,
      position: "top-center", // Not over the Charge button.
      action: { label: "Open", onClick: () => router.push("/tables") },
    });
  }, [live.data, ring, pathname, router]);
  const waiting = live.data?.orders.length || 0, { refresh } = live;
  const value = useMemo(() => ({ waiting, sound, refresh, blocked }), [waiting, sound, refresh, blocked]);
  return <TableAlerts.Provider value={value}>{children}</TableAlerts.Provider>;
}

export function WaitingBadge({ className = "" }) {
  const { waiting } = useTableAlerts();
  if (!waiting) return null;
  return <span className={`tables-waiting grid h-5.5 min-w-5.5 place-items-center rounded-full bg-accent px-1.5 text-[12px] font-bold leading-none text-on-accent ${className}`} aria-label={`${waiting} table ${waiting === 1 ? "order" : "orders"} waiting`}>{waiting}</span>;
}
