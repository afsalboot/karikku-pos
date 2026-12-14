"use client";
import AnimatedNumber from "@/components/ui/animated-number";
import { formatCurrency } from "@/lib/client";
import { cx, skeleton, statGrid, table, tableScroll, td, th, tr } from "@/components/ui/kit";

export const reportCard =
  "flex min-w-0 flex-col gap-4 overflow-hidden rounded-card border border-line bg-surface p-4 sm:p-5 print:break-inside-avoid print:shadow-none";
export const twoUp = "grid items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0";
export const wideLeft = "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]";
export const rows = (items) => (Array.isArray(items) ? items : []);
export const count = (n) => Number(n || 0).toLocaleString("en-IN");
export const plural = (n, one, many = `${one}s`) => `${count(n)} ${Number(n) === 1 ? one : many}`;
export const percent = (part, whole) => (whole ? (part / whole) * 100 : 0);
export const hourLabel = (h) => `${h % 12 || 12} ${h >= 12 ? "PM" : "AM"}`;
const day = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const time = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
export const dayText = (value) => (value ? day.format(new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00+05:30` : value)) : "");
export const timeText = (value) => (value ? time.format(new Date(value)) : "");

export function Heading({ title, sub, icon: Icon, action }) {
  return (
    <header className="flex items-start justify-between gap-3">
      <span className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className="inline-grid size-9 shrink-0 place-items-center rounded-control bg-brand-soft text-brand-ink print:hidden" aria-hidden="true">
            <Icon size={18} />
          </span>
        )}
        <span className="min-w-0">
          <h2 className="font-display text-[18px] font-semibold leading-6">{title}</h2>
          {sub && <p className="mt-0.5 text-[13px] text-fg-2">{sub}</p>}
        </span>
      </span>
      {action}
    </header>
  );
}

export function Card({ title, sub, icon, action, className = "", children, id }) {
  return (
    <section id={id} className={cx(reportCard, className)} aria-label={title}>
      <Heading title={title} sub={sub} icon={icon} action={action} />
      {children}
    </section>
  );
}

export function Empty({ text }) {
  return (
    <div className="flex min-h-28 items-center justify-center rounded-control bg-surface-2 px-5 text-center text-[14px] text-fg-2">
      <p>{text}</p>
    </div>
  );
}

// ▲/▼ percent against the comparison; "New" when there was nothing before.
export function Change({ now, before, inverse = false }) {
  if (before === undefined || before === null) return null;
  if (!before)
    return now ? <span className="rounded-full bg-brand-soft px-1.5 py-0.5 text-[11px] font-bold text-brand-ink">New</span> : null;
  const change = Math.round(((now - before) / Math.abs(before)) * 100);
  const good = inverse ? change < 0 : change > 0;
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums",
        change === 0 ? "bg-surface-3 text-neutral-ink" : good ? "bg-brand-soft text-brand-ink" : "bg-danger-soft text-danger-ink",
      )}
    >
      {change > 0 ? "▲" : change < 0 ? "▼" : ""}
      <span className="sr-only">{change > 0 ? "Up " : change < 0 ? "Down " : "No change "}</span>
      {Math.abs(change)}%
    </span>
  );
}

// A headline figure. `dark` is the one figure that matters most on the row.
export function Kpi({ label, value, note, current, before, compare, inverse = false, dark = false, tone = "", icon: Icon }) {
  return (
    <article
      className={cx(
        "report-kpi flex min-w-0 flex-col gap-1 rounded-card border px-3.5 py-3 md:px-4 md:py-3.5 print:shadow-none",
        dark ? "border-transparent bg-rail text-white print:border-line print:bg-surface print:text-fg" : "border-line bg-surface",
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <small className={cx("text-[12px]", dark ? "text-rail-fg" : "text-fg-2")}>{label}</small>
        {Icon && <Icon size={16} className={dark ? "text-rail-fg" : "text-fg-3"} aria-hidden="true" />}
      </span>
      <strong className={cx("figure truncate text-[22px] leading-tight tabular-nums md:text-[26px]", tone)}>
        <AnimatedNumber value={value} />
      </strong>
      {note && <em className={cx("text-[12px] not-italic", dark ? "text-rail-fg" : "text-fg-2")}>{note}</em>}
      {before !== undefined && before !== null && (
        <span className={cx("mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px]", dark ? "text-rail-fg" : "text-fg-2")}>
          <Change now={current} before={before} inverse={inverse} />
          {compare}
        </span>
      )}
    </article>
  );
}

// A smaller figure with its change against the comparison.
export function Mini({ label, value, current, before, inverse = false }) {
  return (
    <article className="flex min-w-0 flex-col gap-1 rounded-[14px] border border-line bg-surface px-3.5 py-3">
      <small className="truncate text-[12px] text-fg-2">{label}</small>
      <span className="flex items-end justify-between gap-2">
        <strong className="truncate font-display text-[18px] font-semibold leading-none tabular-nums">
          <AnimatedNumber value={value} />
        </strong>
        {before !== undefined && <Change now={current} before={before} inverse={inverse} />}
      </span>
    </article>
  );
}

// Ranked rows with a share bar: label, figure and percent.
export function ShareList({ items, total, color = "bg-[var(--k-chart-1)]", className = "", empty }) {
  if (!items.length) return <Empty text={empty} />;
  return (
    <ul className={cx("m-0 flex list-none flex-col gap-3.5 p-0", className)}>
      {items.map((item) => (
        <li key={item.key} className="grid grid-cols-[minmax(0,1fr)_auto_3.25rem] items-center gap-x-3 gap-y-1.5 text-[13px]">
          <span className="flex min-w-0 items-center gap-2">
            {item.dot && <i className={cx("size-2.5 shrink-0 rounded-full", item.dot)} aria-hidden="true" />}
            <span className="truncate">{item.label}</span>
            {item.note && <small className="shrink-0 text-[12px] text-fg-3">{item.note}</small>}
          </span>
          <strong className="font-semibold tabular-nums">{item.value}</strong>
          <small className="text-right text-[12px] tabular-nums text-fg-2">{percent(item.amount, total).toFixed(1)}%</small>
          <em className="col-span-3 block h-2 overflow-hidden rounded-full bg-surface-3">
            <i className={cx("bar-grow block h-full rounded-full", item.bar || color)} style={{ width: `${percent(item.amount, total)}%` }} />
          </em>
        </li>
      ))}
    </ul>
  );
}

export function Insight({ label, value, note, icon: Icon }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-control bg-surface-2 px-3.5 py-3">
      {Icon && (
        <span className="inline-grid size-9 shrink-0 place-items-center rounded-control bg-surface text-brand-fg print:hidden" aria-hidden="true">
          <Icon size={17} />
        </span>
      )}
      <span className="min-w-0">
        <dt className="text-[12px] text-fg-2">{label}</dt>
        <dd className="m-0 truncate font-display text-[16px] font-semibold">
          {value}
          {note && <small className="ml-1.5 font-sans text-[12px] font-bold text-brand-fg">{note}</small>}
        </dd>
      </span>
    </div>
  );
}

// A plain report table. Rows past `visibleLimit` stay in the page for print.
export function DataTable({ id, cols, items, render, visibleLimit = items.length, empty, label, rowKey = (r, i) => r._id || r.name || i, numeric = [] }) {
  if (!items.length) return <Empty text={empty} />;
  return (
    <div id={id} className={cx(tableScroll, "relative -mx-4 sm:-mx-5 print:mx-0 print:overflow-visible")}>
      <table className={cx(table, "print:w-full print:min-w-0")} aria-label={label}>
        <thead>
          <tr>
            {cols.map(([text, key]) => (
              <th key={key} className={cx(th, "first:pl-4 sm:first:pl-5 last:pr-4 sm:last:pr-5", numeric.includes(key) && "text-right")}>
                {text}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((r, index) => (
            <tr key={rowKey(r, index)} className={cx(tr, "print:break-inside-avoid", index >= visibleLimit && "hidden print:table-row")}>
              {cols.map(([, key]) => (
                <td key={key} className={cx(td, "first:pl-4 sm:first:pl-5 last:pr-4 sm:last:pr-5", numeric.includes(key) && "text-right tabular-nums")}>
                  {render(r, key, index)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const money = (n) => formatCurrency(Number(n) || 0);

export function ReportSkeleton() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Loading report">
      <span className="sr-only">Loading report</span>
      <div className={statGrid}>
        {Array.from({ length: 4 }, (_, i) => (
          <i key={i} className={cx(skeleton, "block h-24")} />
        ))}
      </div>
      <div className={twoUp}>
        <i className={cx(skeleton, "block h-80")} />
        <i className={cx(skeleton, "block h-80")} />
      </div>
      <i className={cx(skeleton, "block h-64")} />
    </div>
  );
}
