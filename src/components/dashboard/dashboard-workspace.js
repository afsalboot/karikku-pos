"use client";
import { useState } from "react";
import { useAuth } from "@/components/layout/app-shell";
import { useData } from "@/hooks/useData";
import { formatCurrency as currency } from "@/lib/client";
import { businessDate } from "@/lib/dates";
import DashboardHeader from "./dashboard-header";
import {
  StatCard,
  TopSellingProducts,
  RecentSales,
  ExpenseOverview,
  DashboardSkeleton,
  muted,
  primaryGrid,
  secondaryGrid,
} from "./dashboard-cards";
import { ArrowDown, ArrowUp, IndianRupee, ReceiptText, TrendingUp, Wallet } from "lucide-react";
import { cx, segment, segmented, textBtn } from "@/components/ui/kit";
import { ErrorBanner } from "@/components/ui/shared";
import { SalesPerformanceChart, PaymentMethodChart, CompareChart } from "./dashboard-charts";
import { BusyHours, CashDrawer, DailyTarget, Insights, StaffToday, istMinutes, weekdays } from "./dashboard-live";
import { periodRange, previousRange, comparison, shiftDate } from "./period";

// Comparison day for "Today": same time of day yesterday, on the same
// weekday last week, or on the same date last month.
function compareRange(mode, today) {
  if (mode === "week") return shiftDate(today, -7);
  if (mode === "month") {
    const [y, m, d] = today.split("-").map(Number);
    const last = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
    return `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
  }
  return shiftDate(today, -1);
}
const weekdayOf = (date) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;

// The change line under a KPI: a ▲/▼ percentage chip, the comparison label
// and the previous value (DESIGN.md 9).
function Comparison({ current, previous, count, label, inverse = false, note, chipOnly = false }) {
  if (previous === undefined)
    return chipOnly ? null : <span>Comparison unavailable</span>;
  if (chipOnly && !current && !previous) return null;
  const { delta, value } = comparison(current, previous, true);
  const good = inverse ? delta < 0 : delta > 0;
  const shown = count ? Number(previous).toLocaleString("en-IN") : currency(previous);
  return (
    <>
      {value === null ? (
        chipOnly ? null : <span>No previous sales</span>
      ) : (
        <span
          className={cx(
            "inline-flex items-center gap-0.5 rounded-full py-0.5 pl-1 pr-2 font-bold",
            delta === 0 ? "bg-surface-3 text-neutral-ink" : good ? "bg-brand-soft text-brand-ink" : "bg-danger-soft text-danger-ink",
          )}
        >
          {delta > 0 ? <ArrowUp size={13} aria-hidden="true" /> : delta < 0 ? <ArrowDown size={13} aria-hidden="true" /> : null}
          <span className="sr-only">{delta > 0 ? "Up" : delta < 0 ? "Down" : "No change"}</span>
          {Math.abs(value).toFixed(0)}%
        </span>
      )}
      {!chipOnly && <span>{label}</span>}
      {!chipOnly && <span>({shown} {note || "before"})</span>}
    </>
  );
}
export default function DashboardWorkspace() {
  const { user } = useAuth();
  const [period, setPeriod] = useState("today");
  const [range, setRange] = useState(() => periodRange("today"));
  const [mode, setMode] = useState("day");
  const [now, setNow] = useState(() => istMinutes());
  const today = period === "today";
  const compareDate = compareRange(mode, range.from);
  const previousQuery = today
    ? { from: compareDate, to: compareDate, until: String(now) }
    : previousRange(range);
  const result = useData(`/dashboard?${new URLSearchParams(range)}`);
  const previous = useData(`/reports?view=summary&${new URLSearchParams(previousQuery)}`);
  function onPeriod(value) {
    setPeriod(value);
    if (value !== "custom") setRange(periodRange(value));
  }
  function refresh() {
    setNow(istMinutes());
    if (period !== "custom" && range.to !== businessDate())
      setRange(periodRange(period));
    result.refresh();
    previous.refresh();
  }
  const data = result.data;
  const summary = data?.summary;
  const prev = previous.data?.summary;
  const weekday = weekdayOf(range.from);
  const compareName = mode === "week" ? `last ${weekdays[weekday]}` : mode === "month" ? "last month" : "yesterday";
  const comparisonLabel = today ? `vs ${compareName}` : "vs previous period";
  const nowHour = Math.floor(now / 60);
  const nowLabel = `${nowHour % 12 || 12}${now % 60 ? `:${String(now % 60).padStart(2, "0")}` : ""} ${nowHour < 12 ? "am" : "pm"}`;
  const byTime = `${compareName} by ${nowLabel}`;
  const note = today ? compareName : "before";
  const kpi = (key, props = {}) => (
    <Comparison current={summary[key] || 0} previous={prev ? prev[key] || 0 : undefined} label={comparisonLabel} note={note} {...props} />
  );
  return (
    <div className="dashboard-workspace">
      <DashboardHeader
        user={user}
        period={period}
        range={range}
        onPeriod={onPeriod}
        onRange={setRange}
        onRefresh={refresh}
        loading={result.loading || previous.loading}
      />
      {result.loading ? (
        <DashboardSkeleton />
      ) : result.error ? (
        <ErrorBanner message={result.error} retry={refresh} />
      ) : (
        data && (
          <>
            {today && (
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className={cx(segmented, "w-full p-1 sm:w-auto")} role="group" aria-label="Compare today with">
                  {[["day", "Yesterday"], ["week", `Last ${weekdays[weekday]}`], ["month", "Last month"]].map(([value, label]) => (
                    <button type="button" key={value} className={cx(segment, "flex-1 px-2.5 sm:flex-none sm:px-3.5")} aria-pressed={mode === value} onClick={() => { setMode(value); setNow(istMinutes()); }}>
                      <span className="max-sm:hidden">vs </span>{label}
                    </button>
                  ))}
                </div>
                <span className="text-[13px] text-fg-2">Same time of day</span>
              </div>
            )}
            <div className={primaryGrid}>
              <StatCard icon={IndianRupee} label={today ? "Today's sales" : "Total sales"} value={currency(summary.sales)}>
                {kpi("sales", { note: today ? byTime : "before" })}
              </StatCard>
              <StatCard icon={ReceiptText} label={today ? "Orders today" : "Orders"} value={summary.orders.toLocaleString("en-IN")}>
                {kpi("orders", { count: true })}
              </StatCard>
              <StatCard icon={Wallet} label="Average bill" value={currency(summary.averageBill)}>
                {kpi("averageBill")}
              </StatCard>
              <StatCard icon={TrendingUp} label="Net profit" value={currency(summary.netEarnings)}>
                {prev ? kpi("netEarnings") : (
                  <span>Sales {currency(summary.sales)} − expenses {currency(summary.expenses)}</span>
                )}
              </StatCard>
            </div>
            <div className={secondaryGrid}>
              <StatCard compact label="Items sold" value={(summary.itemsSold || 0).toLocaleString("en-IN")}>{kpi("itemsSold", { chipOnly: true })}</StatCard>
              <StatCard compact label="Expenses" value={currency(summary.expenses)}>{kpi("expenses", { chipOnly: true, inverse: true })}</StatCard>
              <StatCard compact label="Discounts" value={currency(summary.discount)}>{kpi("discount", { chipOnly: true, inverse: true })}</StatCard>
              <StatCard compact label="Refunds" value={currency(summary.refunds || 0)}>
                <span>{summary.refundCount || 0} bill{summary.refundCount === 1 ? "" : "s"}</span>
              </StatCard>
              <StatCard compact label="New customers" value={(summary.newCustomers || 0).toLocaleString("en-IN")}>{kpi("newCustomers", { chipOnly: true })}</StatCard>
              <StatCard compact label="Wallet used" value={currency(summary.walletUsed || 0)}>{kpi("walletUsed", { chipOnly: true })}</StatCard>
            </div>
            {previous.error && (
              <p className={`${muted} mb-3`} role="status">
                Comparison could not load.{" "}
                <button className={textBtn} onClick={previous.refresh}>
                  Retry comparison
                </button>
              </p>
            )}
            {today && (
              <Insights
                hourly={data.hourly}
                products={data.products}
                previousProducts={previous.data?.products}
                compareLabel={`vs ${compareName}`}
                busyHours={data.busyHours}
                weekday={weekday}
                nowHour={nowHour}
              />
            )}
            <h2 className="sr-only">Business Overview</h2>
            {today ? (
              <CompareChart hourly={data.hourly} compare={previous.data?.hourly} compareLabel={compareName} nowHour={Math.min(23, nowHour)} nowLabel={nowLabel} />
            ) : (
              <SalesPerformanceChart data={data} today={false} />
            )}
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {today ? (
                <DailyTarget
                  target={data.dailyTarget}
                  sales={summary.sales}
                  openedAt={data.closing?.status === "OPEN" ? data.closing.openedAt || data.closing.createdAt : null}
                  usualClose={data.usualClose}
                  onSaved={result.refresh}
                />
              ) : (
                <ExpenseOverview categories={data.expenseCategories} total={summary.expenses} today={false} />
              )}
              <CashDrawer day={data.closing} />
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <TopSellingProducts products={data.products} previous={previous.data?.products} today={today} />
              <PaymentMethodChart payments={data.payments} />
            </div>
            <div className="mt-3">
              <BusyHours rows={data.busyHours} />
            </div>
            <div className="mt-3 grid items-start gap-3 md:grid-cols-2">
              <RecentSales sales={data.recent} />
              <div className="grid gap-3">
                <StaffToday cashiers={data.cashiers} today={today} />
                {today && <ExpenseOverview categories={data.expenseCategories} total={summary.expenses} today />}
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
}
