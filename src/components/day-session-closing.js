"use client";
import { useRef, useState } from "react";
import { ArrowLeft, Calculator, Lock, Minus, Plus, RefreshCw } from "lucide-react";
import SegmentedTabs from "@/components/ui/segmented-tabs";
import { api, formatCurrency as currency } from "@/lib/client";
import { cents, money } from "@/lib/calculations";
import { useAuth } from "@/components/layout/app-shell";
import { settleOfflineSales } from "@/lib/offline/offline-sales";
import { denominations, denominationTotal, differenceReasons, validCash, validSession, cashDifference } from "@/lib/day-closing";
import { DrawerSum, DifferenceBadge, DaySteps } from "./day-session-summary";
import { alert, btn, control, cx, label as fieldLabel, pill, textarea } from "@/components/ui/kit";

const reasonText = {
  "Counting Error": "Counted wrong",
  "Unrecorded Cash Sale": "Sale not entered",
  "Unrecorded Cash Expense": "Expense not entered",
  "Change / Rounding Difference": "Change / rounding",
  "Opening Cash Error": "Start cash was wrong",
  Other: "Other",
};
const stepTitle = ["Close the day", "Count the cash", "Leave cash for tomorrow"];
const stepHint = [
  "Check today’s cash, then count the drawer.",
  "Count every note in the drawer before taking any out.",
  "Take out what goes to the bank or safe. The rest starts tomorrow.",
];

