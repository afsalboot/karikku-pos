"use client";
import { useState } from "react";
import { AlertTriangle, CloudOff, CloudUpload, Printer, RotateCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/modal";
import { ConfirmModal } from "@/components/ui/shared";
import { ReceiptModal } from "@/components/sales/receipt";
import { saleDate, saleDay } from "@/components/sales/history-utils";
import { useAuth } from "@/components/layout/app-shell";
import { useConnection } from "@/hooks/useConnection";
import { useOfflineSales } from "@/hooks/useOfflineSales";
import { formatCurrency } from "@/lib/client";
import { canSend, removeOfflineSale, retryOfflineSale, sendOfflineSales } from "@/lib/offline/offline-sales";
import { btn, cx, iconBtn, modalBody, modalFooter } from "@/components/ui/kit";

const bills = (n) => `${n} offline ${n === 1 ? "bill" : "bills"}`;

// On New sale: says the shop is offline and how many bills still have to be
// sent. Shows nothing on a normal day.
export default function OfflineBar() {
  const connection = useConnection(), online = connection !== "offline", lost = connection === "lost";
  const sales = useOfflineSales();
  const [open, setOpen] = useState(false);
  const failed = sales.filter((entry) => entry.syncStatus === "failed").length;
  if (online && !lost && !sales.length) return null;
  const Icon = failed ? AlertTriangle : online && !lost ? CloudUpload : CloudOff;
  return (
    <>
      <div role="status" className={cx("offline-bar mb-3 flex items-center gap-3 rounded-card px-4 py-2.5 text-[14px]", failed ? "bg-danger-soft text-danger-ink" : "bg-warning-soft text-warning")}>
        <Icon size={19} className="shrink-0" aria-hidden="true" />
        <p className="min-w-0 flex-1 leading-snug">
          <b className="font-semibold">
            {failed ? `${bills(failed)} ${failed === 1 ? "needs" : "need"} a look` : !online ? "No connection. You can keep billing." : lost && !sales.length ? "The server is not answering. You can keep billing." : `${bills(sales.length)} waiting to be sent`}
          </b>
          {(!online || lost) && <span className="block text-[13px]">{sales.length ? `${bills(sales.length)} saved on this device. ` : "Bills are saved on this device. "}They are sent when the connection returns.</span>}
        </p>
        {sales.length > 0 && (
          <button type="button" className={cx(btn("secondary"), "shrink-0")} onClick={() => setOpen(true)}>
            View
          </button>
        )}
      </div>
      {open && <OfflineBillsModal sales={sales} online={online} onClose={() => setOpen(false)} />}
    </>
  );
}

function OfflineBillsModal({ sales, online, onClose }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [removing, setRemoving] = useState(null);
  const total = sales.reduce((sum, entry) => sum + entry.sale.total, 0);
  async function send(entry) {
    if (busy) return;
    setBusy(true);
    try {
      if (entry) await retryOfflineSale(entry.localId);
      const sent = await sendOfflineSales(user, { force: true });
      if (sent) toast.success(`${bills(sent)} sent`);
      else toast.error("Nothing could be sent yet. The bills are still saved here.");
    } catch {
      toast.error("Nothing could be sent yet. The bills are still saved here.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Modal title="Offline bills" description={sales.length ? `${bills(sales.length)} · ${formatCurrency(total)}, not in Sales yet` : "Every bill has been sent."} onClose={onClose}>
        <div className={modalBody}>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {sales.map((entry) => {
              const { sale } = entry, failed = entry.syncStatus === "failed", mine = canSend(entry, user);
              return (
                <li key={entry.localId} className={cx("rounded-card border p-3.5", failed ? "border-danger/40" : "border-line")}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <strong className="block truncate text-[15px] font-semibold">{sale.invoiceNumber}</strong>
                      <small className="block text-[12.5px] text-fg-2">{saleDay(sale.createdAt)}, {saleDate(sale.createdAt, true)} · {entry.userName}</small>
                    </div>
                    <strong className="shrink-0 font-display text-[18px] font-semibold tabular-nums">{formatCurrency(sale.total)}</strong>
                  </div>
                  <p className="mt-2 line-clamp-2 text-[13.5px] text-fg-2">{sale.items.map((item) => `${item.quantity} × ${item.productName}`).join(", ")}</p>
                  {(entry.error || !mine) && (
                    <p className={cx("mt-2 text-[13px]", failed ? "text-danger-ink" : "text-warning")}>
                      {failed ? `The server refused this bill: ${entry.error}` : mine ? `Will try again: ${entry.error}` : `Sent when ${entry.userName} or an admin signs in on this device.`}
                    </p>
                  )}
                  <div className="mt-2.5 flex items-center gap-2">
                    <button type="button" className={btn("secondary")} onClick={() => setReceipt(sale)}><Printer size={16} aria-hidden="true" />Receipt</button>
                    {failed && mine && <button type="button" className={btn("secondary")} disabled={busy || !online} onClick={() => send(entry)}><RotateCw size={16} aria-hidden="true" />Try again</button>}
                    {failed && user.role === "ADMIN" && (
                      <button type="button" className={cx(iconBtn, "ml-auto hover:enabled:text-danger-ink")} disabled={busy} aria-label={`Remove ${sale.invoiceNumber}`} title="Remove" onClick={() => setRemoving(entry)}><Trash2 size={18} aria-hidden="true" /></button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
        <footer className={modalFooter}>
          <button type="button" className={btn("secondary")} onClick={onClose}>Close</button>
          <button type="button" className={btn("primary")} disabled={busy || !online || !sales.some((entry) => entry.syncStatus === "pending" && canSend(entry, user))} onClick={() => send()}>
            <CloudUpload size={17} aria-hidden="true" />{busy ? "Sending…" : "Send now"}
          </button>
        </footer>
      </Modal>
      {receipt && <ReceiptModal sale={receipt} onClose={() => setReceipt(null)} />}
      {removing && (
        <ConfirmModal
          title={`Remove ${removing.sale.invoiceNumber}?`}
          message={`This ${formatCurrency(removing.sale.total)} bill never reached Sales, and removing it deletes the only copy. Enter it again first if the money was taken.`}
          confirmLabel="Remove bill"
          onClose={() => setRemoving(null)}
          onConfirm={async () => {
            await removeOfflineSale(removing.localId).catch(() => toast.error("The bill could not be removed"));
            setRemoving(null);
          }}
        />
      )}
    </>
  );
}
