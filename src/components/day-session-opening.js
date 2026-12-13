"use client";
import Select from "@/components/ui/select";
import { useState } from "react";
import { cents } from "@/lib/calculations";
import { validCash } from "@/lib/day-closing";
import { formatCurrency as currency, formatDate } from "@/lib/client";
import { DaySteps, MoneyRows, sessionLabel } from "./day-session-summary";
import { badge, btn, cardPad, control, cx, hint, label as fieldLabel } from "@/components/ui/kit";
export default function OpenDay({ previous, pending, onOpen }) {
  const hasFloat = Number.isFinite(previous?.closingFloat);
  const [cash, setCash] = useState(
    String(hasFloat ? previous.closingFloat : 0),
  );
  const [reason, setReason] = useState("");
  const [other, setOther] = useState("");
  const adjusted =
    hasFloat && cents(Number(cash)) !== cents(previous.closingFloat);
  const busy =
    pending ||
    !validCash(cash) ||
    (adjusted && (!reason || (reason === "Other" && !other.trim())));
  return (
    <section className={cx(cardPad, "flex flex-col gap-5")}>
      <header className="flex flex-col items-start gap-2">
        <span className={badge("neutral")}>No day open</span>
        <h2 className="font-display text-[22px] font-semibold leading-tight text-fg md:text-[24px]">Open today’s counter</h2>
        <p className="text-[14px] text-fg-2">Count the drawer and enter the cash to start.</p>
      </header>
      <DaySteps current={1} />
      <div className="grid items-start gap-5 min-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            onOpen({
              openingCash: Number(cash),
              ...(adjusted
                ? {
                    openingAdjustmentReason:
                      reason === "Other" ? other.trim() : reason,
                  }
                : {}),
            });
          }}
        >
          <fieldset disabled={pending} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
            <label className={fieldLabel}>
              Opening cash (₹)
              <input
                type="number"
                min="0"
                max="1000000"
                step="0.01"
                inputMode="decimal"
                required
                className={cx(control, "figure h-15 border-2! border-brand! text-[26px] font-semibold shadow-[var(--shadow-ring)]! md:max-w-[260px]")}
                value={cash}
                onChange={(e) => setCash(e.target.value)}
              />
            </label>
            {hasFloat && !adjusted && (
              <small className={hint}>Using the previous closing float</small>
            )}
            {adjusted && (
              <>
                <label className={fieldLabel}>
                  Opening adjustment reason *
                  <Select
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  >
                    <option value="">Choose a reason</option>
                    {[
                      "Float changed by administrator",
                      "Cash manually added",
                      "Previous float unavailable",
                      "Correction",
                      "Other",
                    ].map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </Select>
                </label>
                {reason === "Other" && (
                  <label className={fieldLabel}>
                    Describe the adjustment
                    <input
                      required
                      maxLength={300}
                      className={control}
                      value={other}
                      onChange={(e) => setOther(e.target.value)}
                    />
                  </label>
                )}
              </>
            )}
          </fieldset>
          <button className={cx(btn("primary", "lg"), "w-full md:w-auto md:self-start md:px-8")} disabled={busy}>
            {pending ? "Opening…" : "Open day"}
          </button>
        </form>
        <aside className="flex flex-col gap-2 rounded-card bg-surface-2 p-4">
          {previous ? (
            <>
              <h3 className="text-[13px] font-semibold text-fg-2">Last session</h3>
              <p className="font-display text-[15px] font-semibold text-fg">{sessionLabel(previous)}</p>
              <small className={hint}>Closed {formatDate(previous.closedAt)}</small>
              <MoneyRows
                rows={[
                  ["Cash counted", previous.actualCash],
                  ...(hasFloat
                    ? [
                        ["Cash removed at closing", previous.cashRemovedAtClosing],
                        ["Closing float", previous.closingFloat],
                      ]
                    : []),
                ]}
              />
              {hasFloat ? (
                <button
                  type="button"
                  className={cx(btn("secondary"), "self-start")}
                  disabled={pending}
                  onClick={() => {
                    setCash(String(previous.closingFloat));
                    setReason("");
                  }}
                >
                  Use {currency(previous.closingFloat)}
                </button>
              ) : (
                <p className={hint}>
                  Closing float was not recorded for this older session. Enter
                  the cash available in the drawer.
                </p>
              )}
            </>
          ) : (
            <p className={hint}>
              Your first session starts with zero opening cash. Enter the float
              available in the drawer.
            </p>
          )}
        </aside>
      </div>
    </section>
  );
}