export default function ClosingFlow({ day, refreshing, onRefresh, onClosed }) {
  const [step, setStep] = useState(0),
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
  const { user } = useAuth();
  const lock = useRef(false);
  const counted = denominationTotal(counts),
    actual = mode === "denominations" ? counted : manual;
  const difference = validCash(actual) ? cashDifference(actual, day.expectedCash) : null;
  const validReason = difference === 0 || (reason && (reason !== "Other" || description.trim()));
  const canCount = validSession(day) && day.expectedCash >= 0 && !refreshing;
  const stale = step > 0 && reviewed?.reviewToken !== day.reviewToken;
  const canContinue = canCount && !stale && validCash(actual) && validReason;
  const validRemoval = validCash(removed) && cents(Number(removed)) <= cents(Number(actual));
  const float = validRemoval ? money(cents(Number(actual)) - cents(Number(removed))) : null;
  function setCount(d, value) {
    if (value === "" || (/^\d+$/.test(value) && Number(value) <= 100000)) setCounts((c) => ({ ...c, [d]: value }));
  }
  async function close() {
    if (lock.current || !canContinue || !validRemoval) return;
    lock.current = true;
    setPending(true);
    setError("");
    try {
      // Their cash is in this drawer: the day must not close without them.
      const waiting = await settleOfflineSales(user);
      if (waiting) throw new Error(`${waiting} offline ${waiting === 1 ? "bill" : "bills"} on this device must be sent before closing. Open New sale to see ${waiting === 1 ? "it" : "them"}.`);
      const result = await api("/day-sessions", {
        method: "POST",
        body: {
          action: "close",
          sessionId: day._id,
          actualCash: Number(actual),
          expectedCash: reviewed.expectedCash,
          reviewToken: reviewed.reviewToken,
          differenceReason: difference ? reason : undefined,
          differenceDescription: difference && reason === "Other" ? description.trim() : undefined,
          cashRemovedAtClosing: Number(removed),
          closingFloat: float,
          closingNote: note.trim(),
          ...(mode === "denominations"
            ? {
                denominationBreakdown: Object.fromEntries([...denominations, "coins"].map((d) => [d, Number(counts[d] || 0)])),
                denominationCount: counted,
              }
            : {}),
        },
      });
      onClosed(result);
    } catch (e) {
      setError(e.message);
      setStep(0);
      onRefresh();
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  const footer = "mt-1 flex flex-wrap justify-end gap-2.5 border-t border-line-soft pt-4 max-sm:[&>button]:min-h-12 max-sm:[&>button]:flex-1";
  return (
    <section aria-labelledby="close-title" className="flex min-w-0 flex-col gap-4 rounded-card border border-line bg-surface p-4 sm:p-6">
      <header className="flex items-start gap-3">
        <span className="inline-grid size-11 shrink-0 place-items-center rounded-control bg-brand text-on-brand" aria-hidden="true">
          {step === 2 ? <Lock size={20} /> : <Calculator size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="close-title" className="font-display text-[20px] font-semibold leading-tight text-fg">{stepTitle[step]}</h2>
          <p className="mt-0.5 text-[13px] text-fg-2">{stepHint[step]}</p>
        </div>
      </header>
      <DaySteps current={step + 2} />
      {stale && (
        <p className={alert("danger")} role="alert">
          Today’s totals changed while you were counting. Go back and check them before closing.
        </p>
      )}
      {error && (
        <p className={alert("danger")} role="alert">
          {error}
        </p>
      )}

      {step === 0 && (
        <>
          <div className="rounded-control bg-surface-2 px-4 py-2">
            <DrawerSum day={day} />
          </div>
          <div className={footer}>
            <button className={btn("secondary")} disabled={pending || refreshing} onClick={onRefresh}>
              <RefreshCw size={16} className={cx(refreshing && "animate-spin")} aria-hidden="true" />
              {refreshing ? "Updating…" : "Update totals"}
            </button>
            <button
              className={btn("primary")}
              disabled={!canCount}
              onClick={() => {
                setReviewed({ expectedCash: day.expectedCash, reviewToken: day.reviewToken });
                setStep(1);
              }}
            >
              <Calculator size={16} aria-hidden="true" />
              Start counting
            </button>
          </div>
        </>
      )}

      {step === 1 && (
        <>
          <SegmentedTabs
            id="count-mode"
            label="How to count"
            fill
            className="self-start"
            options={[
              ["denominations", "Count notes"],
              ["manual", "Type the total"],
            ]}
            value={mode}
            onChange={setMode}
          />
          {mode === "denominations" ? (
            <div className="flex flex-col rounded-card bg-surface-2 p-2 sm:p-3">
              {denominations.map((d) => {
                const n = Number(counts[d] || 0);
                return (
                  <div key={d} className="grid grid-cols-[56px_minmax(0,1fr)_minmax(72px,auto)] items-center gap-2 border-b border-line-soft px-1.5 py-1.5 last:border-b-0 sm:grid-cols-[64px_minmax(0,220px)_1fr] sm:gap-3">
                    <span className="inline-flex h-9 items-center justify-center rounded-md border border-line bg-surface font-display text-[14px] font-bold text-fg">₹{d}</span>
                    <span className="flex items-center gap-1">
                      <button type="button" aria-label={`One less ₹${d} note`} className="inline-grid size-11 shrink-0 place-items-center rounded-control text-fg-2 hover:enabled:bg-surface-3 disabled:opacity-35" disabled={!n} onClick={() => setCount(d, String(n - 1))}>
                        <Minus size={16} />
                      </button>
                      <input
                        aria-label={`Quantity of ₹${d} notes`}
                        type="number"
                        min="0"
                        max="100000"
                        step="1"
                        inputMode="numeric"
                        placeholder="0"
                        className={cx(control, "h-11 min-h-11 px-1 text-center font-semibold")}
                        value={counts[d] ?? ""}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => setCount(d, e.target.value)}
                      />
                      <button type="button" aria-label={`One more ₹${d} note`} className="inline-grid size-11 shrink-0 place-items-center rounded-control text-fg-2 hover:bg-surface-3" onClick={() => setCount(d, String(n + 1))}>
                        <Plus size={16} />
                      </button>
                    </span>
                    <b className={cx("text-right text-[14px] tabular-nums [overflow-wrap:anywhere]", n ? "text-fg" : "text-fg-4")}>{currency(d * n)}</b>
                  </div>
                );
              })}
              <div className="grid grid-cols-[56px_minmax(0,1fr)_minmax(72px,auto)] items-center gap-2 px-1.5 py-1.5 sm:grid-cols-[64px_minmax(0,220px)_1fr] sm:gap-3">
                <span className="text-center text-[13px] font-semibold text-fg-2">Coins</span>
                <input
                  aria-label="Total value of coins"
                  type="number"
                  min="0"
                  max="1000000"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="₹0"
                  className={cx(control, "h-11 min-h-11 text-center font-semibold")}
                  value={counts.coins ?? ""}
                  onChange={(e) => {
                    if (e.target.value === "" || validCash(e.target.value)) setCounts((c) => ({ ...c, coins: e.target.value }));
                  }}
                />
                <b className={cx("text-right text-[14px] tabular-nums", Number(counts.coins) ? "text-fg" : "text-fg-4")}>{currency(Number(counts.coins || 0))}</b>
              </div>
            </div>
          ) : (
            <label className={fieldLabel}>
              Cash counted in drawer (₹)
              <input
                className={cx(control, "figure h-14 text-[24px] font-semibold")}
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
          <dl className="grid grid-cols-2 gap-2 [&>div]:rounded-control [&>div]:border [&>div]:border-line [&>div]:px-3.5 [&>div]:py-3 [&_dt]:text-[12px] [&_dt]:text-fg-2 [&_dd]:m-0 [&_dd]:figure [&_dd]:text-[20px] [&_dd]:font-semibold [&_dd]:tabular-nums">
            <div>
              <dt>Should be</dt>
              <dd>{currency(reviewed?.expectedCash ?? day.expectedCash)}</dd>
            </div>
            <div className={cx(difference === 0 && "border-brand! bg-brand-soft", difference < 0 && "border-danger/50! bg-danger-soft", difference > 0 && "border-warning/50! bg-warning-soft")}>
              <dt>You counted</dt>
              <dd>{validCash(actual) ? currency(Number(actual)) : "—"}</dd>
            </div>
          </dl>
          {difference !== null && <DifferenceBadge day={{ ...day, difference }} />}
          {difference !== null && difference !== 0 && (
            <div className="flex flex-col gap-3 rounded-control border border-line p-3.5 animate-fade-in">
              <span id="difference-reason" className="text-[13px] font-semibold text-fg">
                Why is the cash {difference < 0 ? "short" : "extra"}?
              </span>
              <div className="flex flex-wrap gap-2" role="group" aria-labelledby="difference-reason">
                {differenceReasons.map((r) => (
                  <button key={r} type="button" className={pill} aria-pressed={reason === r} onClick={() => setReason(r)}>
                    {reasonText[r] || r}
                  </button>
                ))}
              </div>
              {reason === "Other" && (
                <label className={fieldLabel}>
                  Write what happened
                  <textarea required className={textarea} maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
                </label>
              )}
              <small className="text-[12px] leading-relaxed text-fg-3">Cash you added or took out during the day is already counted — use Add cash / Take out for those.</small>
            </div>
          )}
          <div className={footer}>
            <button className={btn("secondary")} onClick={() => setStep(0)}>
              <ArrowLeft size={16} aria-hidden="true" />
              Back
            </button>
            <button className={btn("primary")} disabled={!canContinue} onClick={() => setStep(2)}>
              Next: leave cash
            </button>
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <dl className="grid grid-cols-3 gap-2 rounded-control bg-surface-2 p-3 text-center [&_dt]:text-[12px] [&_dt]:text-fg-2 [&_dd]:m-0 [&_dd]:text-[15px] [&_dd]:font-semibold [&_dd]:tabular-nums [&_dd]:[overflow-wrap:anywhere]">
            <div>
              <dt>Should be</dt>
              <dd>{currency(reviewed.expectedCash)}</dd>
            </div>
            <div>
              <dt>Counted</dt>
              <dd>{currency(Number(actual))}</dd>
            </div>
            <div>
              <dt>Difference</dt>
              <dd className={cx(difference < 0 ? "text-danger-ink" : difference > 0 ? "text-warning" : "text-brand-ink")}>{currency(difference)}</dd>
            </div>
          </dl>
          <fieldset disabled={pending} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
            <label className={fieldLabel}>
              Cash to take out (₹)
              <input
                className={cx(control, "figure h-14 text-[22px] font-semibold")}
                type="number"
                min="0"
                max={Number(actual)}
                step="0.01"
                inputMode="decimal"
                value={removed}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setRemoved(e.target.value)}
              />
            </label>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Quick choices">
              {[
                ["Take it all", Number(actual)],
                ...(day.openingCash > 0 && day.openingCash < Number(actual)
                  ? [[`Leave ${currency(day.openingCash).replace(/\.00$/, "")} (today’s start)`, money(cents(Number(actual)) - cents(day.openingCash))]]
                  : []),
                ["Take nothing", 0],
              ].map(([text, value]) => (
                <button key={text} type="button" className={pill} aria-pressed={validCash(removed) && cents(Number(removed)) === cents(value)} onClick={() => setRemoved(String(value))}>
                  {text}
                </button>
              ))}
            </div>
            {!validRemoval && <p className={alert("danger")}>You can take out between ₹0 and the {currency(Number(actual))} you counted.</p>}
            <div className="flex items-center justify-between gap-3 rounded-card border-2 border-brand/40 bg-brand-soft px-4 py-3.5">
              <span className="text-[14px] font-semibold text-brand-ink">
                Left in drawer for tomorrow
                <small className="block text-[12px] font-normal text-fg-2">Tomorrow starts with this amount</small>
              </span>
              <strong className="figure text-[24px] font-bold tabular-nums text-brand-ink">{currency(float ?? 0)}</strong>
            </div>
            <label className={fieldLabel}>
              Note for the day (optional)
              <textarea className={textarea} maxLength={500} placeholder="Anything the owner should know" value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </fieldset>
          <div className={footer}>
            <button className={btn("secondary")} disabled={pending} onClick={() => setStep(1)}>
              <ArrowLeft size={16} aria-hidden="true" />
              Back
            </button>
            <button className={btn("primary")} disabled={pending || !canContinue || !validRemoval} onClick={close}>
              <Lock size={16} aria-hidden="true" />
              {pending ? "Closing…" : "Close the day"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
