"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowLeft, Ban, RotateCcw } from "lucide-react";
import { useData } from "@/hooks/useData";
import { api, formatCurrency } from "@/lib/client";
import { useAuth } from "@/components/layout/app-shell";
import { Notice } from "@/components/ui/shared";
import Modal from "@/components/modal";
import { ReceiptModal } from "./receipt";
import SaleDrawerContent from "./sale-drawer-content";
import ItemRefundModal from "./item-refund-modal";
import { alert, btn, cx, label as fieldLabel, modalBody, modalFooter, pill, textarea, textBtn } from "@/components/ui/kit";
import { can } from "@/lib/permissions";
import { undoneMessage } from "@/lib/loyalty-reversal";

const quickReasons = {
  REFUNDED: ["Customer changed mind", "Wrong item served", "Quality problem", "Charged twice"],
  CANCELLED: ["Billed by mistake", "Customer left", "Wrong items entered", "Test bill"],
};

export default function SaleDetails({ id, embedded = false, onUpdated, initialAction = "" }) {
  const result = useData(`/sales/${id}`);
  const { user } = useAuth();
  const router = useRouter();
  const [printing, setPrinting] = useState(false);
  const [action, setAction] = useState("");
  const [reason, setReason] = useState("");
  useEffect(() => {
    if (!initialAction) return;
    const timer = setTimeout(() => setAction(initialAction), 0);
    return () => clearTimeout(timer);
  }, [initialAction]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  function open(next) {
    setReason("");
    setError("");
    setAction(next);
  }
  async function update(event) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const updated = await api(`/sales/${id}`, { method: "PATCH", body: { status: action, reason: reason.trim() } });
      toast.success(action === "REFUNDED" ? "Sale refunded" : "Sale cancelled", {
        description: undoneMessage(updated.loyaltySummary?.reversed, formatCurrency) || undefined,
      });
      setAction("");
      result.refresh();
      onUpdated?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }
  const s = result.data;
  const refund = action === "REFUNDED";
  const content = s && (
    <SaleDrawerContent
      sale={s}
      onPrint={() => setPrinting(true)}
      onAction={open}
      onDuplicate={() => router.push(`/pos?duplicate=${s._id}`)}
      admin={can(user, "sales.refund")}
    />
  );
  return (
    <>
      {!embedded && (
        <Link className={cx(textBtn, "mb-3")} href="/sales">
          <ArrowLeft size={15} aria-hidden="true" />
          Sales history
        </Link>
      )}
      <Notice {...result} retry={result.refresh}>
        {embedded ? content : <div className="mx-auto w-full max-w-2xl overflow-hidden rounded-card border border-line bg-surface">{content}</div>}
      </Notice>
      {printing && s && <ReceiptModal sale={s} onClose={() => setPrinting(false)} />}
      {action === "ITEMS" && s && (
        <ItemRefundModal
          sale={s}
          onClose={() => setAction("")}
          onWholeBill={() => open("REFUNDED")}
          onDone={() => {
            setAction("");
            result.refresh();
            onUpdated?.();
          }}
        />
      )}
      {quickReasons[action] && s && (
        <Modal
          title={refund ? "Refund sale" : "Cancel sale"}
          description={`${s.invoiceNumber} · ${formatCurrency(s.total)}`}
          onClose={pending ? () => {} : () => setAction("")}
        >
          <form onSubmit={update}>
            <div className={modalBody}>
              <div className={cx(alert(refund ? "warning" : "danger"), "flex items-start gap-2.5")}>
                {refund ? <RotateCcw size={17} className="mt-0.5 shrink-0" aria-hidden="true" /> : <Ban size={17} className="mt-0.5 shrink-0" aria-hidden="true" />}
                <span>
                  {refund
                    ? "The bill is marked refunded and leaves today’s sales. Give the money back to the customer yourself."
                    : "The bill is voided and leaves today’s sales. Use this for bills made by mistake."}
                  {s.customer && s.loyaltyProcessed && " Wallet money and rewards on this bill are undone for the customer."}
                </span>
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Common choices">
                {quickReasons[action].map((r) => (
                  <button key={r} type="button" className={pill} aria-pressed={reason === r} onClick={() => setReason(r)}>
                    {r}
                  </button>
                ))}
              </div>
              <label className={fieldLabel}>
                Reason
                <textarea name="reason" className={textarea} required maxLength={300} placeholder="Why is this sale being changed?" value={reason} onChange={(e) => setReason(e.target.value)} />
              </label>
              {error && <p className={alert("danger")}>{error}</p>}
            </div>
            <footer className={modalFooter}>
              <button type="button" className={btn("secondary")} disabled={pending} onClick={() => setAction("")}>
                Keep sale
              </button>
              <button className={btn("danger")} disabled={pending || !reason.trim()}>
                {pending ? "Saving…" : refund ? `Refund ${formatCurrency(s.total)}` : "Cancel sale"}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </>
  );
}
