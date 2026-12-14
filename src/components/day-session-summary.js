"use client";
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Check, CheckCircle2 } from "lucide-react";
import { formatCurrency as currency, formatDate } from "@/lib/client";
import { reconciliationState } from "@/lib/day-closing";
import AnimatedNumber from "@/components/ui/animated-number";
import { alert, badge, cx } from "@/components/ui/kit";

// Shared pieces of the Cash register screen: the progress strip, the "cash in
// the drawer" sum, payment split, drawer activity and the result badge.

const daySteps = [
  ["Start", "Cash to start with"],
  ["Sell", "Take orders all day"],
  ["Count", "Count the drawer"],
  ["Close", "Lock the day"],
];
export function DaySteps({ current }) {
  return (
    <ol className="grid grid-cols-4 gap-1.5" aria-label="Day progress">
      {daySteps.map(([label, note], i) => {
        const n = i + 1,
          done = n < current,
          on = n === current;
        return (
          <li key={label} aria-current={on ? "step" : undefined} className="flex min-w-0 flex-col gap-1.5">
            <span className={cx("h-1.5 rounded-full transition-colors duration-500", done ? "bg-brand" : on ? "bg-brand/55" : "bg-track")} aria-hidden="true" />
            <span className="flex min-w-0 items-center gap-1.5">
              <span className={cx("inline-grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold", done ? "bg-brand text-on-brand" : on ? "bg-brand-soft text-brand-ink" : "bg-track text-fg-3")}>
                {done ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : n}
              </span>
              <b className={cx("truncate text-[13px] font-semibold", on || done ? "text-fg" : "text-fg-3")}>{label}</b>
            </span>
            <small className="truncate text-[12px] text-fg-3 max-md:hidden">{note}</small>
          </li>
        );
      })}
    </ol>
  );
}

const dateOf = (d) => new Date(`${d.businessDate}T12:00:00+05:30`);
export const sessionLabel = (d) => {
  const date = dateOf(d);
  const label = Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(date) : d.businessDate || "Date unavailable";
  return `${label}${d.sessionNumber ? ` · Session #${d.sessionNumber}` : ""}`;
};
// "Tue, 15 Dec" for headings.
export const dayName = (d) => {
  const date = dateOf(d);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(date)
    : d.businessDate || "Unknown day";
};
export const clock = (v) =>
  v && Number.isFinite(Date.parse(v)) ? new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(v)) : "—";
export function duration(start, end) {
  const minutes = Math.max(0, Math.floor((new Date(end) - new Date(start)) / 60000));
  if (!Number.isFinite(minutes)) return "Unavailable";
  const h = Math.floor(minutes / 60);
  return h ? `${h}h ${minutes % 60}m` : `${minutes}m`;
}

// Result of a count, in plain words.
export const resultText = { BALANCED: "Matched", SHORT: "Short", OVER: "Extra", NEEDS_REVIEW: "Check needed" };
const resultTone = { BALANCED: "brand", SHORT: "danger", OVER: "warning", NEEDS_REVIEW: "warning" };
export function DifferenceBadge({ day, compact = false }) {
  const state = reconciliationState(day);
  const Icon = state === "BALANCED" ? CheckCircle2 : AlertTriangle;
  return (
    <span role="status" className={cx(badge(resultTone[state]), "whitespace-normal", !compact && "min-h-9 self-start px-3.5 text-[13px]")}>
      <Icon size={14} aria-hidden="true" />{" "}
      {compact || state === "NEEDS_REVIEW"
        ? resultText[state]
        : state === "BALANCED"
          ? "Cash matches · no difference"
          : `${currency(Math.abs(day.difference))} ${resultText[state].toLowerCase()}`}
    </span>
  );
}

export function NegativeWarning({ day }) {
  return day.expectedCash < 0 ? (
    <div className={cx(alert("danger"), "flex flex-col gap-1 rounded-card p-4")} role="alert">
      <strong>Drawer total is below zero — please check</strong>
      <p className="leading-relaxed">
        More cash was recorded going out than the drawer had, by{" "}
        {currency(Math.abs(day.expectedCash))}. Something was entered wrongly —
        check today’s expenses, refunds and cash taken out. You can close the
        day once it is fixed.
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
          <dd>{typeof value === "string" ? value : currency(value ?? 0)}</dd>
        </div>
      ))}
    </dl>
  );
}

