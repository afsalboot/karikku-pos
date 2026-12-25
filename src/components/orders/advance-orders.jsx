import { ChevronRight } from "lucide-react";
import { saleDate, saleDay } from "@/components/sales/history-utils";
import { Pagination } from "@/components/ui/shared";
import { badge, cx } from "@/components/ui/kit";
import { useNow } from "@/hooks/useLive";
import { dueGroup } from "@/lib/advance-orders";
import { formatCurrency } from "@/lib/client";

const dayName = (group) => (/^\d/.test(group) ? new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(`${group}T12:00:00+05:30`)) : group);

// Orders for a later time or day, under the day they are wanted (or were
// billed or cancelled).
export default function AdvanceOrders({ data, status, page, setPage, onOpen }) {
  const now = useNow(30000), groups = [];
  for (const order of data.items) {
    const name = status === "OPEN" ? dueGroup(order, new Date(now)) : saleDay(order.updatedAt);
    if (groups.at(-1)?.name !== name) groups.push({ name, items: [] });
    groups.at(-1).items.push(order);
  }
  return (
    <div className="advance-orders overflow-hidden rounded-card border border-line bg-surface">
      {groups.map((group) => (
        <div key={group.name}>
          <h3 className={cx("flex justify-between border-b border-line-soft px-4 py-2 text-[13px] font-semibold", group.name === "Late" ? "bg-warning-soft text-warning" : "bg-surface-2 text-fg-2")}>
            <span>{dayName(group.name)}</span><span className="tabular-nums">{group.items.length}</span>
          </h3>
          <ul className="m-0 list-none p-0">
            {group.items.map((order) => (
              <li key={order._id} className="border-b border-line-soft last:border-b-0">
                <button type="button" className="order-row flex min-h-18 w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2" onClick={() => onOpen(order._id)}>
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
      ))}
      {data.pages > 1 && <Pagination data={data} page={page} setPage={setPage} />}
    </div>
  );
}
