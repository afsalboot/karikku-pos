"use client";
import { useState } from "react";
import { History, Sunrise } from "lucide-react";
import { cents } from "@/lib/calculations";
import { validCash } from "@/lib/day-closing";
import { formatCurrency as currency } from "@/lib/client";
import { DaySteps, MoneyRows, clock, dayName } from "./day-session-summary";
import { btn, control, cx, hint, label as fieldLabel, pill } from "@/components/ui/kit";

// Start the day: count the drawer, confirm the starting cash. When it is not
// what was left at the last close, say why.
const reasons = [
  ["Float changed by administrator", "Owner changed it"],
  ["Cash manually added", "Cash added"],
  ["Previous float unavailable", "Last amount unknown"],
  ["Correction", "Fixing a mistake"],
  ["Other", "Other"],
];
export default function OpenDay({ previous, pending, onOpen }) {
  const hasFloat = Number.isFinite(previous?.closingFloat);
  const [cash, setCash] = useState(String(hasFloat ? previous.closingFloat : 0));
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const adjusted = hasFloat && validCash(cash) && cents(Number(cash)) !== cents(previous.closingFloat);
  const busy = pending || !validCash(cash) || (adjusted && (!reason || (reason === "Other" && !other.trim())));
  return (
    <section className="grid min-w-0 items-start gap-4 min-[960px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <form
        className="flex min-w-0 flex-col gap-5 rounded-card border border-line bg-surface p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          onOpen({
            openingCash: Number(cash),
            ...(adjusted ? { openingAdjustmentReason: reason === "Other" ? other.trim() : reason } : {}),
          });
        }}
      >
        <header className="flex items-start gap-3">
          <span className="inline-grid size-12 shrink-0 place-items-center rounded-card bg-accent/25 text-fg" aria-hidden="true">
            <Sunrise size={24} />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-[22px] font-semibold leading-tight text-fg md:text-[24px]">Start the day</h2>
            <p className="mt-0.5 text-[14px] text-fg-2">Count the cash in the drawer, then start selling.</p>
          </div>
        </header>
        <DaySteps current={1} />
        <fieldset disabled={pending} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
          <label className={fieldLabel}>
            Cash in drawer to start (₹)
            <span className="relative block">
              <span className="pointer-events-none absolute inset-y-0 left-4 grid place-items-center font-display text-[26px] font-semibold text-fg-3 before:content-['₹']" aria-hidden="true" />
              <input
                type="number"
                min="0"
                max="1000000"
                step="0.01"
                inputMode="decimal"
                required
                className={cx(control, "figure h-16 border-2! border-brand! pl-11 text-[28px] font-semibold shadow-[var(--shadow-ring)]!")}
                value={cash}
                onChange={(e) => setCash(e.target.value)}
                onFocus={(e) => e.target.select()}
              />
            </span>
          </label>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Quick amounts">
            {hasFloat && (
              <button type="button" className={pill} aria-pressed={!adjusted} onClick={() => { setCash(String(previous.closingFloat)); setReason(""); }}>
                Left last time · {currency(previous.closingFloat)}
              </button>
            )}
            {[0, 500, 1000, 2000].filter((v) => !hasFloat || v !== previous.closingFloat).map((v) => (
              <button key={v} type="button" className={pill} aria-pressed={validCash(cash) && Number(cash) === v && (!hasFloat || adjusted)} onClick={() => setCash(String(v))}>
                {currency(v).replace(/\.00$/, "")}
              </button>
            ))}
          </div>
          {hasFloat && !adjusted && <small className={hint}>Same as the cash left in the drawer at the last close.</small>}
          {adjusted && (
            <div className="flex flex-col gap-3 rounded-control border border-warning/40 bg-warning-soft/60 p-3.5 animate-fade-in">
              <p className="text-[13px] font-semibold text-fg">
                This is {currency(Math.abs(Number(cash) - previous.closingFloat))} {Number(cash) > previous.closingFloat ? "more" : "less"} than the {currency(previous.closingFloat)} left last time. Why?
              </p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Why is it different?">
                {reasons.map(([value, text]) => (
                  <button key={value} type="button" className={pill} aria-pressed={reason === value} onClick={() => setReason(value)}>
                    {text}
                  </button>
                ))}
              </div>
              {reason === "Other" && (
                <label className={fieldLabel}>
                  Write the reason
                  <input required maxLength={300} className={control} value={other} onChange={(e) => setOther(e.target.value)} />
                </label>
              )}
            </div>
          )}
        </fieldset>
        <button className={cx(btn("primary", "lg"), "w-full md:w-auto md:self-start md:px-10")} disabled={busy}>
          <Sunrise size={18} aria-hidden="true" />
          {pending ? "Starting…" : "Start the day"}
        </button>
      </form>
      <aside className="flex min-w-0 flex-col gap-2 rounded-card border border-line bg-surface p-5">
        <header className="flex items-center gap-3">
          <span className="inline-grid size-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand-ink" aria-hidden="true">
            <History size={19} />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-[17px] font-semibold text-fg">Last close</h3>
            {previous && (
              <p className="text-[13px] text-fg-2">
                {dayName(previous)} · closed {clock(previous.closedAt)}
              </p>
            )}
          </div>
        </header>
        {previous ? (
          <>
            <MoneyRows
              rows={[
                ["Cash counted", previous.actualCash],
                ...(hasFloat
                  ? [
                      ["Taken out", previous.cashRemovedAtClosing],
                      ["Left in drawer", previous.closingFloat],
                    ]
                  : []),
              ]}
            />
            {!hasFloat && <p className={hint}>This older day did not save how much was left. Count the drawer and enter it.</p>}
          </>
        ) : (
          <p className={hint}>This is your first day. Enter the cash you are putting in the drawer — it can be ₹0.</p>
        )}
      </aside>
    </section>
  );
}