// The drawer sum, as a receipt: start + in − out = should be in the drawer.
export function DrawerSum({ day, total = "Should be in drawer" }) {
  const rows = [
    ["Start cash", day.openingCash, ""],
    ["Cash sales", day.cashSales, "+"],
    ["Cash added", day.cashIn ?? 0, "+"],
    ["Refunds paid in cash", day.cashRefunds ?? 0, "−"],
    ["Expenses paid in cash", day.cashExpenses, "−"],
    ["Cash taken out", day.cashOut ?? 0, "−"],
  ];
  return (
    <dl className="flex flex-col text-[14px]">
      {rows.map(([label, value, sign]) => (
        <div key={label} className={cx("flex items-center justify-between gap-3 py-2", !value && sign && "text-fg-3")}>
          <dt className="flex items-center gap-2 text-fg-2">
            <span className={cx("inline-grid size-5 place-items-center rounded-full text-[12px] font-bold", sign === "+" ? "bg-brand-soft text-brand-ink" : sign === "−" ? "bg-danger-soft text-danger-ink" : "bg-track text-fg-2")} aria-hidden="true">
              {sign || "="}
            </span>
            {label}
          </dt>
          <dd className="m-0 font-semibold tabular-nums">
            {sign === "−" && value ? "−" : ""}
            {currency(value ?? 0)}
          </dd>
        </div>
      ))}
      <div className="mt-1 flex items-center justify-between gap-3 border-t-2 border-dashed border-line pt-3">
        <dt className="font-semibold text-fg">{total}</dt>
        <dd className={cx("figure m-0 text-[20px] font-bold tabular-nums", day.expectedCash < 0 ? "text-danger-ink" : "text-brand-ink")}>{currency(day.expectedCash)}</dd>
      </div>
    </dl>
  );
}
// Kept for callers that still want the plain list.
export const DrawerSummary = DrawerSum;

