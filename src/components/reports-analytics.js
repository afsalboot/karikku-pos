"use client";
import Select from "@/components/ui/select";
import DateInput from "@/components/ui/date-input";
import { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { Download, Printer } from "lucide-react";
import { useData } from "@/hooks/useData";
import { previousRange } from "./dashboard/period";
import { formatCurrency } from "@/lib/client";
import { businessDate } from "@/lib/dates";
import { ErrorBanner, PageHeading } from "@/components/ui/shared";
import { usePhone, useDelayed } from "@/components/ui/use-media";
import {
  reportRange,
  reportPayments,
  reportHours,
  reportTimeline,
  reportCsv,
} from "@/lib/report-presentation";
import {
  alert,
  btn,
  chartAxis,
  chartTooltip,
  cx,
  iconBtn,
  label as fieldLabel,
  pageStack,
  pill,
  skeleton,
  statCard,
  statGrid,
  statLabel,
  statNote,
  statValue,
  table,
  tableScroll,
  td,
  th,
  tr,
} from "@/components/ui/kit";

const reportCard =
  "flex min-w-0 flex-col gap-4 overflow-hidden rounded-card border border-line bg-surface p-4 sm:p-5 print:break-inside-avoid print:shadow-none";
const twoUp = "grid items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0";
const bar = "block h-full rounded-full bg-[var(--k-chart-1)]";
const track = "block h-2 overflow-hidden rounded-full bg-surface-3";

const methods = ["Cash", "UPI", "Card"],
  // Same colour per method as the dashboard and the payment chips:
  // Cash mango, UPI blue, Card green.
  colors = ["var(--k-chart-2)", "var(--k-chart-3)", "var(--k-chart-1)"];
const dateLabel = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Kolkata",
});
const getRange = (period) => reportRange(period, businessDate());
const rows = (items) => (Array.isArray(items) ? items : []);

