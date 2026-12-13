"use client";
import Select from "@/components/ui/select";
import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { api, formatCurrency as currency } from "@/lib/client";
import { cents, money } from "@/lib/calculations";
import {
  denominations,
  denominationTotal,
  differenceReasons,
  validCash,
  validSession,
  cashDifference,
} from "@/lib/day-closing";
import {
  DrawerSummary,
  DifferenceBadge,
  DaySteps,
  MoneyRows,
  sessionLabel,
} from "./day-session-summary";
import { alert, btn, cardPad, control, cx, label as fieldLabel, sectionTitle, textarea } from "@/components/ui/kit";
export default function ClosingFlow({ day, refreshing, onRefresh, onClosed }) {
  const [step, setStep] = useState(1),
    [mode, setMode] = useState("denominations"),
    [counts, setCounts] = useState({}),
    [manual, setManual] = useState("");
  const [reason, setReason] = useState(""),
    [description, setDescription] = useState(""),
    [removed, setRemoved] = useState("0"),
    [note, setNote] = useState("");
  const [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const [reviewed, setReviewed] = useState(null);
  const lock = useRef(false);
  const counted = denominationTotal(counts),
    actual = mode === "denominations" ? counted : manual;
  const difference = validCash(actual)
    ? cashDifference(actual, day.expectedCash)
    : null;
  const validReason =
    difference === 0 || (reason && (reason !== "Other" || description.trim()));
  const canCount = validSession(day) && day.expectedCash >= 0 && !refreshing;
  const stale = step > 1 && reviewed?.reviewToken !== day.reviewToken;
  const canContinue = canCount && !stale && validCash(actual) && validReason;
  const validRemoval =
    validCash(removed) && cents(Number(removed)) <= cents(Number(actual));
  const float = validRemoval
    ? money(cents(Number(actual)) - cents(Number(removed)))
    : null;
  async function close() {
    if (lock.current || !canContinue || !validRemoval) return;
    lock.current = true;
    setPending(true);
    setError("");
    try {
      const result = await api("/day-sessions", {
        method: "POST",
        body: {
          action: "close",
          sessionId: day._id,
          actualCash: Number(actual),
          expectedCash: reviewed.expectedCash,
          reviewToken: reviewed.reviewToken,
          differenceReason: difference ? reason : undefined,
          differenceDescription:
            difference && reason === "Other" ? description.trim() : undefined,
          cashRemovedAtClosing: Number(removed),
          closingFloat: float,
          closingNote: note.trim(),
          ...(mode === "denominations"
            ? {
                denominationBreakdown: Object.fromEntries(
                  [...denominations, "coins"].map((d) => [
                    d,
                    Number(counts[d] || 0),
                  ]),
                ),
                denominationCount: counted,
              }
            : {}),
        },
      });
      onClosed(result);
    } catch (e) {
      setError(e.message);
      setStep(1);
      onRefresh();
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  return (
    <section className={cx(cardPad, "flex flex-col gap-4")}>
      {stale && <p className={alert("danger")} role="alert">Drawer totals changed. Go back to Review session and check the cash count before closing.</p>}
      <DaySteps current={step + 1} />
      {error && (
        <p className={alert("danger")} role="alert">
          {error}
        </p>
      )}
      {step === 1 && (
        <>
          <h2 className={cx(sectionTitle, "border-t border-line-soft pt-4")}>Review session</h2>
          <DrawerSummary day={day} />
          <div className="mt-1 flex flex-wrap justify-end gap-2.5 border-t border-line-soft pt-4 max-sm:[&>button]:w-full max-sm:[&>button]:min-h-12">
            <button
              className={btn("secondary")}
              disabled={pending || refreshing}
              onClick={onRefresh}
            >
              <RefreshCw size={16} />
              {refreshing ? "Refreshing…" : "Refresh totals"}
            </button>
            <button
              className={btn("primary")}
              disabled={!canCount}
              onClick={() => {
                setReviewed({
                  expectedCash: day.expectedCash,
                  reviewToken: day.reviewToken,
                });
                setStep(2);
              }}
            >
              Continue to cash count
            </button>
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <header className="border-t border-line-soft pt-4">
            <h2 className={sectionTitle}>Count cash</h2>
            <p className="mt-1 text-[13px] text-fg-2">Count the drawer before removing any cash.</p>
          </header>
          <label className={fieldLabel}>
            Counting method
            <Select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="denominations">
                Denomination count (recommended)
              </option>
              <option value="manual">Manual actual cash</option>
            </Select>
          </label>
          {mode === "denominations" ? (
            <div className="flex flex-col gap-2 rounded-card bg-surface-2 p-3 sm:p-4 [&>label]:grid [&>label]:grid-cols-[58px_minmax(55px,1fr)_minmax(80px,1fr)] [&>label]:items-center [&>label]:gap-3 [&>label]:text-[14px] [&>label>span]:font-semibold [&_input]:bg-surface [&_input]:text-center [&_b]:text-right [&_b]:tabular-nums [&_b]:[overflow-wrap:anywhere] [&>p]:mt-1 [&>p]:flex [&>p]:items-baseline [&>p]:justify-between [&>p]:border-t [&>p]:border-line [&>p]:pt-3 [&>p]:text-[14px] [&>p]:font-semibold [&>p>strong]:font-display [&>p>strong]:text-[22px]">
              {denominations.map((d) => (
                <label key={d}>
                  <span>₹{d} ×</span>
                  <input
                    aria-label={`Quantity of ₹${d} notes`}
                    type="number"
                    min="0"
                    max="100000"
                    step="1"
                    inputMode="numeric"
                    value={counts[d] ?? ""}
                    onChange={(e) => {
                      if (
                        e.target.value === "" ||
                        (/^\d+$/.test(e.target.value) &&
                          Number(e.target.value) <= 100000)
                      )
                        setCounts({ ...counts, [d]: e.target.value });
                    }}
                  />
                  <b>{currency(d * Number(counts[d] || 0))}</b>
                </label>
              ))}
              <label>
                <span>Coins</span>
                <input
                  aria-label="Total value of coins"
                  type="number"
                  min="0"
                  max="1000000"
                  step="0.01"
                  inputMode="decimal"
                  value={counts.coins ?? ""}
                  onChange={(e) => {
                    if (e.target.value === "" || validCash(e.target.value))
                      setCounts({ ...counts, coins: e.target.value });
                  }}
                />
                <b>{currency(Number(counts.coins || 0))}</b>
              </label>
              <p>
                Total counted <strong>{currency(counted)}</strong>
              </p>
            </div>
          ) : (
            <label className={fieldLabel}>
              Actual counted cash (₹)
              <input
                className={cx(control, "figure h-14 text-[22px] font-semibold")}
                type="number"
                min="0"
                max="1000000"
                step="0.01"
                inputMode="decimal"
                value={manual}
                onChange={(e) => setManual(e.target.value)}
              />
            </label>
          )}
          {difference !== null && (
            <DifferenceBadge day={{ ...day, difference }} />
          )}
          {difference !== null && difference !== 0 && (
            <div className="flex flex-col gap-3">
              <label className={fieldLabel}>
                Reason for difference *
                <Select
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                >
                  <option value="">Choose a reason</option>
                  {differenceReasons.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </Select>
              </label>
              {reason === "Other" && (
                <label className={fieldLabel}>
                  Describe the difference *
                  <textarea
                    required
                    className={textarea}
                    maxLength={300}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </label>
              )}
              <small className="text-xs leading-relaxed text-fg-3">
                Record normal cash in and cash out separately as drawer
                movements.
              </small>
            </div>
          )}
          <div className="mt-1 flex flex-wrap justify-end gap-2.5 border-t border-line-soft pt-4 max-sm:[&>button]:w-full max-sm:[&>button]:min-h-12">
            <button className={btn("secondary")} onClick={() => setStep(1)}>
              Back
            </button>
            <button
              className={btn("primary")}
              disabled={!canContinue}
              onClick={() => setStep(3)}
            >
              Continue to closing
            </button>
          </div>
        </>
      )}
      {step === 3 && (
        <>
          <header className="border-t border-line-soft pt-4">
            <h2 className={sectionTitle}>Close session</h2>
            <p className="mt-1 text-[13px] text-fg-2">{sessionLabel(day)}</p>
          </header>
          <MoneyRows
            rows={[
              ["Expected cash", reviewed.expectedCash],
              ["Actual counted cash", Number(actual)],
              ["Difference", difference],
            ]}
          />
          <DifferenceBadge day={{ ...day, difference }} />
          <fieldset disabled={pending} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
            <h3 className={cx(sectionTitle, "mt-2 text-[16px]")}>Drawer after closing</h3>
            <label className={fieldLabel}>
              Cash removed (₹)
              <input
                className={cx(control, "figure text-[18px] font-semibold md:max-w-[260px]")}
                type="number"
                min="0"
                max={Number(actual)}
                step="0.01"
                value={removed}
                onChange={(e) => setRemoved(e.target.value)}
              />
            </label>
            {!validRemoval && (
              <p className={alert("danger")}>
                Cash removed must be between zero and actual counted cash.
              </p>
            )}
            <MoneyRows rows={[["Closing float", float ?? 0]]} />
            <small className="text-xs leading-relaxed text-fg-3">
              Closing float = actual counted cash − cash removed. This becomes
              the suggested opening cash.
            </small>
            <label className={fieldLabel}>
              Closing note
              <textarea
                className={textarea}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </fieldset>
          <div className="mt-1 flex flex-wrap justify-end gap-2.5 border-t border-line-soft pt-4 max-sm:[&>button]:w-full max-sm:[&>button]:min-h-12">
            <button
              className={btn("secondary")}
              disabled={pending}
              onClick={() => setStep(2)}
            >
              Back
            </button>
            <button
              className={btn("secondary")}
              disabled={pending}
              onClick={() => setStep(1)}
            >
              Cancel
            </button>
            <button
              className={btn("primary")}
              disabled={pending || !canContinue || !validRemoval}
              onClick={close}
            >
              {pending ? "Closing…" : "Confirm & close day"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