// "Shop open" banner: big drawer figure, who opened and how long ago.
export function OpenBanner({ day }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const out = (day.cashExpenses || 0) + (day.cashRefunds || 0) + (day.cashOut || 0);
  return (
    <section aria-label="Today so far" className="relative overflow-hidden rounded-card bg-brand p-5 text-on-brand sm:p-6 dark:border dark:border-line dark:bg-rail dark:text-white">
      <span className="pointer-events-none absolute -right-10 -top-14 size-48 rounded-full bg-white/10" aria-hidden="true" />
      <span className="pointer-events-none absolute -bottom-20 right-24 size-40 rounded-full bg-white/5" aria-hidden="true" />
      <div className="relative flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium opacity-90">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-semibold">
              <span className="size-2 animate-pulse rounded-full bg-accent" aria-hidden="true" />
              Shop open
            </span>
            {dayName(day)}
            {day.sessionNumber ? ` · Session #${day.sessionNumber}` : ""}
          </p>
          <p className="mt-3 text-[13px] opacity-85">Cash that should be in the drawer now</p>
          <strong className="figure block text-[34px] font-bold leading-tight tabular-nums sm:text-[40px]">
            <AnimatedNumber value={currency(day.expectedCash)} />
          </strong>
          <p className="mt-1 text-[13px] opacity-85">
            Started {clock(day.openedAt)} by {day.openedBy?.name || "Unknown"} · open {duration(day.openedAt, now)}
          </p>
        </div>
        <dl className="grid w-full grid-cols-3 gap-2 sm:w-auto sm:min-w-[380px] [&>div]:rounded-control [&>div]:bg-white/12 [&>div]:px-3 [&>div]:py-2.5 [&_dt]:text-[12px] [&_dt]:opacity-85 [&_dd]:m-0 [&_dd]:figure [&_dd]:text-[16px] [&_dd]:font-semibold [&_dd]:tabular-nums sm:[&_dd]:text-[18px]">
          <div>
            <dt>All sales</dt>
            <dd><AnimatedNumber value={currency(day.totalSales ?? 0)} /></dd>
          </div>
          <div>
            <dt>Cash sales</dt>
            <dd><AnimatedNumber value={currency(day.cashSales ?? 0)} /></dd>
          </div>
          <div>
            <dt>Money out</dt>
            <dd><AnimatedNumber value={currency(out)} /></dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

const methodTone = { Cash: "bg-accent", UPI: "bg-info", Card: "bg-fg-3" };
export function PaymentSplit({ day }) {
  const methods = [...new Set(["Cash", "UPI", "Card", ...(day.paymentBreakdown || []).map((p) => p._id)])];
  const rows = methods.map((m) => [m, day.paymentBreakdown?.find((p) => p._id === m)?.total || 0]);
  const total = rows.reduce((s, [, v]) => s + v, 0);
  if (!day.paymentBreakdown)
    return <p className="text-[13px] leading-relaxed text-fg-3">How customers paid was not saved for this older day.</p>;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-3 overflow-hidden rounded-full bg-track" aria-hidden="true">
        {rows.map(([m, v]) =>
          v > 0 ? <span key={m} className={cx("bar-grow h-full", methodTone[m] || "bg-fg-4")} style={{ width: `${(v / total) * 100}%` }} /> : null,
        )}
      </div>
      <ul className="flex flex-col">
        {rows.map(([m, v]) => (
          <li key={m} className="flex items-center justify-between gap-3 border-b border-line-soft py-2.5 text-[14px] last:border-b-0">
            <span className="flex min-w-0 items-center gap-2 text-fg-2">
              <span className={cx("size-2.5 shrink-0 rounded-full", methodTone[m] || "bg-fg-4")} aria-hidden="true" />
              {m === "UPI" ? "GPay / UPI" : m === "Split" ? "Older split payments" : m}
              {total > 0 && <small className="text-[12px] text-fg-3">{Math.round((v / total) * 100)}%</small>}
            </span>
            <b className="font-semibold tabular-nums">{currency(v)}</b>
          </li>
        ))}
      </ul>
      <p className="text-[12px] leading-relaxed text-fg-3">Only cash payments go into the drawer.</p>
    </div>
  );
}
// Old name, same panel.
export const PaymentSummary = PaymentSplit;

export function CashMovements({ movements = [], empty = "No cash added or taken out yet." }) {
  return movements.length ? (
    <ul className="flex max-h-96 flex-col overflow-y-auto">
      {movements.map((m) => {
        const inbound = m.type === "IN";
        const Icon = inbound ? ArrowDownLeft : ArrowUpRight;
        return (
          <li key={m._id} className="flex items-start gap-3 border-b border-line-soft py-3 text-[13px] last:border-b-0 [overflow-wrap:anywhere]">
            <span className={cx("inline-grid size-9 shrink-0 place-items-center rounded-full", inbound ? "bg-brand-soft text-brand-ink" : "bg-danger-soft text-danger-ink")} aria-hidden="true">
              <Icon size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <b className="block text-[14px] font-semibold">
                {inbound ? "Added" : "Taken out"} · {categoryText[m.category] || m.category}
              </b>
              <small className="block text-[12px] text-fg-2">
                {clock(m.createdAt)} · {m.createdBy?.name || "Unknown"}
              </small>
              {m.note && <p className="mt-1 whitespace-pre-wrap text-fg-2">{m.note}</p>}
            </div>
            <strong className={cx("whitespace-nowrap text-[14px] tabular-nums", inbound ? "text-brand-ink" : "text-danger-ink")}>
              {inbound ? "+" : "−"}
              {currency(m.amount)}
            </strong>
          </li>
        );
      })}
    </ul>
  ) : (
    <p className="py-3 text-[13px] leading-relaxed text-fg-3">{empty}</p>
  );
}

// Friendlier names for the stored movement categories.
export const categoryText = {
  "Float Added": "Change for the drawer",
  "External Cash Added": "Cash from outside",
  "Cash Correction": "Correction",
  "Cash Removed": "Removed for safety",
  "Bank Deposit": "Bank deposit",
  "Petty Cash Withdrawal": "Petty cash",
  "Owner Withdrawal": "Owner took cash",
};

// A card section with an icon tile heading, like the product form.
export function Panel({ icon: Icon, title, hint, action, children, className = "" }) {
  return (
    <section className={cx("min-w-0 rounded-card border border-line bg-surface p-4 sm:p-5", className)}>
      <header className="mb-3 flex items-center gap-3">
        {Icon && (
          <span className="inline-grid size-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand-ink" aria-hidden="true">
            <Icon size={19} />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[17px] font-semibold leading-6 text-fg">{title}</h2>
          {hint && <p className="text-[13px] text-fg-2">{hint}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

export { formatDate };
