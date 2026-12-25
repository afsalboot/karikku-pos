"use client";
import { useRef, useState } from "react";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CheckCircle2, CreditCard } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { useData } from "@/hooks/useData";
import { api, formatCurrency as currency } from "@/lib/client";
import { ErrorBanner, PageHeading } from "@/components/ui/shared";
import { useDelayed } from "@/components/ui/use-media";
import { validSession } from "@/lib/day-closing";
import Modal from "@/components/modal";
import OpenDay from "./day-session-opening";
import MovementModal from "./day-session-movement";
import ClosingFlow from "./day-session-closing";
import SessionHistory from "./day-session-history";
import { OpenBanner, PaymentSplit, CashMovements, NegativeWarning, MoneyRows, DifferenceBadge, Panel, clock, dayName } from "./day-session-summary";
import { alert, badge, btn, cx, modalBody, modalFooter, pageStack, skeleton } from "@/components/ui/kit";

// Cash register: start the day with the drawer cash, add or take out cash during
// the day, count and close at night, and look back at past days.
export default function DayClosingWorkspace() {
  const result = useData("/day-sessions?limit=1"),
    day = result.data?.current;
  const [pending, setPending] = useState(false),
    [success, setSuccess] = useState(null),
    [movement, setMovement] = useState(null);
  const lock = useRef(false);
  const slow = useDelayed(result.loading);
  async function open(values) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    try {
      await api("/day-sessions", { method: "POST", body: { action: "open", ...values } });
      toast.success("Day started — happy selling!");
      result.refresh();
    } catch (e) {
      toast.error(e.message);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  return (
    <div className={pageStack}>
      <PageHeading title="Cash register" description={day ? "Add or take out cash during the day, then count and close." : "Start the day with the cash in the drawer."}>
        {!result.loading && !result.error && !day && (
          <span className={cx(badge(day ? "brand" : "neutral"), "min-h-8 px-3 text-[13px]")}>
            <span className={cx("size-2 rounded-full", day ? "animate-pulse bg-brand" : "bg-fg-4")} aria-hidden="true" />
            {day ? "Shop open" : "Shop closed"}
          </span>
        )}
      </PageHeading>
      {result.error ? (
        <ErrorBanner message={result.error} retry={result.refresh} />
      ) : result.loading ? (
        <div role="status" aria-label="Loading day" className="flex flex-col gap-3">
          {slow && (
            <>
              <i className={cx(skeleton, "block h-44 rounded-card")} />
              <div className="grid gap-3 min-[1100px]:grid-cols-[1.2fr_1fr]">
                <i className={cx(skeleton, "block h-80")} />
                <i className={cx(skeleton, "block h-80")} />
              </div>
            </>
          )}
        </div>
      ) : day ? (
        <>
          <OpenBanner day={day} />
          {!validSession(day) && (
            <p className={alert("danger")} role="alert">
              Today’s numbers did not load correctly. Refresh the page before closing.
            </p>
          )}
          <NegativeWarning day={day} />
          {result.data.unpaid?.orders > 0 && (
            <p className={cx(alert("warning"), "unpaid-warning")}>
              <span>
                {result.data.unpaid.orders} {result.data.unpaid.orders === 1 ? "order is" : "orders are"} not paid yet ({currency(result.data.unpaid.total)}). <Link className="font-semibold underline underline-offset-4" href="/pos">Open New sale</Link> to take the payment or cancel {result.data.unpaid.orders === 1 ? "it" : "them"} before you close. Money taken later counts on the day it is paid.
              </span>
            </p>
          )}
          <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] [&>*]:min-w-0">
            <ClosingFlow
              key={day._id}
              day={day}
              refreshing={result.refreshing}
              onRefresh={result.refresh}
              onClosed={(closed) => {
                setSuccess(closed);
                result.refresh();
              }}
            />
            <div className="flex flex-col gap-4">
              <Panel icon={ArrowLeftRight} title="Cash added & taken out" hint="Change, bank deposits, owner cash">
                <div className="mb-1 grid grid-cols-2 gap-2">
                  <button className={btn("secondary")} disabled={result.refreshing} onClick={() => setMovement("IN")}>
                    <ArrowDownLeft size={16} className="text-brand-ink" aria-hidden="true" />
                    Add cash
                  </button>
                  <button className={btn("secondary")} disabled={result.refreshing} onClick={() => setMovement("OUT")}>
                    <ArrowUpRight size={16} className="text-danger-ink" aria-hidden="true" />
                    Take out
                  </button>
                </div>
                <CashMovements movements={day.movements} />
              </Panel>
              <Panel icon={CreditCard} title="How customers paid" hint={`${currency(day.totalSales ?? 0)} in sales today`}>
                <PaymentSplit day={day} />
              </Panel>
            </div>
          </div>
        </>
      ) : (
        <OpenDay key={result.data?.previous?._id || "first"} previous={result.data?.previous} pending={pending || result.refreshing} onOpen={open} />
      )}
      <SessionHistory version={day?._id || success?._id || "initial"} />
      {movement && day && (
        <MovementModal
          day={day}
          initialType={movement}
          onClose={() => setMovement(null)}
          onSaved={() => {
            setMovement(null);
            result.refresh();
          }}
        />
      )}
      {success && (
        <Modal title="Day closed" description={`${dayName(success)} · closed ${clock(success.closedAt)} by ${success.closedBy?.name || "Unknown"}`} onClose={() => setSuccess(null)}>
          <div className={cx(modalBody, "gap-4 [overflow-wrap:anywhere]")}>
            <div className="flex flex-col items-center gap-2 rounded-card bg-brand-soft px-4 py-5 text-center">
              <CheckCircle2 size={40} className="text-brand animate-fade-in" aria-hidden="true" />
              <p className="text-[13px] text-fg-2">Left in drawer for tomorrow</p>
              <strong className="figure text-[30px] font-bold leading-none tabular-nums text-brand-ink">{currency(success.closingFloat ?? 0)}</strong>
            </div>
            <MoneyRows
              rows={[
                ["Should have been", success.expectedCash],
                ["Counted", success.actualCash],
                ["Difference", success.difference],
                ["Taken out", success.cashRemovedAtClosing],
              ]}
            />
            <DifferenceBadge day={success} />
          </div>
          <footer className={modalFooter}>
            <button className={btn("primary")} onClick={() => setSuccess(null)}>
              Done
            </button>
          </footer>
        </Modal>
      )}
    </div>
  );
}
