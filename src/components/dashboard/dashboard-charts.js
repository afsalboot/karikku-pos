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
// Categorical slots in fixed order (validated for light and dark in theme.css).
const colors = [
  "var(--k-chart-1)",
  "var(--k-chart-2)",
  "var(--k-chart-3)",
  "var(--k-chart-4)",
];
export const paymentRows = (payments) =>
  ["Cash", "UPI", "Card", "Other"].map((name, index) => ({
    name,
    total: payments.find((p) => p._id === name)?.total || 0,
    color: colors[index],
  }));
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
            <Area type="monotone" dataKey="then" name={compareLabel} stroke="var(--k-chart-compare)" strokeDasharray="4 3" strokeWidth={2} fill="transparent" isAnimationActive={false} />
            <Area type="monotone" dataKey="today" name="Today" stroke="var(--k-chart-1)" strokeWidth={2.5} fill="var(--k-chart-1)" fillOpacity={0.14} connectNulls={false} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </DashboardCard>
  );
}
export function SalesPerformanceChart({ data, today }) {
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
                  isAnimationActive={false}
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
                    isAnimationActive={false}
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
export function PaymentMethodChart({ payments, title = "Payment split" }) {
  const rows = paymentRows(payments);
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  return (
    <DashboardCard title={title}>
      <div className="relative h-48">
        {total > 0 ? (
          <>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={rows.filter((row) => row.total > 0)}
                  dataKey="total"
                  nameKey="name"
                  innerRadius={58}
                  outerRadius={76}
                  stroke="var(--k-surface)"
                  strokeWidth={3}
                  isAnimationActive={false}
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
            <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
              <strong className="text-lg font-bold">{currency(total)}</strong>
              <small className="text-[11px] text-fg-3">Total Collected</small>
            </div>
          </>
        ) : (
          <div className="grid h-full place-content-center gap-1 text-center">
            <strong className="text-lg font-bold">{currency(0)}</strong>
            <small className="text-xs text-fg-3">No payments collected</small>
          </div>
        )}
      </div>
      <div className="mt-4 grid divide-y divide-line">
        {rows.map((row) => (
          <div key={row.name} className="grid grid-cols-[1fr_auto_3rem] items-center gap-3 py-2 text-[13px]">
            <span className="inline-flex items-center gap-2 text-fg-2">
              <i className="size-2.5 rounded-full" style={{ background: row.color }} />
              {row.name}
            </span>
            <strong>{currency(row.total)}</strong>
            <small className="text-right text-xs text-fg-3">{total ? Math.round((row.total / total) * 100) : 0}%</small>
          </div>
        ))}
      </div>
    </DashboardCard>
  );
}
