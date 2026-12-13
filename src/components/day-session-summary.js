"use client";
import { useEffect, useState } from "react";
import { AlertTriangle, Check, CheckCircle2 } from "lucide-react";
import { formatCurrency as currency, formatDate } from "@/lib/client";
import { reconciliationState } from "@/lib/day-closing";
import { alert, badge, cardPad, cx, sectionTitle, statCard, statLabel, statValue } from "@/components/ui/kit";

// The four stages of a business day (TabDayClosing): Open, Sell, Count, Close.
const daySteps = [
  ["Open", "Enter the opening cash"],
  ["Sell", "Review the drawer totals"],
  ["Count", "Count the cash in the drawer"],
  ["Close", "Remove cash and close"],
];
export function DaySteps({ current }) {
  return (
    <ol className="grid grid-cols-4 gap-2 md:gap-3" aria-label="Closing progress">
      {daySteps.map(([label, note], i) => {
        const n = i + 1,
          done = n < current;
        return (
          <li key={label} aria-current={n === current ? "step" : undefined} className="group flex min-w-0 items-center gap-2.5 max-md:flex-col max-md:gap-1.5 max-md:text-center">
            <span className={cx("inline-grid size-7.5 shrink-0 place-items-center rounded-full text-[13px] font-bold", n === current ? "bg-brand text-on-brand" : done ? "bg-brand-soft text-brand-ink" : "bg-track text-fg-2")}>
              {done ? <Check size={15} aria-hidden="true" /> : n}
            </span>
            <span className="flex min-w-0 flex-col">
              <b className="text-[13px] font-semibold text-fg-2 group-aria-[current=step]:text-fg">{label}</b>
              <small className="text-[12px] leading-snug text-fg-3 max-xl:hidden">{note}</small>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
export const sessionLabel = (d) => {
  const date = new Date(`${d.businessDate}T12:00:00+05:30`);
  const label = Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(date) : d.businessDate || "Date unavailable";
  return `${label}${d.sessionNumber ? ` · Session #${d.sessionNumber}` : ""}`;
};
export function duration(start, end) {
  const minutes = Math.max(
    0,
    Math.floor((new Date(end) - new Date(start)) / 60000),
  );
  return Number.isFinite(minutes)
    ? `${Math.floor(minutes / 60)}h ${minutes % 60}m`
    : "Unavailable";
}
export function SessionHeader({ day }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-fg-2">
      <b className="font-display text-[15px] font-semibold text-fg">{sessionLabel(day)}</b>
      <span>
        Opened {formatDate(day.openedAt)} · {day.openedBy?.name || "Unknown"}
      </span>
      <span>Running {duration(day.openedAt, now)}</span>
    </div>
  );
}
export function DifferenceBadge({ day, compact = false }) {
  const state = reconciliationState(day);
  const label = {
    BALANCED: "Balanced",
    SHORT: "Short",
    OVER: "Over",
    NEEDS_REVIEW: "Needs review",
  }[state];
  const Icon = state === "BALANCED" ? CheckCircle2 : AlertTriangle;
  return (
    <span
      role="status"
      className={cx(badge({ BALANCED: "brand", SHORT: "danger", OVER: "warning", NEEDS_REVIEW: "warning" }[state]), "whitespace-normal", !compact && "min-h-8 self-start px-3 text-[13px]")}
    >
      <Icon size={14} aria-hidden="true" />{" "}
      {compact || state === "NEEDS_REVIEW"
        ? label
        : state === "BALANCED"
          ? "Drawer balanced · ₹0.00 difference"
          : `${currency(Math.abs(day.difference))} ${label}`}
    </span>
  );
}
export function NegativeWarning({ day }) {
  return day.expectedCash < 0 ? (
    <div className={cx(alert("danger"), "flex flex-col gap-1 rounded-card p-4")} role="alert">
      <strong>Invalid drawer balance — review required</strong>
      <p className="leading-relaxed">
        Recorded cash out exceeds available drawer cash by{" "}
        {currency(Math.abs(day.expectedCash))}. This is an accounting or
        recording problem, not a physical drawer difference. Review expenses,
        refunds and cash movements. Closing is blocked until corrected.
      </p>
    </div>
  ) : null;
}
export function MoneyRows({ rows }) {
  return (
    <dl className="my-1 [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&>div]:border-b [&>div]:border-line-soft [&>div:last-child]:border-b-0 [&>div]:py-2.5 [&>div]:text-[14px] [&_dt]:text-fg-2 [&_dd]:m-0 [&_dd]:min-w-0 [&_dd]:text-right [&_dd]:font-semibold [&_dd]:tabular-nums [&_dd]:[overflow-wrap:anywhere]">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{currency(value ?? 0)}</dd>
        </div>
      ))}
    </dl>
  );
}
export function DrawerSummary({ day }) {
  return (
    <MoneyRows
      rows={[
        ["Opening float", day.openingCash],
        ["Cash sales", day.cashSales],
        ["Cash refunds", day.cashRefunds],
        ["Cash expenses", day.cashExpenses],
        ["Cash in", day.cashIn],
        ["Cash out", day.cashOut],
        ["Expected drawer", day.expectedCash],
      ]}
    />
  );
}
export function SessionMetrics({ day }) {
  return (
    <section aria-label="Drawer totals" className="grid grid-cols-2 gap-2.5 md:gap-3 min-[1000px]:grid-cols-5 md:max-[999px]:grid-cols-3">
      {[
        ["Opening float", day.openingCash],
        ["Cash sales", day.cashSales],
        [
          "Cash outflow",
          (day.cashExpenses || 0) + (day.cashRefunds || 0) + (day.cashOut || 0),
        ],
        ["Expected drawer", day.expectedCash],
        ["Total sales", day.totalSales],
      ].map(([label, value]) => (
        <article
          key={label}
          className={cx(statCard, label === "Expected drawer" && "border-brand/40 [&>strong]:text-brand-ink", label === "Total sales" && "max-md:col-span-2")}
        >
          <small className={statLabel}>{label}</small>
          <strong className={cx(statValue, "text-[20px] [overflow-wrap:anywhere]")}>{currency(value)}</strong>
        </article>
      ))}
    </section>
  );
}
export function PaymentSummary({ day }) {
  const methods = [
    ...new Set([
      "Cash",
      "UPI",
      "Card",
      ...(day.paymentBreakdown || []).map((p) => p._id),
    ]),
  ];
  return (
    <section className={cardPad}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={sectionTitle}>Payment summary</h2>
        <span className="text-[13px] text-fg-2">
          Total sales{" "}
          <b>
            {day.totalSales == null ? "Not recorded" : currency(day.totalSales)}
          </b>
        </span>
      </header>
      {day.paymentBreakdown ? (
        <MoneyRows
          rows={methods.map((method) => [
            method === "UPI"
              ? "GPay / UPI"
              : method === "Split"
                ? "Legacy split (allocation unavailable)"
                : method,
            day.paymentBreakdown.find((p) => p._id === method)?.total || 0,
          ])}
        />
      ) : (
        <p className="text-xs leading-relaxed text-fg-3">
          Payment breakdown was not saved for this older session.
        </p>
      )}
      <small className="mt-1 block text-xs leading-relaxed text-fg-3">
        Only cash payments contribute to drawer cash.
      </small>
    </section>
  );
}
export function CashMovements({ movements = [] }) {
  return (
    <section className="mt-4">
      <h2 className={cx(sectionTitle, "mb-1 text-[16px]")}>Drawer activity</h2>
      {movements.length ? (
        <ul className="max-h-90 overflow-y-auto">
          {movements.map((m) => (
            <li key={m._id} className="flex items-start justify-between gap-3 border-t border-line-soft py-3 text-[13px] [overflow-wrap:anywhere]">
              <div className="min-w-0">
                <b className="font-semibold">
                  {m.type === "IN" ? "Cash in" : "Cash out"} · {m.category}
                </b>
                <small className="mt-1 block text-xs text-fg-2">
                  {formatDate(m.createdAt)} · {m.createdBy?.name || "Unknown"}
                </small>
                {m.note && <p className="mt-1.5 whitespace-pre-wrap">{m.note}</p>}
              </div>
              <strong className={cx("whitespace-nowrap tabular-nums", m.type === "IN" ? "text-brand-ink" : "text-danger-ink")}>
                {m.type === "IN" ? "+" : "−"}
                {currency(m.amount)}
              </strong>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs leading-relaxed text-fg-3">No cash movements recorded.</p>
      )}
    </section>
  );
}
