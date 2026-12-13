"use client";

import { useEffect, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { Receipt, WalletCards } from "lucide-react";
import { api, formatCurrency } from "@/lib/client";
import { businessDate } from "@/lib/dates";
import {
  summarizeExpenses,
  filterExpenses,
  previousExpenseRange,
  expenseDays,
} from "@/lib/expense-insights";
import {
  badge,
  cardPad,
  chartAxis,
  chartTooltip,
  cx,
  sectionTitle,
  skeleton,
} from "@/components/ui/kit";

// Read every API page before showing totals; never infer analytics from one table page.
export function useExpenseRecords(range) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState({});
  const key = `${range.from}:${range.to}:${version}`;
  useEffect(() => {
    const controller = new AbortController();
    async function read(period) {
      const params = new URLSearchParams({ ...period, limit: 100 });
      const first = await api(`/expenses?${params}&page=1`, {
        signal: controller.signal,
      });
      const items = [...first.items];
      for (let page = 2; page <= first.pages; page++) {
        const next = await api(`/expenses?${params}&page=${page}`, {
          signal: controller.signal,
        });
        items.push(...next.items);
      }
      return items;
    }
    Promise.all([read(range), read(previousExpenseRange(range))])
      .then(([items, previous]) => {
        if (!controller.signal.aborted) setState({ key, items, previous });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ key, error: error.message });
      });
    return () => controller.abort();
  }, [key, range]);
  return {
    items: state.key === key ? state.items || [] : [],
    previous: state.key === key ? state.previous || [] : [],
    loading: state.key !== key,
    error: state.key === key ? state.error : "",
    refresh: () => setVersion((value) => value + 1),
  };
}

export function ExpenseInsights({ items, previous, filters, range }) {
  const summary = summarizeExpenses(items);
  const previousTotal = summarizeExpenses(
    filterExpenses(previous, filters),
  ).amount;
  const change = previousTotal
    ? ((summary.amount - previousTotal) / previousTotal) * 100
    : null;
  const amounts = new Map();
  items.forEach((item) => {
    const day = businessDate(new Date(item.expenseDate));
    amounts.set(day, (amounts.get(day) || 0) + item.amount);
  });
  const daily = expenseDays(range).map((date) => ({
    date,
    amount: amounts.get(date) || 0,
  }));
  const previousRange = previousExpenseRange(range);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(300px,1fr)]">
      <section className={cx(cardPad, "flex min-w-0 flex-col gap-4")}>
        <header className="flex items-start justify-between gap-3">
          <div>
            <h2 className={sectionTitle}>Spending by day</h2>
            <p className="mt-1 text-[13px] text-fg-2">
              Each day in the selected dates
            </p>
          </div>
          <WalletCards size={18} className="text-fg-3" />
        </header>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 [&>div]:flex [&>div]:flex-col [&>div]:gap-0.5 [&_strong]:font-display [&_strong]:text-[22px] [&_strong]:font-semibold [&_strong]:tabular-nums [&_small]:text-[12px] [&_small]:text-fg-2">
          <div>
            <strong>{formatCurrency(summary.amount)}</strong>
            <small>Current period</small>
          </div>
          <div>
            <strong>{formatCurrency(previousTotal)}</strong>
            <small>Previous {daily.length}-day period</small>
          </div>
          <span
            className={cx(
              badge(change > 0 ? "warning" : change < 0 ? "brand" : "neutral"),
              "ml-auto",
            )}
          >
            {change === null
              ? summary.amount
                ? "No prior spending"
                : "No change"
              : `${change > 0 ? "+" : ""}${change.toFixed(1)}%`}
          </span>
        </div>
        <p className="text-[12px] text-fg-2">
          Compared with {previousRange.from} – {previousRange.to}. Same filters
          applied.
        </p>
        {items.length ? (
          <div className="h-64 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={daily}
                margin={{ top: 12, right: 8, left: 0, bottom: 0 }}
                accessibilityLayer
              >
                <CartesianGrid
                  vertical={false}
                  stroke="var(--k-chart-grid)"
                  strokeDasharray="3 3"
                />
                <XAxis
                  dataKey="date"
                  tickFormatter={(value) =>
                    new Date(`${value}T12:00:00`).toLocaleDateString("en-IN", {
                      day: "2-digit",
                      month: "short",
                    })
                  }
                  {...chartAxis}
                  minTickGap={35}
                />
                <YAxis
                  width={58}
                  {...chartAxis}
                  tickFormatter={(value) =>
                    `₹${value >= 1000 ? `${+(value / 1000).toFixed(1)}k` : value}`
                  }
                />
                <Tooltip
                  {...chartTooltip}
                  formatter={(value) => [formatCurrency(value), "Expenses"]}
                  labelFormatter={(value) =>
                    new Date(`${value}T12:00:00`).toLocaleDateString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })
                  }
                />
                <Bar
                  dataKey="amount"
                  fill="var(--k-chart-1)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex h-64 flex-col items-center justify-center gap-1.5 rounded-control bg-surface-2 text-center">
            <Receipt size={28} className="text-fg-3" />
            <p className="text-sm font-semibold">No spending in this period</p>
            <small className="text-xs text-fg-3">
              Your daily expense trend will appear here.
            </small>
          </div>
        )}
      </section>
      <div className="flex min-w-0 flex-col gap-4">
        <ExpenseDistribution
          title="By category"
          rows={summary.categories}
          total={summary.amount}
        />
        <ExpenseDistribution
          title="By payment"
          rows={summary.payments.map((row) => ({
            ...row,
            _id: row._id === "UPI" ? "GPay / UPI" : row._id,
          }))}
          total={summary.amount}
        />
      </div>
    </div>
  );
}

function ExpenseDistribution({ title, rows, total }) {
  return (
    <section className={cx(cardPad, "flex flex-col gap-3")}>
      <h2 className={sectionTitle}>{title}</h2>
      {rows.length ? (
        <div className="flex flex-col gap-3">
          {rows.map((row) => {
            const percent = total ? (row.amount / total) * 100 : 0;
            return (
              <div key={row._id} className="flex flex-col gap-1.5">
                <div className="flex items-baseline gap-2 text-[13px]">
                  <span className="mr-auto truncate">{row._id}</span>
                  <strong className="font-semibold tabular-nums">
                    {formatCurrency(row.amount)}
                  </strong>
                  <small className="w-12 text-right text-[12px] tabular-nums text-fg-2">
                    {percent.toFixed(1)}%
                  </small>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-surface-3">
                  <i
                    className="block h-full rounded-full bg-[var(--k-chart-1)]"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-[13px] text-fg-2">No expenses to break down yet.</p>
      )}
    </section>
  );
}

export function ExpenseSkeleton({ compact = false }) {
  return (
    <div
      className={
        compact
          ? "flex flex-col gap-2.5 p-5"
          : "grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
      }
      role="status"
      aria-label="Loading expenses"
    >
      <span className="sr-only">Loading expenses</span>
      {Array.from({ length: compact ? 5 : 4 }, (_, i) => (
        <i
          key={i}
          className={cx(skeleton, "block", compact ? "h-12" : "h-28")}
        />
      ))}
    </div>
  );
}
