"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useData } from "@/hooks/useData";
import { api, formatCurrency, formatDate } from "@/lib/client";
import { useAuth } from "@/components/layout/app-shell";
import { PageHeading, Notice } from "@/components/ui/shared";
import Modal from "@/components/modal";
import { ReceiptModal } from "./receipt";
import SaleDrawerContent from "./sale-drawer-content";
import PaymentBreakdown from "./payment-breakdown";
import { alert, btn, cardPad, cx, label as fieldLabel, modalBody, modalFooter, table, td, textBtn, th } from "@/components/ui/kit";
export default function SaleDetails({
  id,
  embedded = false,
  onClose,
  onUpdated,
  initialAction = "",
}) {
  const result = useData(`/sales/${id}`);
  const { user } = useAuth();
  const [printing, setPrinting] = useState(false);
  const [action, setAction] = useState("");
  useEffect(() => {
    if (!initialAction) return;
    const timer = setTimeout(() => setAction(initialAction), 0);
    return () => clearTimeout(timer);
  }, [initialAction]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function update(event) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await api(`/sales/${id}`, {
        method: "PATCH",
        body: {
          status: action,
          reason: new FormData(event.currentTarget).get("reason"),
        },
      });
      setAction("");
      result.refresh();
      onUpdated?.();
      toast.success("Sale status updated");
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }
  const s = result.data;
  return (
    <>
      {!embedded && (
        <Link className={textBtn} href="/sales">
          ← Sales history
        </Link>
      )}
      <Notice {...result} retry={result.refresh}>
        {s &&
          (embedded ? (
            <SaleDrawerContent
              sale={s}
              onPrint={() => setPrinting(true)}
              onAction={setAction}
              admin={user.role === "ADMIN"}
              onClose={onClose}
            />
          ) : (
            <>
              <PageHeading
                title={s.invoiceNumber}
                description={`${formatDate(s.createdAt)} · ${s.cashier.name}`}
              >
                <button
                  className={btn("primary")}
                  onClick={() => setPrinting(true)}
                >
                  Print / Reprint
                </button>
              </PageHeading>
              <section className={cx(cardPad, "mb-5")}>
                <div className="mb-4 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-fg-2 [&_strong]:text-fg">
                  <span>
                    Payment:{" "}
                    <strong>
                      {s.paymentMethod === "UPI"
                        ? "GPay / UPI"
                        : s.paymentMethod}
                    </strong>
                  </span>
                  <span>
                    Status:{" "}
                    <strong>
                      {s.status === "COMPLETED" ? "Paid" : s.status}
                    </strong>
                  </span>
                </div>
                <div className="-mx-5 overflow-x-auto sm:-mx-6">
                  <table className={table}>
                    <thead>
                      <tr>
                        <th className={th}>Item</th>
                        <th className={th}>Quantity</th>
                        <th className={th}>Unit price + add-ons</th>
                        <th className={th}>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.items.map((item, index) => (
                        <tr key={index}>
                          <td className={td}>
                            <strong>{item.productName}</strong>
                            {item.variant && <p className="text-xs text-fg-2">{item.variant.name}</p>}
                            {item.addons.map((a, i) => (
                              <p key={i} className="text-xs text-fg-2">
                                + {a.name} ({formatCurrency(a.price)} each)
                              </p>
                            ))}
                            {item.note && <p className="text-xs text-fg-2">Note: {item.note}</p>}
                          </td>
                          <td className={td}>{item.quantity}</td>
                          <td className={td}>
                            {formatCurrency(item.unitPrice + item.addonTotal)}
                          </td>
                          <td className={td}>{formatCurrency(item.lineTotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="ml-auto mt-4 flex max-w-xs flex-col gap-1.5 text-[13px] text-fg-2 [&>p]:flex [&>p]:justify-between [&_strong]:text-fg [&>p:last-child]:border-t [&>p:last-child]:border-line [&>p:last-child]:pt-2 [&>p:last-child]:text-base [&>p:last-child]:font-bold [&>p:last-child]:text-fg">
                  <p>
                    Subtotal <strong>{formatCurrency(s.subtotal)}</strong>
                  </p>
                  <p>
                    Discount{" "}
                    <strong>−{formatCurrency(s.discount.amount)}</strong>
                  </p>
                  {s.tax?.enabled && (
                    <p>
                      GST ({s.tax.rate}%){" "}
                      <strong>{formatCurrency(s.tax.amount)}</strong>
                    </p>
                  )}
                  <p>
                    Total <strong>{formatCurrency(s.total)}</strong>
                  </p>
                </div>
                <PaymentBreakdown sale={s} />
                {s.statusReason && (
                  <p className={cx(alert("warning"), "mt-4")}>
                    {s.status}: {s.statusReason}
                  </p>
                )}
                {user.role === "ADMIN" && s.status === "COMPLETED" && (
                  <div className="mt-5 flex flex-wrap justify-end gap-2.5">
                    <button
                      className={btn("secondary")}
                      onClick={() => setAction("CANCELLED")}
                    >
                      Cancel sale
                    </button>
                    <button
                      className={btn("danger")}
                      onClick={() => setAction("REFUNDED")}
                    >
                      Refund sale
                    </button>
                  </div>
                )}
              </section>
            </>
          ))}
      </Notice>
      {printing && s && (
        <ReceiptModal sale={s} onClose={() => setPrinting(false)} />
      )}
      {action && (
        <Modal
          title={action === "REFUNDED" ? "Refund sale" : "Cancel sale"}
          onClose={pending ? () => {} : () => setAction("")}
        >
          <form onSubmit={update}>
            <div className={modalBody}>
              <p>
                This changes the recorded sale status. Complete any actual
                payment reversal separately.
              </p>
              <label className={fieldLabel}>
                Reason
                <textarea name="reason" required maxLength={300} />
              </label>
              {error && <p className={alert("danger")}>{error}</p>}
            </div>
            <footer className={modalFooter}>
              <button
                type="button"
                className={btn("secondary")}
                disabled={pending}
                onClick={() => setAction("")}
              >
                Keep sale
              </button>
              <button className={btn("danger")} disabled={pending}>
                {pending ? "Saving…" : "Confirm"}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </>
  );
}