export default function ReportsAnalytics() {
  const [period, setPeriod] = useState("today"),
    [range, setRange] = useState(() => getRange("today")),
    [sort, setSort] = useState("revenue");
  const [draft, setDraft] = useState(range);
  const [rangeError, setRangeError] = useState("");
  const [showAll, setShowAll] = useState(false);
  const phone = usePhone();
  const report = useData(`/reports?${new URLSearchParams(range)}`),
    data = report.data,
    summary = data?.summary;
  // The same number of days immediately before, for the change chips.
  const previous = useData(`/reports?view=summary&${new URLSearchParams(previousRange(range))}`);
  const before = previous.data?.summary;
  const slow = useDelayed(report.loading);
  const days = Math.max(
    1,
    Math.round(
      (new Date(`${range.to}T12:00:00`) - new Date(`${range.from}T12:00:00`)) /
        86400000,
    ) + 1,
  );
  const compareText = days === 1 ? "vs day before" : `vs previous ${days} days`;
  const payments = useMemo(
    () => reportPayments(data?.payments),
    [data?.payments],
  );
  const ranked = useMemo(
    () =>
      [...rows(data?.products)].sort(
        (a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name),
      ),
    [data?.products],
  );
  const grossTotal = rows(data?.categories).reduce(
    (sum, row) => sum + row.revenue,
    0,
  );
  const timeline = useMemo(
    () => reportTimeline(rows(data?.daily)),
    [data?.daily],
  );
  const products = useMemo(
    () =>
      [...rows(data?.products)].sort((a, b) =>
        sort === "name"
          ? a.name.localeCompare(b.name)
          : sort === "quantity"
            ? b.quantity - a.quantity
            : b.revenue - a.revenue,
      ),
    [data?.products, sort],
  );
  const hourly = useMemo(() => {
    if (days > 1)
      return rows(data?.daily).map((item) => ({
        label: dateLabel.format(new Date(`${item.date}T12:00:00+05:30`)),
        sales: item.sales,
      }));
    return reportHours(data?.hourly);
  }, [data?.daily, data?.hourly, days]);
  const topProduct = ranked[0],
    topCategory = rows(data?.categories)[0],
    peak = hourly.reduce(
      (best, item) => (item.sales > (best?.sales || 0) ? item : best),
      null,
    ),
    topPayment = [...payments].sort((a, b) => b.amount - a.amount)[0];
  const setPreset = (next) => {
    setPeriod(next);
    setRangeError("");
    setShowAll(false);
    if (next !== "custom") {
      const selected = getRange(next);
      setRange(selected);
      setDraft(selected);
    } else setDraft(range);
  };
  const exportCsv = () => {
    if (!data) return;
    const csv = reportCsv(data, range);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    link.download = `karikku-report-${range.from}-to-${range.to}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  const presets = [
    ["today", "Today"],
    ["yesterday", "Yesterday"],
    ["thisWeek", "This week"],
    ["lastWeek", "Last week"],
    ["thisMonth", "This month"],
    ["lastMonth", "Last month"],
    ["custom", "Custom"],
  ];
  const applyRange = (event) => {
    event.preventDefault();
    const span = (Date.parse(draft.to) - Date.parse(draft.from)) / 86400000;
    if (
      !draft.from ||
      !draft.to ||
      !Number.isFinite(span) ||
      span < 0 ||
      span > 365
    ) {
      setRangeError("Choose a valid range of up to 366 days.");
      return;
    }
    setRangeError("");
    setRange(draft);
    setShowAll(false);
  };
  const rangeText = (() => {
    const from = new Date(`${range.from}T12:00:00+05:30`);
    const to = new Date(`${range.to}T12:00:00+05:30`);
    const year = range.to.slice(0, 4);
    if (range.from === range.to) return `${dateLabel.format(from)} ${year}`;
    if (range.from.slice(0, 7) === range.to.slice(0, 7))
      return `${from.getDate()}–${dateLabel.format(to)} ${year}`;
    return `${dateLabel.format(from)} – ${dateLabel.format(to)} ${year}`;
  })();
  return (
    <div className={cx("reports-workspace", pageStack)}>
      <PageHeading title="Reports" description={`${rangeText} · IST`}>
        <div className="flex flex-wrap items-center gap-2.5 print:hidden">
          {!phone && (
            <div className="flex w-48 items-center">
              <Select
                aria-label="Period"
                value={period}
                onChange={(e) => setPreset(e.target.value)}
              >
                {presets.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l === "Custom" ? "Custom range" : l}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <button
            className={phone ? iconBtn : btn("secondary")}
            disabled={!data}
            onClick={() => window.print()}
            aria-label="Print"
          >
            <Printer size={17} />
            {!phone && "Print"}
          </button>
          <button
            className={
              phone ? cx(iconBtn, "border-brand text-brand") : btn("primary")
            }
            onClick={exportCsv}
            disabled={!data}
            aria-label="Export"
          >
            <Download size={17} />
            {!phone && "Export"}
          </button>
        </div>
      </PageHeading>
      <p className="hidden text-xs print:block">
        Report period: {range.from} to {range.to} · India Standard Time
      </p>
      {phone && (
        <div
          className="-mx-4 -mb-2 flex gap-2 overflow-x-auto px-4 print:hidden [scrollbar-width:none]"
          role="group"
          aria-label="Period"
        >
          {presets.map(([v, l]) => (
            <button
              key={v}
              type="button"
              className={cx(pill, "shrink-0")}
              aria-pressed={period === v}
              onClick={() => setPreset(v)}
            >
              {l}
            </button>
          ))}
        </div>
      )}
      {period === "custom" && (
        <form
          className="flex flex-wrap items-end gap-2.5 print:hidden max-sm:grid max-sm:grid-cols-2 [&>label]:min-w-0 sm:[&>label]:w-44"
          onSubmit={applyRange}
        >
          <DateField
            label="From date"
            rangeStart={draft.from}
            rangeEnd={draft.to}
            value={draft.from}
            onChange={(from) => setDraft({ ...draft, from })}
          />
          <DateField
            label="To date"
            rangeStart={draft.from}
            rangeEnd={draft.to}
            value={draft.to}
            onChange={(to) => setDraft({ ...draft, to })}
          />
          <button
            className={cx(btn("primary"), "max-sm:col-span-2")}
            type="submit"
          >
            Apply
          </button>
          {rangeError && (
            <p
              className={cx(alert("danger"), "w-full max-sm:col-span-2")}
              role="alert"
            >
              {rangeError}
            </p>
          )}
        </form>
      )}
      {report.error ? (
        <ErrorBanner message={report.error} retry={report.refresh} />
      ) : report.loading || !data ? (
        slow ? (
          <Skeleton />
        ) : (
          <div className="h-64" role="status" aria-label="Loading report" />
        )
      ) : (
        <>
          <section className={statGrid} aria-label="Report totals">
            <Kpi
              label="Gross sales"
              current={summary.sales}
              before={before?.sales}
              compare={compareText}
              value={formatCurrency(summary.sales)}
              note={`${summary.orders} ${summary.orders === 1 ? "bill" : "bills"}`}
            />
            <Kpi label="Expenses" value={formatCurrency(summary.expenses)} current={summary.expenses} before={before?.expenses} compare={compareText} inverse />
            <Kpi
              label="Net profit"
              current={summary.netEarnings}
              before={before?.netEarnings}
              compare={compareText}
              value={formatCurrency(summary.netEarnings)}
              note="Sales − expenses"
              tone={summary.netEarnings < 0 ? "text-danger" : ""}
            />
            <Kpi
              label="Average bill"
              current={summary.averageBill}
              before={before?.averageBill}
              compare={compareText}
              value={formatCurrency(summary.averageBill)}
              note={
                summary.discount
                  ? `${formatCurrency(summary.discount)} discount given`
                  : "No discounts"
              }
            />
          </section>
          <section
            className={cx(
              twoUp,
              "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]",
            )}
          >
            <article className={reportCard}>
              <Heading
                title="Sales vs expenses"
                sub={
                  days === 1
                    ? "Daily totals · hourly sales shown below"
                    : days > 180
                      ? "Monthly totals for the selected period"
                      : days > 62
                        ? "Weekly totals for the selected period"
                        : "Daily performance for the selected period"
                }
              />
              {summary.orders || summary.expenses ? (
                <SalesChart data={timeline} />
              ) : (
                <Empty text="No sales or expenses were recorded for this period." />
              )}
            </article>
            <article className={reportCard}>
              <Heading
                title="Payment methods"
                sub="Completed payment allocations"
              />
              {payments.some((p) => p.amount) ? (
                <>
                  <div className="relative h-52">
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie
                          data={payments.filter((p) => p.amount)}
                          isAnimationActive={false}
                          dataKey="amount"
                          nameKey="name"
                          innerRadius={58}
                          outerRadius={78}
                          paddingAngle={3}
                        >
                          {payments
                            .filter((p) => p.amount)
                            .map((p) => (
                              <Cell
                                key={p.name}
                                fill={colors[methods.indexOf(p.name)]}
                              />
                            ))}
                        </Pie>
                        <Tooltip
                          {...chartTooltip}
                          formatter={(v) => formatCurrency(v)}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <strong className="font-display text-[20px] font-semibold tabular-nums">
                        {formatCurrency(
                          payments.reduce((s, p) => s + p.amount, 0),
                        )}
                      </strong>
                      <span className="text-[12px] text-fg-2">Payments</span>
                    </div>
                  </div>
                  <div className="payment-list flex flex-col divide-y divide-line-soft">
                    {payments.map((p, i) => (
                      <div
                        key={p.name}
                        className="flex items-center gap-2.5 py-2.5 text-[13px]"
                      >
                        <i
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ background: colors[methods.indexOf(p.name)] }}
                        />
                        <span className="mr-auto">
                          {p.name === "UPI" ? "UPI / GPay" : p.name}
                        </span>
                        <strong className="font-semibold tabular-nums">
                          {formatCurrency(p.amount)}
                        </strong>
                        <small className="w-12 text-right text-[12px] tabular-nums text-fg-2">
                          {p.percent.toFixed(1)}%
                        </small>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <Empty text="No completed payments for this period." />
              )}
            </article>
          </section>
          <section className={twoUp}>
            <article className={reportCard}>
              <Heading
                title={days === 1 ? "Sales by hour" : "Sales by day"}
                sub="Find your busiest selling times"
              />
              {summary.orders ? (
                <div className="h-60">
                  <ResponsiveContainer>
                    <BarChart data={hourly} accessibilityLayer>
                      <CartesianGrid
                        stroke="var(--k-chart-grid)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="label"
                        {...chartAxis}
                        interval="preserveStartEnd"
                      />
                      <YAxis
                        {...chartAxis}
                        width={44}
                        tickFormatter={(v) => `₹${v}`}
                      />
                      <Tooltip
                        {...chartTooltip}
                        formatter={(v) => formatCurrency(v)}
                      />
                      <Bar
                        isAnimationActive={false}
                        dataKey="sales"
                        name="Sales"
                        fill="var(--k-chart-1)"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <Empty text="No sales were recorded for this period." />
              )}
            </article>
            <article className={reportCard}>
              <Heading title="Top products" sub="By selected-period revenue" />
              {products.length ? (
                <div className="top-products flex flex-col gap-3.5">
                  {ranked.slice(0, 5).map((p, i) => (
                    <div
                      key={p._id || p.name}
                      className="flex items-center gap-3"
                    >
                      <b
                        className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-[13px] font-bold text-fg-2"
                        aria-label={`Rank ${i + 1}`}
                      >
                        {i + 1}
                      </b>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <strong className="truncate text-[13px] font-semibold">
                          {p.name}
                        </strong>
                        <small className="text-[12px] text-fg-2">
                          {p.quantity} sold ·{" "}
                          {grossTotal
                            ? ((p.revenue / grossTotal) * 100).toFixed(1)
                            : 0}
                          % of gross revenue
                        </small>
                        <em className={track}>
                          <i
                            className={bar}
                            style={{
                              width: `${(p.revenue / (grossTotal || 1)) * 100}%`,
                            }}
                          />
                        </em>
                      </span>
                      <strong className="text-[13px] font-semibold tabular-nums">
                        {formatCurrency(p.revenue)}
                      </strong>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty text="No products were sold for this period." />
              )}
              {products.length > 0 && (
                <a
                  className="self-start text-[13px] font-semibold text-brand-fg hover:underline print:hidden"
                  href="#report-products"
                  onClick={() => setShowAll(true)}
                >
                  View all products
                </a>
              )}
            </article>
          </section>
          <section className={twoUp}>
            <Table
              title="By category"
              sub="Revenue before invoice-level discounts and tax"
              rows={rows(data.categories)}
              cols={[
                ["Category", "name"],
                ["Qty sold", "quantity"],
                ["Revenue", "revenue", true],
                ["Share", "percent"],
              ]}
              value={(r, k, m) =>
                k === "percent" ? (
                  <span className="flex min-w-28 items-center gap-2">
                    <span className="w-12 tabular-nums">
                      {grossTotal
                        ? ((r.revenue / grossTotal) * 100).toFixed(1)
                        : 0}
                      %
                    </span>
                    <span className={cx(track, "flex-1")}>
                      <i
                        className={bar}
                        style={{
                          width: `${grossTotal ? (r.revenue / grossTotal) * 100 : 0}%`,
                        }}
                      />
                    </span>
                  </span>
                ) : m ? (
                  formatCurrency(r[k])
                ) : (
                  r[k]
                )
              }
            />
            <article className={reportCard}>
              <Heading
                title="Expenses by category"
                sub="Selected-period business expenses"
              />
              {rows(data.expenseCategories).length ? (
                <div className="flex max-h-80 flex-col gap-3.5 overflow-y-auto print:max-h-none print:overflow-visible">
                  {data.expenseCategories.map((r) => (
                    <div
                      key={r._id || r.name}
                      className="grid grid-cols-[minmax(0,1fr)_auto_3rem] items-center gap-x-3 gap-y-1.5 text-[13px]"
                    >
                      <span className="flex min-w-0 items-center gap-2 truncate">
                        <i className="size-2.5 shrink-0 rounded-full bg-[var(--k-chart-1)]" />
                        {r.name || "Uncategorised"}
                      </span>
                      <strong className="font-semibold tabular-nums">
                        {formatCurrency(r.amount)}
                      </strong>
                      <small className="text-right text-xs tabular-nums text-fg-3">
                        {summary.expenses
                          ? ((r.amount / summary.expenses) * 100).toFixed(1)
                          : 0}
                        %
                      </small>
                      <em className={cx(track, "col-span-3")}>
                        <i
                          className={bar}
                          style={{
                            width: `${summary.expenses ? (r.amount / summary.expenses) * 100 : 0}%`,
                          }}
                        />
                      </em>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty text="No expenses recorded for this period." />
              )}
            </article>
          </section>
          <Table
            id="report-products"
            title="Product sales"
            sub="Gross revenue before bill discounts and tax. Product-level discount and net allocations are unavailable."
            controls={
              <Select
                aria-label="Sort products"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="revenue">Sort: revenue</option>
                <option value="quantity">Sort: quantity</option>
                <option value="name">Sort: product name</option>
              </Select>
            }
            rows={products}
            visibleLimit={showAll ? products.length : 10}
            footer={
              products.length > 10 && (
                <button
                  className={btn("secondary")}
                  onClick={() => setShowAll(!showAll)}
                >
                  {showAll
                    ? "Show first 10"
                    : `View all ${products.length} products`}
                </button>
              )
            }
            cols={[
              ["Product", "name"],
              ["Category", "categoryName"],
              ["Qty sold", "quantity"],
              ["Gross sales", "revenue", true],
            ]}
            value={(r, k, m) =>
              m ? formatCurrency(r[k]) : r[k] || "Uncategorised"
            }
          />
          <Table
            title="Cashiers"
            sub="Completed sales only. Gross includes tax and rounding; net is after discounts."
            rows={rows(data.cashiers)}
            cols={[
              ["Cashier", "name"],
              ["Orders", "orders"],
              ["Gross", "gross", true],
              ["Discounts", "discount", true],
              ["Net", "sales", true],
              ["Average bill", "averageBill", true],
            ]}
            value={(r, k, m) => (m ? formatCurrency(r[k]) : r[k])}
          />
          {(topProduct || topCategory || peak?.sales || topPayment?.amount) && (
            <section className={cx(reportCard, "business-summary")}>
              <Heading
                title="Highlights"
                sub="Calculated from the selected period"
              />
              <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
                {topProduct && (
                  <Insight label="Best seller" value={topProduct.name} />
                )}{" "}
                {topCategory && (
                  <Insight label="Top category" value={topCategory.name} />
                )}{" "}
                {peak?.sales > 0 && (
                  <Insight
                    label={days === 1 ? "Busiest hour" : "Best day"}
                    value={peak.label}
                  />
                )}{" "}
                {topPayment?.amount > 0 && (
                  <Insight
                    label="Most used payment"
                    value={
                      topPayment.name === "UPI" ? "UPI / GPay" : topPayment.name
                    }
                  />
                )}
              </dl>
            </section>
          )}
          <p className="text-[12px] leading-relaxed text-fg-2">
            Completed orders only. Product, category and cashier reports include
            up to 500 groups. Payment breakdown shows Cash, UPI and Card
            allocations; historical methods outside these are excluded. All
            dates use India Standard Time.
          </p>
        </>
      )}
    </div>
  );
}
function DateField({ label, value, onChange, rangeStart, rangeEnd }) {
  return (
    <label className={fieldLabel}>
      <span>{label}</span>
      <DateInput
        rangeStart={rangeStart}
        rangeEnd={rangeEnd}
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
function Kpi({ label, value, note, tone = "", current, before, compare, inverse = false }) {
  const delta = before === undefined ? null : current - before;
  const percent = delta === null || !before ? null : Math.round((delta / Math.abs(before)) * 100);
  const good = inverse ? delta < 0 : delta > 0;
  return (
    <article className={cx("report-kpi", statCard, "print:shadow-none")}>
      <small className={statLabel}>{label}</small>
      <strong className={cx(statValue, "truncate", tone)}>{value}</strong>
      {note && <em className={cx(statNote, "not-italic")}>{note}</em>}
      {percent !== null && (
        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-fg-2">
          <span
            className={cx(
              "inline-flex items-center rounded-full px-2 py-0.5 font-bold tabular-nums",
              delta === 0 ? "bg-surface-3 text-neutral-ink" : good ? "bg-brand-soft text-brand-ink" : "bg-danger-soft text-danger-ink",
            )}
          >
            {delta > 0 ? "▲" : delta < 0 ? "▼" : ""}
            <span className="sr-only">{delta > 0 ? "Up " : delta < 0 ? "Down " : "No change "}</span>
            {Math.abs(percent)}%
          </span>
          {compare}
        </span>
      )}
    </article>
  );
}
function Heading({ title, sub }) {
  return (
    <header>
      <h2 className="font-display text-[18px] font-semibold leading-6">
        {title}
      </h2>
      {sub && <p className="mt-0.5 text-[13px] text-fg-2">{sub}</p>}
    </header>
  );
}
function SalesChart({ data }) {
  return (
    <div className="h-72 max-sm:h-[265px]">
      <ResponsiveContainer>
        <BarChart data={data} accessibilityLayer>
          <CartesianGrid stroke="var(--k-chart-grid)" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={(v) =>
              dateLabel.format(new Date(`${v}T12:00:00+05:30`))
            }
            {...chartAxis}
          />
          <YAxis {...chartAxis} width={46} tickFormatter={(v) => `₹${v}`} />
          <Tooltip
            {...chartTooltip}
            labelFormatter={(v, payload) => {
              const row = payload?.[0]?.payload;
              return row?.from
                ? `${row.from} – ${row.to}`
                : dateLabel.format(new Date(`${v}T12:00:00+05:30`));
            }}
            formatter={(v, n) => [formatCurrency(v), n]}
          />
          <Bar
            isAnimationActive={false}
            dataKey="sales"
            name="Sales"
            fill="var(--k-chart-1)"
            radius={[4, 4, 0, 0]}
          />
          <Bar
            isAnimationActive={false}
            dataKey="expenses"
            name="Expenses"
            fill="var(--k-chart-2)"
            radius={[4, 4, 0, 0]}
          />
          <Legend
            iconType="circle"
            wrapperStyle={{ fontSize: 11, color: "var(--k-fg-2)" }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
function Empty({ text }) {
  return (
    <div className="flex min-h-32 items-center justify-center rounded-control bg-surface-2 px-5 text-center text-[14px] text-fg-2">
      <p>{text}</p>
    </div>
  );
}
function Table({
  id,
  title,
  sub,
  rows,
  cols,
  value,
  controls,
  footer,
  visibleLimit = rows.length,
}) {
  return (
    <section id={id} className={cx(reportCard, "print:break-inside-auto")}>
      <Heading title={title} sub={sub} />
      {controls && (
        <div className="w-56 max-w-full print:hidden">{controls}</div>
      )}
      {rows.length ? (
        <div className={cx(tableScroll, "print:overflow-visible")}>
          <table className={cx(table, "print:w-full print:min-w-0")}>
            <thead>
              <tr>
                {cols.map(([l]) => (
                  <th key={l} className={th}>
                    {l}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, index) => (
                <tr
                  key={r._id || r.name}
                  className={cx(
                    tr,
                    "print:break-inside-avoid",
                    index >= visibleLimit && "hidden print:table-row",
                  )}
                >
                  {cols.map(([, k, m]) => (
                    <td key={k} className={td}>
                      {value(r, k, m)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty text="No data available for this period." />
      )}
      {footer && (
        <footer className="flex justify-center print:hidden">{footer}</footer>
      )}
    </section>
  );
}
function Insight({ label, value }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-control bg-surface-2 px-3.5 py-3">
      <dt className="text-[12px] text-fg-2">{label}</dt>
      <dd className="truncate font-display text-[18px] font-semibold">
        {value}
      </dd>
    </div>
  );
}
function Skeleton() {
  return (
    <div
      className="flex flex-col gap-5"
      role="status"
      aria-label="Loading report"
    >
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
