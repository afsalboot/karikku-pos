"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/layout/app-shell";
import { useData } from "@/hooks/useData";
import { formatCurrency as currency } from "@/lib/client";
import { businessDate } from "@/lib/dates";
import DashboardHeader from "./dashboard-header";
import SegmentedTabs from "@/components/ui/segmented-tabs";
import {
  ChangeChip,
  StatCard,
  TopSellingProducts,
  RecentSales,
  LiveSales,
  ExpenseOverview,
  DashboardSkeleton,
  muted,
  primaryGrid,
  secondaryGrid,
} from "./dashboard-cards";
import { IndianRupee, ReceiptText, TrendingUp, Wallet } from "lucide-react";
import { cx, segment, segmented, textBtn } from "@/components/ui/kit";
import { ErrorBanner } from "@/components/ui/shared";
import { SalesPerformanceChart, PaymentMethodChart, CompareChart, Sparkline } from "./dashboard-charts";
import { BusyHours, CashDrawer, CustomersLoyalty, DailyTarget, Insights, StaffToday, istMinutes, weekdays } from "./dashboard-live";
import { periodRange, previousRange, comparison, shiftDate, hourlySeries } from "./period";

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

// Running totals hour by hour, from opening (8 am or the first sale) to now,
// for the KPI sparklines. Average bill is the running sales ÷ running orders.
function runningSeries(hourly, from, to) {
  const hours = hourlySeries(hourly || []);
  const sales = [], orders = [], average = [];
  for (let hour = from, s = 0, o = 0; hour <= to; hour++) {
    s += hours[hour].sales;
    o += hours[hour].orders;
    sales.push(s);
    orders.push(o);
    average.push(o ? s / o : 0);
  }
  return { sales, orders, average };
}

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
        <ChangeChip value={delta === 0 ? 0 : Math.sign(delta) * Math.abs(value)} good={good} />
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
  const [updatedAt, setUpdatedAt] = useState(() => Date.now());
  const [clock, setClock] = useState(() => Date.now());
  const today = period === "today";
  const compareDate = compareRange(mode, range.from);
  const previousQuery = today
    ? { from: compareDate, to: compareDate, until: String(now) }
    : previousRange(range);
  const result = useData(`/dashboard?${new URLSearchParams(range)}`);
  const previous = useData(`/reports?view=summary&${new URLSearchParams(previousQuery)}`);
  const refreshLive = result.refresh;
  // Live (DESIGN.md 9): today's figures refresh every minute; the badge says
  // how long ago.
  useEffect(() => {
    if (!today) return undefined;
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      setClock(Date.now());
      if (ticks % 2 === 0 && document.visibilityState === "visible") {
        setUpdatedAt(Date.now());
        refreshLive();
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [today, refreshLive]);
  function onPeriod(value) {
    setPeriod(value);
    if (value !== "custom") setRange(periodRange(value));
  }
  function refresh() {
    setNow(istMinutes());
    setUpdatedAt(Date.now());
    setClock(Date.now());
    if (period !== "custom" && range.to !== businessDate())
      setRange(periodRange(period));
    result.refresh();
    previous.refresh();
  }
  const sinceUpdate = Math.max(0, Math.floor((clock - updatedAt) / 60000));
  const updated = sinceUpdate < 1 ? "just now" : `${sinceUpdate} min ago`;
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
  const phoneHidden = today ? "max-md:hidden" : "";
  // Sparklines for today: running totals since opening, against the same
  // hours of the comparison day.
  let spark = null;
  if (today && data) {
    const first = Math.min(8, ...(data.hourly || []).filter((h) => h.orders > 0).map((h) => h._id));
    const end = Math.max(first + 1, Math.min(23, nowHour));
    const mine = runningSeries(data.hourly, first, end);
    const theirs = previous.data ? runningSeries(previous.data.hourly, first, end) : {};
    spark = (key, name) => (
      <Sparkline values={mine[key]} compare={theirs[key]} label={`${name} through the day, ${comparisonLabel}`} />
    );
  }
  return (
    <div className="dashboard-workspace">
      <DashboardHeader
        user={user}
        updated={updated}
        period={period}
        range={range}
        onPeriod={onPeriod}
        onRange={setRange}
        onRefresh={refresh}
        loading={result.loading || previous.loading}
      >
        {today && data && (
          <>
            <div className="flex min-w-0 items-center gap-2 max-md:w-full">
              <span className="shrink-0 text-[12px] font-semibold text-fg-3 md:hidden">Compare</span>
              <SegmentedTabs
                id="dashboard-compare"
                label="Compare today with"
                variant="soft"
                className="min-w-0 overflow-x-auto [scrollbar-width:none]"
                options={[
                  ["day", "vs Yesterday", "Yesterday"],
                  ["week", `vs Last ${weekdays[weekday]}`, `Last ${weekdays[weekday].slice(0, 3)}`],
                  ["month", "vs Last month", "Last month"],
                ]}
                value={mode}
                onChange={(value) => { setMode(value); setNow(istMinutes()); }}
              />
            </div>
            <span className="text-[13px] text-fg-2 max-md:hidden">Same time of day</span>
          </>
        )}
      </DashboardHeader>
      {result.loading ? (
        <DashboardSkeleton />
      ) : result.error ? (
        <ErrorBanner message={result.error} retry={refresh} />
      ) : (
        data && (
          <>
            {/* Phone (PhDashboardLive): one 2-column block of sales, orders,
                average bill, net profit and items sold; the rest are in the
                loyalty and cash cards further down. */}
            <div className="mb-4 grid grid-cols-2 gap-2.5 md:mb-0 md:block">
            <div className={cx(primaryGrid, "max-md:contents")}>
              <StatCard className="max-md:col-span-2" icon={IndianRupee} label={today ? "Today's sales" : "Total sales"} value={currency(summary.sales)} spark={spark?.("sales", "Sales")}>
                {kpi("sales", { note: today ? byTime : "before" })}
              </StatCard>
              <StatCard minor icon={ReceiptText} label={today ? "Orders today" : "Orders"} value={summary.orders.toLocaleString("en-IN")} spark={spark?.("orders", "Orders")}>
                {kpi("orders", { count: true })}
              </StatCard>
              <StatCard minor icon={Wallet} label="Average bill" value={currency(summary.averageBill)} spark={spark?.("average", "Average bill")}>
                {kpi("averageBill")}
              </StatCard>
              <StatCard minor icon={TrendingUp} label="Net profit" value={currency(summary.netEarnings)}>
                {prev ? kpi("netEarnings") : (
                  <span>Sales {currency(summary.sales)} − expenses {currency(summary.expenses)}</span>
                )}
              </StatCard>
            </div>
            <div className={cx(secondaryGrid, "max-md:contents")}>
              <StatCard compact label="Items sold" value={(summary.itemsSold || 0).toLocaleString("en-IN")} chip={kpi("itemsSold", { chipOnly: true })} />
              <StatCard compact className={phoneHidden} label="Expenses" value={currency(summary.expenses)} chip={kpi("expenses", { chipOnly: true, inverse: true })} />
              <StatCard compact className={phoneHidden} label="Discounts" value={currency(summary.discount)} chip={kpi("discount", { chipOnly: true, inverse: true })} />
              <StatCard compact className={phoneHidden} label="Refunds" value={currency(summary.refunds || 0)}>
                <span>{summary.refundCount || 0} bill{summary.refundCount === 1 ? "" : "s"}</span>
              </StatCard>
              <StatCard compact className={phoneHidden} label="New customers" value={(summary.newCustomers || 0).toLocaleString("en-IN")} chip={kpi("newCustomers", { chipOnly: true })} />
              <StatCard compact className={phoneHidden} label="Wallet used" value={currency(summary.walletUsed || 0)} chip={kpi("walletUsed", { chipOnly: true })} />
            </div>
            </div>
            {previous.error && (
              <p className={`${muted} mb-3`} role="status">
                Comparison could not load.{" "}
                <button className={textBtn} onClick={previous.refresh}>
                  Retry comparison
                </button>
              </p>
            )}
            <div className="flex flex-col gap-3 md:grid md:grid-cols-2">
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
            <div className="max-md:order-2 md:col-span-2">
              {today ? (
                <CompareChart hourly={data.hourly} compare={previous.data?.hourly} compareLabel={compareName} nowHour={Math.min(23, nowHour)} nowLabel={nowLabel} />
              ) : (
                <SalesPerformanceChart data={data} today={false} />
              )}
            </div>
            <div className="grid max-md:order-1">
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
            </div>
            <div className="grid max-md:order-6">
              <CashDrawer day={data.closing} />
            </div>
            <div className="grid max-md:order-4">
              <TopSellingProducts products={data.products} previous={previous.data?.products} today={today} />
            </div>
            <div className="grid max-md:order-5">
              <PaymentMethodChart payments={data.payments} previous={previous.data?.payments} compareLabel={comparisonLabel} />
            </div>
            <div className="max-md:order-9 md:col-span-2">
              <BusyHours rows={data.busyHours} />
            </div>
            {today ? (
              <>
                <div className="grid items-start max-md:order-8">
                  <CustomersLoyalty summary={summary} previous={prev} />
                </div>
                <div className="grid items-start max-md:order-7">
                  <LiveSales sales={data.recent} count={summary.orders} now={clock} />
                </div>
                <div className="max-md:order-10 md:col-span-2">
                  <StaffToday cashiers={data.cashiers} today />
                </div>
              </>
            ) : (
              <>
                <div className="grid items-start max-md:order-7">
                  <RecentSales sales={data.recent} />
                </div>
                <div className="grid items-start max-md:order-10">
                  <StaffToday cashiers={data.cashiers} today={false} />
                </div>
              </>
            )}
            </div>
          </>
        )
      )}
    </div>
  );
}
