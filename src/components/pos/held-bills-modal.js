import { PauseCircle, Trash2 } from "lucide-react";
import Modal from "@/components/modal";
import { formatCurrency } from "@/lib/client";
import { businessDate } from "@/lib/dates";
import { btn, cx, emptyState, emptyText, emptyTitle, iconBtn, modalBody } from "@/components/ui/kit";

const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
const heldAt = (value) => {
  const date = new Date(value);
  return businessDate(date) === businessDate() ? time.format(date) : `${day.format(date)}, ${time.format(date)}`;
};
export const billName = (bill) => bill.customer?.name || bill.customer?.phone || (bill.rest ? "Rest of a split bill" : "") || `Bill from ${heldAt(bill.savedAt)}`;

export default function HeldBillsModal({ bills, busy, cartInUse, onOpen, onRemove, onClose }) {
  return (
    <Modal
      title="Bills on hold"
      description={cartInUse ? "Opening one puts the current sale on hold." : "Saved on this device until you open or remove them."}
      onClose={onClose}
    >
      <div className={modalBody}>
        {bills.length ? (
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {bills.map((bill) => {
              const name = billName(bill);
              return (
                <li key={bill.id} className="rounded-card border border-line p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <strong className="block truncate text-[15px] font-semibold">{name}</strong>
                      <small className="block text-[12.5px] text-fg-2">{[bill.customer?.name || bill.customer?.phone ? `Held ${heldAt(bill.savedAt)}` : "Held", bill.heldBy && `by ${bill.heldBy}`].filter(Boolean).join(" ")}</small>
                    </div>
                    {bill.total != null && <strong className="shrink-0 font-display text-[18px] font-semibold tabular-nums">{formatCurrency(bill.total)}</strong>}
                  </div>
                  <p className="mt-2 line-clamp-2 text-[13.5px] text-fg-2">
                    {bill.items.map((item) => `${item.quantity} × ${item.name}${item.variantName ? ` (${item.variantName})` : ""}`).join(", ")}
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <button type="button" className={cx(btn("primary"), "flex-1")} disabled={busy} aria-label={`Open ${name}`} onClick={() => onOpen(bill)}>
                      Open bill
                    </button>
                    <button type="button" className={cx(iconBtn, "hover:enabled:text-danger-ink")} disabled={busy} aria-label={`Remove ${name}`} title="Remove" onClick={() => onRemove(bill)}>
                      <Trash2 size={18} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className={emptyState}>
            <PauseCircle size={28} className="text-fg-3" aria-hidden="true" />
            <strong className={emptyTitle}>No bills on hold</strong>
            <p className={emptyText}>Tap Hold on the current sale to park it and serve the next customer.</p>
          </div>
        )}
      </div>
    </Modal>
  );
}
