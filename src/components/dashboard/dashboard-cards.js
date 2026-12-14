import { paymentLabel } from "@/lib/payments";
import Link from "next/link";
import { formatCurrency as currency } from "@/lib/client";
import { ArrowDown, ArrowUp } from "lucide-react";
import { badge, btn, card, cx, paymentTone, skeleton } from "@/components/ui/kit";
import AnimatedNumber from "@/components/ui/animated-number";

export const muted = "text-[13px] text-fg-3";
const valueRow = "flex items-center justify-between gap-3 text-[13px]";

export function DashboardCard({ title, href, linkLabel, action, children, className = "" }) {
  return (
    <section className={cx(card, "flex min-w-0 flex-col rounded-[18px] px-[18px] py-4 sm:px-5 sm:py-5", className)}>
      <div className={cx("mb-4 flex flex-wrap justify-between gap-x-3 gap-y-2", action ? "items-center" : "items-baseline")}>
        <h2 className="font-display text-[17px] font-semibold leading-tight">{title}</h2>
        {action}
        {href && (
          <Link
            href={href}
            className="-my-3 inline-flex min-h-11 min-w-11 items-center justify-end rounded-md text-[13.5px] font-semibold text-brand-fg underline-offset-4 hover:underline"
          >
            {linkLabel}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

// KPI cards (TabDashboardLive). Main: icon tile, label, 30px figure with a
// sparkline beside it, then the change line. Compact: label, then the value
// with its change chip on the right, then an optional note.
export function StatCard({ label, value, icon: Icon, children, compact = false, spark = null, chip = null, minor = false, className = "" }) {
  return (
    <article
      className={cx(
        "dash-stat flex min-w-0 flex-col border border-line bg-surface",
        compact ? "gap-1 rounded-[14px] px-3.5 py-3" : "gap-2 rounded-[18px] px-[18px] py-4",
        minor && "max-md:gap-1 max-md:rounded-[14px] max-md:px-3.5 max-md:py-3",
        className,
      )}
    >
      <span className={cx("flex items-center gap-2 font-semibold text-fg-2", compact ? "text-[12px] font-normal" : "text-[13px]")}>
        {Icon && !compact && (
          <span className={cx("grid size-8 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand", minor && "max-md:hidden")} aria-hidden="true">
            <Icon size={17} />
          </span>
        )}
        {label}
      </span>
      <div className="flex items-end justify-between gap-3">
        <strong
          className={cx(
            "min-w-0 font-display leading-none tabular-nums text-fg",
            compact ? "text-[20px] font-semibold" : "text-[30px] font-bold",
            minor && "max-md:text-[20px] max-md:font-semibold",
          )}
        >
          <AnimatedNumber value={value} />
        </strong>
        {spark && <span className={cx("shrink-0", minor && "max-md:hidden")}>{spark}</span>}
        {chip && <span className="shrink-0 text-[12px]">{chip}</span>}
      </div>
      {children && (
        <div className={cx("flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] leading-snug text-fg-2", minor && "max-md:[&>*:not(.change-chip)]:hidden")}>
          {children}
        </div>
      )}
    </article>
  );
}

// ▲/▼ change pill: green when good, red when bad (DESIGN.md 2.3).
export function ChangeChip({ value, good }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const tone = value === 0 ? "bg-surface-3 text-neutral-ink" : good ? "bg-brand-soft text-brand-ink" : "bg-danger-soft text-danger-ink";
  return (
    <span className={cx("change-chip inline-flex items-center gap-0.5 whitespace-nowrap rounded-full py-0.5 pl-1 pr-2 text-[12px] font-bold tabular-nums", tone)}>
      {value > 0 ? <ArrowUp size={13} aria-hidden="true" /> : value < 0 ? <ArrowDown size={13} aria-hidden="true" /> : null}
      <span className="sr-only">{value > 0 ? "Up" : value < 0 ? "Down" : "No change"}</span>
      {Math.abs(Math.round(value))}%
    </span>
  );
}

export function DashboardEmpty({ message, sale = false }) {
  return (
    <div className="flex flex-1 flex-col items-start justify-center gap-1.5 py-6">
      <p className="font-semibold text-fg">{message}</p>
      {sale && (
        <>
          <small className={muted}>Charts fill in once the first sale is billed.</small>
          <Link href="/pos" className={cx(btn("secondary", "sm"), "mt-1")}>
            New sale
          </Link>
        </>
      )}
    </div>
  );
}

export const primaryGrid =
  "dash-primary-grid grid grid-cols-2 gap-3 xl:grid-cols-4";
export const secondaryGrid =
  "mt-2.5 mb-4 grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6";

export function DashboardSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-label="Loading dashboard">
      <div className={primaryGrid}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={cx(skeleton, "h-32 rounded-[18px]")} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={cx(skeleton, "h-18")} />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className={cx(skeleton, "h-80 rounded-xl")} />
        <div className={cx(skeleton, "h-80 rounded-xl")} />
      </div>
    </div>
  );
}

function Track({ percent }) {
  return (
    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-3">
      <span
        className="bar-grow block h-full rounded-full bg-brand transition-[width] duration-500"
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

function Change({ now, before }) {
  if (!before) return <span className="w-14 shrink-0" />;
  const value = Math.round(((now - before) / before) * 100);
  return (
    <span className="flex w-14 shrink-0 justify-end">
      <ChangeChip value={value} good={value > 0} />
    </span>
  );
}

export function TopSellingProducts({ products, previous, today = false }) {
  const max = products[0]?.quantity || 1;
  return (
    <DashboardCard title={today ? "Top products today" : "Top products"} href="/reports" linkLabel="All">
      <div className="grid gap-3.5">
        {products.slice(0, 5).map((product) => (
          <div key={product._id}>
            <div className="flex items-baseline gap-2 text-[14px]">
              <strong className="min-w-0 flex-1 truncate font-semibold">{product.name}</strong>
              <small className="shrink-0 text-[13px] text-fg-2">{product.quantity} sold</small>
              <strong className="shrink-0 text-right tabular-nums">{currency(product.revenue)}</strong>
              {previous && <Change now={product.revenue} before={previous.find((p) => p._id === product._id)?.revenue} />}
            </div>
            <Track percent={(product.quantity / max) * 100} />
          </div>
        ))}
      </div>
      {!products.length && <DashboardEmpty message="No products sold in this period." />}
    </DashboardCard>
  );
}

const time = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

export function RecentSales({ sales }) {
  return (
    <DashboardCard title="Recent sales" href="/sales" linkLabel="All sales">
      <div className="-mx-2 grid">
        {sales.map((sale) => (
          <Link
            className="flex items-center justify-between gap-3 rounded-md border-b border-line px-2 py-2.5 last:border-b-0 hover:bg-surface-2"
            href={`/sales/${sale._id}`}
            key={sale._id}
          >
            <div className="grid min-w-0 gap-0.5">
              <strong className="truncate text-[13.5px] font-semibold">{sale.customerName || "Walk-in"} <span className="font-normal text-fg-3">· {sale.invoiceNumber}</span></strong>
              <span className="truncate text-xs text-fg-2">
                {sale.items
                  .map((item) => `${item.productName}${item.quantity > 1 ? ` × ${item.quantity}` : ""}`)
                  .join(", ")}
              </span>
              <small className="text-[11px] text-fg-3">{time.format(new Date(sale.createdAt))}</small>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <strong className="text-[15px] tabular-nums">{currency(sale.total)}</strong>
              <span className="text-[12px] font-medium text-fg-3">{paymentLabel(sale.paymentMethod)}</span>
            </div>
          </Link>
        ))}
      </div>
      {!sales.length && <DashboardEmpty message="No completed sales in this period." />}
    </DashboardCard>
  );
}

const ago = (value, now) => {
  const minutes = Math.max(0, Math.round((now - new Date(value).getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h` : time.format(new Date(value));
};

export function LiveSales({ sales, count, now }) {
  return (
    <DashboardCard
      title="Live sales"
      action={<span className="text-[13px] text-fg-2">{count.toLocaleString("en-IN")} today</span>}
    >
      <div className="-mx-2 grid gap-1">
        {sales.slice(0, 4).map((sale, index) => (
          <Link
            className={cx(
              "flex min-h-14 items-center gap-3 rounded-[12px] px-2 py-2 hover:bg-surface-2",
              index === 0 && "bg-brand-soft/60 animate-fade-in",
            )}
            href={`/sales/${sale._id}`}
            key={sale._id}
          >
            <i className={cx("size-2 shrink-0 rounded-full", index === 0 ? "bg-success" : "bg-line-strong")} aria-hidden="true" />
            <div className="grid min-w-0 flex-1 gap-0.5">
              <strong className="truncate text-[14px] font-semibold">{sale.customerName || "Walk-in"}</strong>
              <span className="truncate text-[12px] text-fg-2">{sale.invoiceNumber} · {ago(sale.createdAt, now)}</span>
            </div>
            <span className={badge(paymentTone[sale.paymentMethod] || "neutral")}>
              {sale.paymentMethod === "UPI" ? "UPI" : paymentLabel(sale.paymentMethod)}
            </span>
            <strong className="w-20 shrink-0 text-right text-[15px] tabular-nums">{currency(sale.total)}</strong>
          </Link>
        ))}
      </div>
      {!sales.length && <DashboardEmpty message="No bills yet today." />}
    </DashboardCard>
  );
}

export function ExpenseOverview({ categories, total, today }) {
  return (
    <DashboardCard title="Expenses" href="/expenses" linkLabel="View expenses">
      <p className={muted}>{today ? "Today's Expenses" : "Period Expenses"}</p>
      <strong className="figure mb-4 mt-1 block text-[30px] leading-none"><AnimatedNumber value={currency(total)} /></strong>
      {categories.length ? (
        <div className="grid gap-3.5">
          {categories.map((category) => (
            <div key={category._id}>
              <div className={valueRow}>
                <span className="text-fg-2">{category.name}</span>
                <strong>{currency(category.amount)}</strong>
              </div>
              <Track percent={total ? (category.amount / total) * 100 : 0} />
            </div>
          ))}
        </div>
      ) : (
        <p className={muted}>No expenses recorded in this period.</p>
      )}
    </DashboardCard>
  );
}
