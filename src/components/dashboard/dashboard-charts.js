import {
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { useState } from "react";
import { formatCurrency as currency } from "@/lib/client";
import { DashboardCard, DashboardEmpty } from "./dashboard-cards";
import { chartAxis, chartTooltip, cx, segment, segmented } from "@/components/ui/kit";
import { hourlySeries } from "./period";
import { useChartMotion } from "@/components/ui/use-media";
// Categorical slots in fixed order (validated for light and dark in theme.css).
const colors = [
  "var(--k-chart-1)",
  "var(--k-chart-2)",
  "var(--k-chart-3)",
  "var(--k-chart-4)",
];
// Payment colours match the payment chips: UPI blue, Cash mango, Card green.
const paymentColors = { UPI: colors[2], Cash: colors[1], Card: colors[0], Other: colors[3] };
export const paymentRows = (payments) =>
  ["UPI", "Cash", "Card", "Other"].map((name) => ({
    name,
    total: payments.find((p) => p._id === name)?.total || 0,
    color: paymentColors[name],
  }));

// A small trend line for a KPI card: today solid, the comparison dashed, both
// on one scale (DESIGN.md 7, Main KPI).
export function Sparkline({ values, compare, label }) {
  if (!values || values.length < 2) return null;
  const all = [...values, ...(compare || [])].filter((v) => Number.isFinite(v));
  const max = Math.max(...all), min = Math.min(0, ...all);
  const w = 96, h = 32, span = max - min || 1;
  const points = (list) =>
    list.map((v, i) => `${((i / (list.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0 overflow-visible" role="img" aria-label={label}>
      {compare?.length > 1 && (
        <polyline className="spark-fade" points={points(compare)} fill="none" stroke="var(--k-chart-compare)" strokeWidth="1.5" strokeDasharray="5 4" strokeLinecap="round" strokeLinejoin="round" />
      )}
      <polyline className="spark-draw" pathLength="1" points={points(values)} fill="none" stroke="var(--k-chart-1)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function SalesTooltip({ active, payload, label, hourly, count = false }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2.5 text-xs text-fg-2 shadow-pop">
      <strong className="mb-1 block text-[13px] text-fg">{label}</strong>
      {payload.filter((item) => item.value != null).map((item) => (
        <p key={item.dataKey}>
          {item.name}: {count ? item.value : currency(item.value)}
        </p>
      ))}
      {hourly && !count && <p>Orders: {payload[0].payload.orders}</p>}
    </div>
  );
}
const hourName = (hour) => `${hour % 12 || 12} ${hour < 12 ? "am" : "pm"}`;
const money = (value) =>
  value >= 100000 ? `₹${(value / 100000).toFixed(1)}L` : value >= 10000 ? `₹${(value / 1000).toFixed(0)}k` : value >= 1000 ? `₹${+(value / 1000).toFixed(1)}k` : `₹${value}`;

// Today against the chosen comparison day, hour by hour: today solid up to
// the current hour, the comparison dashed across the whole day.
export function CompareChart({ hourly, compare, compareLabel, nowHour, nowLabel }) {
  const motion = useChartMotion();
  const [metric, setMetric] = useState("sales");
  const count = metric === "orders";
  const now = hourlySeries(hourly);
  const then = hourlySeries(compare || []);
  const series = [];
  for (let hour = 0, todaySum = 0, thenSum = 0; hour < 24; hour++) {
    thenSum += then[hour][metric];
    if (hour <= nowHour) todaySum += now[hour][metric];
    series.push({ label: now[hour].label, orders: now[hour].orders, today: hour <= nowHour ? todaySum : null, then: thenSum });
  }
  const behind = series[nowHour].then - series[nowHour].today;
  const first = Math.max(0, Math.min(8, ...[...hourly, ...(compare || [])].map((row) => row._id)));
  const shown = series.slice(first);
  return (
    <DashboardCard
      title={`Today vs ${compareLabel}`}
      action={
        <div className={cx(segmented, "p-1")} role="group" aria-label="Chart measure">
          {[["sales", "Sales"], ["orders", "Orders"]].map(([value, label]) => (
            <button type="button" key={value} className={segment} aria-pressed={metric === value} onClick={() => setMetric(value)}>
              {label}
            </button>
          ))}
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-fg-2">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5"><i className="h-[3px] w-3.5 rounded-sm bg-brand" />Today</span>
          <span className="inline-flex items-center gap-1.5">
            <i className="h-[3px] w-3.5 rounded-sm" style={{ background: "repeating-linear-gradient(90deg,var(--k-chart-compare) 0 4px,transparent 4px 7px)" }} />
            <span className="first-letter:uppercase">{compareLabel}</span>
          </span>
        </div>
        {compare && (
          <span>
            At {nowLabel}:{" "}
            <strong className={behind > 0 ? "text-danger" : "text-success"}>
              {behind === 0 ? "level" : `${count ? Math.abs(behind) : currency(Math.abs(behind))} ${behind > 0 ? "behind" : "ahead"}`}
            </strong>{" "}
            {behind === 0 ? "with" : "of"} {compareLabel}
          </span>
        )}
      </div>
      <div className="h-60 sm:h-64" role="img" aria-label={`Running ${count ? "order count" : "sales total"} today compared with ${compareLabel}, by hour in India Standard Time`}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={shown} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="var(--k-chart-grid)" vertical={false} strokeDasharray="3 3" />
            <XAxis dataKey="label" {...chartAxis} minTickGap={28} />
            <YAxis width={48} {...chartAxis} allowDecimals={false} tickFormatter={count ? undefined : money} />
            <Tooltip content={<SalesTooltip count={count} />} />
            <Area type="monotone" dataKey="then" name={compareLabel} stroke="var(--k-chart-compare)" strokeDasharray="4 3" strokeWidth={2} fill="transparent" {...motion} />
            <Area type="monotone" dataKey="today" name="Today" stroke="var(--k-chart-1)" strokeWidth={2.5} fill="var(--k-chart-1)" fillOpacity={0.14} connectNulls={false} {...motion} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </DashboardCard>
  );
}
export function SalesPerformanceChart({ data, today }) {
  const motion = useChartMotion();
  const series = today
    ? hourlySeries(data.hourly)
    : data.daily.map((item) => ({
        ...item,
        label: new Date(`${item.date}T12:00:00`).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
        }),
      }));
  return (
    <DashboardCard title="Sales performance">
      <div className="mb-4 grid grid-cols-3 gap-2 border-b border-line pb-3">
        {[
          ["Total Sales", data.summary.sales],
          ["Total Expenses", data.summary.expenses],
          ["Net", data.summary.netEarnings],
        ].map(([name, value]) => (
          <div key={name} className="min-w-0">
            <small className="block text-[11px] text-fg-3">{name}</small>
            <strong className="block truncate text-[15px] font-bold">{currency(value)}</strong>
          </div>
        ))}
      </div>
      {data.summary.orders || (!today && data.summary.expenses) ? (
        <>
          <div
            className="h-64 sm:h-72"
            role="img"
            aria-label={
              today
                ? "Hourly sales and order totals in India Standard Time"
                : "Daily sales and expenses for the selected period"
            }
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={series}
                margin={{ top: 10, right: 8, bottom: 0, left: 0 }}
              >
                <CartesianGrid
                  stroke="var(--k-chart-grid)"
                  vertical={false}
                  strokeDasharray="3 3"
                />
                <XAxis dataKey="label" {...chartAxis} minTickGap={28} />
                <YAxis
                  width={48}
                  {...chartAxis}
                  tickFormatter={(value) =>
                    value >= 100000
                      ? `₹${(value / 100000).toFixed(1)}L`
                      : value >= 1000
                        ? `₹${(value / 1000).toFixed(0)}k`
                        : `₹${value}`
                  }
                  allowDecimals={false}
                />
                <Tooltip content={<SalesTooltip hourly={today} />} />
                <Area
                  type="monotone"
                  dataKey="sales"
                  name="Sales"
                  stroke="var(--k-chart-1)"
                  strokeWidth={2.5}
                  fill="var(--k-chart-1)"
                  fillOpacity={0.14}
                  {...motion}
                />
                {!today && (
                  <Area
                    type="monotone"
                    dataKey="expenses"
                    name="Expenses"
                    stroke="var(--k-chart-3)"
                    fill="var(--k-chart-3)"
                    fillOpacity={0.1}
                    strokeWidth={2}
                    {...motion}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-fg-2 [&_i]:inline-block [&_i]:size-2.5 [&_i]:rounded-full [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1.5">
            <span>
              <i style={{ background: colors[0] }} />
              Sales
            </span>
            {!today && (
              <span>
                <i style={{ background: "var(--k-chart-3)" }} />
                Expenses
              </span>
            )}
            <small className="ml-auto text-fg-3">{today ? "Hourly · IST" : "Daily · IST"}</small>
          </div>
        </>
      ) : (
        <DashboardEmpty
          message={
            today
              ? "No sales recorded yet today."
              : "No sales or expenses recorded in this period."
          }
          sale
        />
      )}
    </DashboardCard>
  );
}
// Donut on the left, amounts and shares on the right (TabDashboardLive), and
// how the biggest method's share moved against the comparison day.
export function PaymentMethodChart({ payments, previous, compareLabel = "", title = "Payment split" }) {
  const motion = useChartMotion();
  const rows = paymentRows(payments)
    .filter((row) => row.total > 0 || row.name !== "Other")
    .sort((a, b) => b.total - a.total);
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  const share = (row) => (total ? Math.round((row.total / total) * 100) : 0);
  let note = null;
  if (previous && compareLabel && total && rows[0].total > 0) {
    const before = paymentRows(previous);
    const beforeTotal = before.reduce((sum, row) => sum + row.total, 0);
    if (beforeTotal) {
      const was = Math.round(((before.find((row) => row.name === rows[0].name)?.total || 0) / beforeTotal) * 100);
      const moved = share(rows[0]) - was;
      note = moved
        ? `${rows[0].name} share is ${moved > 0 ? "up" : "down"} ${Math.abs(moved)} point${Math.abs(moved) === 1 ? "" : "s"} ${compareLabel}`
        : `${rows[0].name} share is the same as ${compareLabel.replace(/^vs /, "")}`;
    }
  }
  return (
    <DashboardCard title={title}>
      <div className="flex flex-1 items-center gap-x-4 sm:gap-x-6">
        <div className="relative size-[104px] shrink-0 sm:size-[120px]">
          {total > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={rows.filter((row) => row.total > 0)}
                  dataKey="total"
                  nameKey="name"
                  innerRadius="62%"
                  outerRadius="97%"
                  startAngle={90}
                  endAngle={-270}
                  stroke="var(--k-surface)"
                  strokeWidth={3}
                  {...motion}
                >
                  {rows
                    .filter((row) => row.total > 0)
                    .map((row) => (
                      <Cell key={row.name} fill={row.color} />
                    ))}
                </Pie>
                <Tooltip formatter={(value) => currency(value)} {...chartTooltip} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="size-full rounded-full border-[20px] border-surface-3" aria-hidden="true" />
          )}
        </div>
        <div className="grid min-w-0 flex-1 gap-2.5">
          {rows.map((row) => (
            <div key={row.name} className="grid grid-cols-[1fr_auto_2.5rem] items-center gap-2 text-[13px] sm:gap-3 sm:text-[14px]">
              <span className="inline-flex items-center gap-2 text-fg">
                <i className="size-2.5 rounded-[3px]" style={{ background: row.color }} />
                {row.name}
              </span>
              <strong className="font-semibold tabular-nums">{currency(row.total)}</strong>
              <small className="text-right text-[13px] tabular-nums text-fg-2">{share(row)}%</small>
            </div>
          ))}
          {!total && <p className="text-[13px] text-fg-2">No payments collected yet.</p>}
          {note && <p className="mt-1 text-[13px] text-fg-2">{note}</p>}
        </div>
      </div>
    </DashboardCard>
  );
}
