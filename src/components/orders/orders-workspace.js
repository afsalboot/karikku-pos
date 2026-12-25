"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarClock, ChevronRight, Plus } from "lucide-react";
import Modal from "@/components/modal";
import SegmentedTabs from "@/components/ui/segmented-tabs";
import { useAuth } from "@/components/layout/app-shell";
import { ReceiptModal } from "@/components/sales/receipt";
import { saleDate, saleDay } from "@/components/sales/history-utils";
import { EmptyState, ErrorBanner, Notice, PageHeading, Pagination } from "@/components/ui/shared";
import { badge, btn, cx, pageStack } from "@/components/ui/kit";
import { useData } from "@/hooks/useData";
import { useNow } from "@/hooks/useLive";
import { dueGroup } from "@/lib/advance-orders";
import { formatCurrency } from "@/lib/client";
import OrderDetails from "./order-details";

const tabs = [["OPEN", "Upcoming"], ["COMPLETED", "Billed"], ["CANCELLED", "Cancelled"]];
const empty = {
  OPEN: ["No orders waiting", "To take one, fill the cart in New sale and choose “Order for later”."],
  COMPLETED: ["No billed orders yet", "Orders move here when the customer collects and pays."],
  CANCELLED: ["No cancelled orders", "Orders that were called off show here."],
};
const dayName = (group) => (/^\d/.test(group) ? new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(`${group}T12:00:00+05:30`)) : group);

// Orders for a later day: what is wanted when, what was paid, and billing it.
export default function OrdersWorkspace() {
  const router = useRouter();
  const { user, settings } = useAuth();
  const linked = useSearchParams().get("open");
  const [status, setStatus] = useState("OPEN");
  const [page, setPage] = useState(1);
  const [opened, setOpened] = useState(null);
  const [sale, setSale] = useState(null);
  const now = useNow(30000);
  const list = useData(`/advance-orders?status=${status}&page=${page}&limit=25`);
  const id = opened || linked;
  const close = () => {
    setOpened(null);
    if (linked) router.replace("/orders", { scroll: false });
  };
  // The last order of the last page was billed: step back to a page that exists.
  const lastPage = Math.max(1, list.data?.pages || 1);
  if (list.data && page > lastPage) setPage(lastPage);

  const groups = [];
  for (const order of list.data?.items || []) {
    const name = status === "OPEN" ? dueGroup(order, new Date(now)) : saleDay(order.updatedAt);
    if (groups.at(-1)?.name !== name) groups.push({ name, items: [] });
    groups.at(-1).items.push(order);
  }
  return (
    <div className={cx(pageStack, "orders-page")}>
      <PageHeading title="Advance orders" description="Orders for a later time or day.">
        <Link className={btn("primary")} href="/pos"><Plus size={17} aria-hidden="true" />New sale</Link>
      </PageHeading>
      <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
        <SegmentedTabs id="orders-status" label="Order list" variant="soft" options={tabs} value={status} onChange={(value) => { setStatus(value); setPage(1); }} />
      </div>
      <section className="overflow-hidden rounded-card border border-line bg-surface" aria-label="Orders">
        {list.error && <ErrorBanner message={list.error} retry={list.refresh} className="m-3" />}
        {list.loading ? <div className="p-4"><Notice loading /></div> : list.data?.items.length ? groups.map((group) => (
          <div key={group.name}>
            <h2 className={cx("flex justify-between border-b border-line-soft px-4 py-2 text-[13px] font-semibold", group.name === "Late" ? "bg-warning-soft text-warning" : "bg-surface-2 text-fg-2")}>
              <span>{dayName(group.name)}</span><span className="tabular-nums">{group.items.length}</span>
            </h2>
            <ul className="m-0 list-none p-0">
              {group.items.map((order) => (
                <li key={order._id} className="border-b border-line-soft last:border-b-0">
                  <button type="button" className="order-row flex min-h-18 w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2" onClick={() => setOpened(order._id)}>
                    <span className="w-19 shrink-0">
                      <strong className="block whitespace-nowrap text-[15px] font-semibold tabular-nums">{saleDate(order.dueAt, true)}</strong>
                      <small className="block text-[12px] text-fg-2">{group.name === "Late" || status !== "OPEN" ? saleDay(order.dueAt) : `#${order.orderNumber}`}</small>
                    </span>
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-[15px] font-semibold">{order.customer.name}</strong>
                      <small className="block truncate text-[13px] text-fg-2">{order.items.map((item) => `${item.quantity} × ${item.productName}`).join(", ")}</small>
                      {order.orderType && <small className="block truncate text-[12px] text-fg-2">{order.orderType}</small>}
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <strong className="text-[15px] tabular-nums">{formatCurrency(order.total)}</strong>
                      {status === "OPEN" ? (
                        <span className={badge(order.balance ? (order.paid ? "warning" : "neutral") : "success")}>{!order.balance ? "Paid" : order.paid ? `${formatCurrency(order.balance)} left` : "Not paid"}</span>
                      ) : <small className="text-[12px] text-fg-2">{order.invoiceNumber || `#${order.orderNumber}`}</small>}
                    </span>
                    <ChevronRight size={17} className="shrink-0 text-fg-3 max-sm:hidden" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )) : list.data && (
          <EmptyState icon={CalendarClock} message={empty[status][0]} description={empty[status][1]}>
            {status === "OPEN" && <Link className={btn("primary")} href="/pos">Go to New sale</Link>}
          </EmptyState>
        )}
        {list.data?.pages > 1 && <Pagination data={list.data} page={page} setPage={setPage} />}
      </section>
      {id && (
        <Modal drawer title="Advance order" onClose={close}>
          <OrderDetails key={id} id={id} user={user} settings={settings} onChanged={list.refresh} onBilled={(bill) => { close(); setSale(bill); }} />
        </Modal>
      )}
      {sale && <ReceiptModal sale={sale} success doneLabel="Done" onClose={() => setSale(null)} />}
    </div>
  );
}
