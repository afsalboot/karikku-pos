"use client";
import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/hooks/useData";
import { api, formatDate } from "@/lib/client";
import { ErrorBanner, PageHeading } from "@/components/ui/shared";
import { useDelayed } from "@/components/ui/use-media";
import { validSession } from "@/lib/day-closing";
import Modal from "@/components/modal";
import OpenDay from "./day-session-opening";
import MovementModal from "./day-session-movement";
import ClosingFlow from "./day-session-closing";
import SessionHistory from "./day-session-history";
import {
  SessionHeader,
  SessionMetrics,
  PaymentSummary,
  CashMovements,
  NegativeWarning,
  MoneyRows,
  DifferenceBadge,
} from "./day-session-summary";
import { alert, badge, btn, cardPad, cx, modalBody, modalFooter, pageStack, skeleton } from "@/components/ui/kit";
export default function DayClosingWorkspace() {
  const result = useData("/day-sessions?limit=1"),
    day = result.data?.current;
  const [pending, setPending] = useState(false),
    [success, setSuccess] = useState(null),
    [movement, setMovement] = useState(false);
  const lock = useRef(false);
  const slow = useDelayed(result.loading);
  async function open(values) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    try {
      await api("/day-sessions", {
        method: "POST",
        body: { action: "open", ...values },
      });
      toast.success("Business day opened");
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
      <PageHeading
        title="Day closing"
        description={
          day
            ? "Count the drawer and close the day"
            : "Open the counter with the cash in the drawer"
        }
      >
        {day && (
          <span className={cx(badge(day ? "brand" : "neutral"), "min-h-8 px-3 text-[13px]")}>
            <span className={cx("size-2 rounded-full", day ? "bg-brand" : "bg-fg-4")} aria-hidden="true" />
            {day ? "Day open" : "No day open"}
          </span>
        )}
      </PageHeading>
      {result.error ? (
        <ErrorBanner message={result.error} retry={result.refresh} />
      ) : result.loading ? (
        <div role="status" aria-label="Loading session" className="flex flex-col gap-3">
          {slow && (
            <>
              <i className={cx(skeleton, "block h-6 w-64")} />
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <i key={i} className={cx(skeleton, "block h-20")} />
                ))}
              </div>
              <i className={cx(skeleton, "block h-72")} />
            </>
          )}
        </div>
      ) : day ? (
        <>
          <SessionHeader day={day} />
          {!validSession(day) && (
            <p className={alert("danger")} role="alert">
              Session data is invalid. Refresh before closing.
            </p>
          )}
          <SessionMetrics day={day} />
          <NegativeWarning day={day} />
          <div className="grid items-start gap-5 min-[1100px]:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] [&>*]:min-w-0">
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
            <div className="flex flex-col gap-5">
              <PaymentSummary day={day} />
              <section className={cardPad}>
                <button
                  className={cx(btn("secondary"), "w-full")}
                  disabled={result.refreshing}
                  onClick={() => setMovement(true)}
                >
                  <Plus size={16} aria-hidden="true" />
                  Add cash movement
                </button>
                <CashMovements movements={day.movements} />
              </section>
            </div>
          </div>
        </>
      ) : (
        <OpenDay
          key={result.data?.previous?._id || "first"}
          previous={result.data?.previous}
          pending={pending || result.refreshing}
          onOpen={open}
        />
      )}
      <SessionHistory version={day?._id || success?._id || "initial"} />
      {movement && day && (
        <MovementModal
          day={day}
          onClose={() => setMovement(false)}
          onSaved={() => {
            setMovement(false);
            result.refresh();
          }}
        />
      )}
      {success && (
        <Modal title="Day closed successfully" onClose={() => setSuccess(null)}>
          <div className={cx(modalBody, "gap-3 [overflow-wrap:anywhere] [&>p]:text-[13px] [&>p]:text-fg-2")}>
            <MoneyRows
              rows={[
                ["Expected cash", success.expectedCash],
                ["Counted cash", success.actualCash],
                ["Difference", success.difference],
                ["Cash removed", success.cashRemovedAtClosing],
                ["Closing float", success.closingFloat],
              ]}
            />
            <DifferenceBadge day={success} />
            <p>Closed by {success.closedBy?.name || "Unknown"}</p>
            <p>Closed at {formatDate(success.closedAt)}</p>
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
