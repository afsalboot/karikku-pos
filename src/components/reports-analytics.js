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
import { previousRange, shiftDate } from "./dashboard/period";
import { istMinutes } from "./dashboard/dashboard-live";
import AnimatedNumber from "@/components/ui/animated-number";
import { formatCurrency } from "@/lib/client";
import { businessDate } from "@/lib/dates";
import { ErrorBanner, PageHeading } from "@/components/ui/shared";
import { usePhone, useDelayed, useChartMotion } from "@/components/ui/use-media";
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
const bar = "bar-grow block h-full rounded-full bg-[var(--k-chart-1)]";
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

// The same calendar days one month earlier (the 31st falls back to the
// month's last day).
function shiftMonth(date) {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 2, Math.min(d, last))).toISOString().slice(0, 10);
}
// What the period is compared with. Today is compared up to the same time of
// day, so a morning is not measured against a whole day.
const compareModes = [
  ["previous", "vs previous period"],
  ["lastWeek", "vs last week"],
  ["lastMonth", "vs last month"],
  ["none", "No comparison"],
];
function compareRange(range, mode, cut) {
  if (mode === "none") return null;
  const base =
    mode === "lastWeek"
      ? { from: shiftDate(range.from, -7), to: shiftDate(range.to, -7) }
      : mode === "lastMonth"
        ? { from: shiftMonth(range.from), to: shiftMonth(range.to) }
        : previousRange(range);
  return cut == null ? base : { ...base, until: String(cut) };
}
const rows = (items) => (Array.isArray(items) ? items : []);

export default function ReportsAnalytics() {
  const [period, setPeriod] = useState("today"),
    [range, setRange] = useState(() => getRange("today")),
    [sort, setSort] = useState("revenue"),
    [compare, setCompare] = useState("previous"),
    // Minutes into today (IST) when today was chosen: the comparison stops there.
    [cut, setCut] = useState(() => istMinutes());
  const [draft, setDraft] = useState(range);
  const [rangeError, setRangeError] = useState("");
  const [showAll, setShowAll] = useState(false);
  const phone = usePhone();
  const report = useData(`/reports?${new URLSearchParams(range)}`),
    data = report.data,
    summary = data?.summary;
  const today = period === "today" && range.from === businessDate() && range.to === range.from;
  const against = compareRange(range, compare, today ? cut : null);
  const previous = useData(against && `/reports?view=summary&${new URLSearchParams(against)}`);
  const before = previous.data?.summary;
  const motion = useChartMotion();
  const slow = useDelayed(report.loading);
  const days = Math.max(
    1,
    Math.round(
      (new Date(`${range.to}T12:00:00`) - new Date(`${range.from}T12:00:00`)) /
        86400000,
    ) + 1,
  );
  const weekday = (date) => new Date(`${date}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "long", timeZone: "Asia/Kolkata" });
  const compareText = !against
    ? ""
    : compare === "lastWeek"
      ? days === 1 ? `vs last ${weekday(range.from)}` : "vs same days last week"
      : compare === "lastMonth"
        ? days === 1 ? `vs ${dateLabel.format(new Date(`${against.from}T12:00:00+05:30`))}` : "vs same days last month"
        : today
          ? "vs yesterday by now"
          : period === "yesterday"
            ? "vs day before"
            : days === 1
              ? "vs day before"
              : `vs previous ${days} days`;
  const compareName = compareText.replace(/^vs /, "");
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
    const was = previous.data;
    if (days > 1) {
      const start = against?.from;
      return rows(data?.daily).map((item, i) => ({
        label: dateLabel.format(new Date(`${item.date}T12:00:00+05:30`)),
        sales: item.sales,
        before: was && start ? rows(was.daily).find((d) => d._id === shiftDate(start, i))?.sales || 0 : undefined,
      }));
    }
    const then = was ? reportHours(was.hourly) : null;
    return reportHours(data?.hourly).map((item, i) => ({ ...item, before: then?.[i].sales }));
  }, [data?.daily, data?.hourly, days, previous.data, against?.from]);
  const beforeProducts = useMemo(
    () => new Map(rows(previous.data?.products).map((p) => [p._id, Number(p.revenue) || 0])),
    [previous.data?.products],
  );
  // The product whose sales grew the most against the comparison.
  const riser = previous.data
    ? ranked
        .map((p) => ({ ...p, gain: p.revenue - (beforeProducts.get(p._id) || 0) }))
        .sort((a, b) => b.gain - a.gain)[0]
    : null;
  const topProduct = ranked[0],
    topCategory = rows(data?.categories)[0],
    peak = hourly.reduce(
      (best, item) => (item.sales > (best?.sales || 0) ? item : best),
      null,
    ),
    topPayment = [...payments].sort((a, b) => b.amount - a.amount)[0];
  const setPreset = (next) => {
    setPeriod(next);
    if (next === "today") setCut(istMinutes());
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
          {!phone && (
            <div className="flex w-52 items-center">
              <CompareSelect value={compare} onChange={setCompare} />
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
      {phone && (
        <div className="print:hidden">
          <CompareSelect value={compare} onChange={setCompare} />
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
          <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8" aria-label="More figures">
            {[
              ["Bills", "orders", false],
              ["Items sold", "itemsSold", false],
              ["Discounts", "discount", true, true],
              ["Refunds", "refunds", true, true],
              ["New customers", "newCustomers", false],
              ["Returning", "returningCustomers", false],
              ["Wallet used", "walletUsed", true],
              ["Cashback given", "cashbackGiven", true],
            ].map(([name, key, money, inverse]) => (
              <Mini
                key={key}
                label={name}
                value={money ? formatCurrency(summary[key] || 0) : Number(summary[key] || 0).toLocaleString("en-IN")}
                current={Number(summary[key] || 0)}
                before={before ? Number(before[key] || 0) : undefined}
                inverse={inverse}
              />
            ))}
          </section>
          {(topProduct || topCategory || peak?.sales || topPayment?.amount) && (
            <section className={cx(reportCard, "business-summary")}>
              <Heading
                title="Highlights"
                sub={compareText ? `Calculated from the selected period · ${compareText}` : "Calculated from the selected period"}
              />
              <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 xl:grid-cols-5">
                {topProduct && <Insight label="Best seller" value={topProduct.name} />}
                {topCategory && <Insight label="Top category" value={topCategory.name} />}
                {peak?.sales > 0 && <Insight label={days === 1 ? "Busiest hour" : "Best day"} value={peak.label} />}
                {topPayment?.amount > 0 && (
                  <Insight label="Most used payment" value={topPayment.name === "UPI" ? "UPI / GPay" : topPayment.name} />
                )}
                {riser?.gain > 0 && (
                  <Insight label="Biggest rise" value={riser.name} note={`+${formatCurrency(riser.gain)}`} />
                )}
              </dl>
            </section>
          )}
          <section className={cx(twoUp, "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]")}>
            <article className={reportCard}>
              <Heading
                title={days === 1 ? "Sales by hour" : "Sales by day"}
                sub={compareText ? `Bars ${compareText} beside each ${days === 1 ? "hour" : "day"}` : "Find your busiest selling times"}
              />
              {summary.orders || before?.orders ? (
                <>
                  <div className="h-64">
                    <ResponsiveContainer>
                      <BarChart data={hourly} accessibilityLayer barGap={2}>
                        <CartesianGrid stroke="var(--k-chart-grid)" vertical={false} />
                        <XAxis dataKey="label" {...chartAxis} interval="preserveStartEnd" />
                        <YAxis {...chartAxis} width={44} tickFormatter={(v) => `₹${v}`} />
                        <Tooltip {...chartTooltip} formatter={(v, n) => [formatCurrency(v), n]} />
                        {previous.data && (
                          <Bar {...motion} dataKey="before" name={compareName.replace(/^./, (c) => c.toUpperCase())} fill="var(--k-chart-compare)" radius={[4, 4, 0, 0]} />
                        )}
                        <Bar {...motion} dataKey="sales" name={days === 1 && today ? "Today" : "This period"} fill="var(--k-chart-1)" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  {previous.data && (
                    <div className="flex flex-wrap gap-4 text-xs text-fg-2 [&_i]:inline-block [&_i]:size-2.5 [&_i]:rounded-full [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1.5">
                      <span><i style={{ background: "var(--k-chart-1)" }} />{days === 1 && today ? "Today" : "This period"}</span>
                      <span className="first-letter:uppercase"><i style={{ background: "var(--k-chart-compare)" }} />{compareName}</span>
                    </div>
                  )}
                </>
              ) : (
                <Empty text="No sales were recorded for this period." />
              )}
            </article>
            <article className={reportCard}>
              <Heading title="Payment methods" sub="Completed payment allocations" />
              {payments.some((p) => p.amount) ? (
                <>
                  <div className="relative h-52">
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie
                          data={payments.filter((p) => p.amount)}
                          {...motion}
                          dataKey="amount"
                          nameKey="name"
                          innerRadius={58}
                          outerRadius={78}
                          paddingAngle={3}
                        >
                          {payments
                            .filter((p) => p.amount)
                            .map((p) => (
                              <Cell key={p.name} fill={colors[methods.indexOf(p.name)]} />
                            ))}
                        </Pie>
                        <Tooltip {...chartTooltip} formatter={(v) => formatCurrency(v)} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <strong className="font-display text-[20px] font-semibold tabular-nums">
                        <AnimatedNumber value={formatCurrency(payments.reduce((s, p) => s + p.amount, 0))} />
                      </strong>
                      <span className="text-[12px] text-fg-2">Payments</span>
                    </div>
                  </div>
                  <div className="payment-list flex flex-col divide-y divide-line-soft">
                    {payments.map((p) => (
                      <div key={p.name} className="flex items-center gap-2.5 py-2.5 text-[13px]">
                        <i className="size-2.5 shrink-0 rounded-full" style={{ background: colors[methods.indexOf(p.name)] }} />
                        <span className="mr-auto">{p.name === "UPI" ? "UPI / GPay" : p.name}</span>
                        <strong className="font-semibold tabular-nums">{formatCurrency(p.amount)}</strong>
                        <small className="w-12 text-right text-[12px] tabular-nums text-fg-2">{p.percent.toFixed(1)}%</small>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <Empty text="No completed payments for this period." />
              )}
            </article>
          </section>
          <section className={cx(twoUp, "lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]")}>
            <article className={reportCard}>
              <Heading
                title="Sales vs expenses"
                sub={
                  days > 180
                    ? "Monthly totals for the selected period"
                    : days > 62
                      ? "Weekly totals for the selected period"
                      : "Daily totals for the selected period"
                }
              />
              {summary.orders || summary.expenses ? (
                <SalesChart data={timeline} />
              ) : (
                <Empty text="No sales or expenses were recorded for this period." />
              )}
            </article>
            <article className={reportCard}>
              <Heading title="Top products" sub={compareText ? `By revenue · change ${compareText}` : "By selected-period revenue"} />
              {products.length ? (
                <div className="top-products flex flex-col gap-3.5">
                  {ranked.slice(0, 5).map((p, i) => (
                    <div key={p._id || p.name} className="flex items-center gap-3">
                      <b className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-2 text-[13px] font-bold text-fg-2" aria-label={`Rank ${i + 1}`}>
                        {i + 1}
                      </b>
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <strong className="truncate text-[13px] font-semibold">{p.name}</strong>
                        <small className="text-[12px] text-fg-2">
                          {p.quantity} sold · {grossTotal ? ((p.revenue / grossTotal) * 100).toFixed(1) : 0}% of gross revenue
                        </small>
                        <em className={track}>
                          <i className={bar} style={{ width: `${(p.revenue / (grossTotal || 1)) * 100}%` }} />
                        </em>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <strong className="text-[13px] font-semibold tabular-nums">{formatCurrency(p.revenue)}</strong>
                        {previous.data && <Change now={p.revenue} before={beforeProducts.get(p._id)} />}
                      </span>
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
      <strong className={cx(statValue, "truncate", tone)}><AnimatedNumber value={value} /></strong>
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
// A smaller figure with its change against the comparison.
function Mini({ label, value, current, before, inverse = false }) {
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
// ▲/▼ percent against the comparison; "new" when there was nothing before.
function Change({ now, before, inverse = false }) {
  if (before === undefined) return null;
  if (!before)
    return now ? (
      <span className="rounded-full bg-brand-soft px-1.5 py-0.5 text-[11px] font-bold text-brand-ink">New</span>
    ) : null;
  const percent = Math.round(((now - before) / Math.abs(before)) * 100);
  const good = inverse ? percent < 0 : percent > 0;
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums",
        percent === 0 ? "bg-surface-3 text-neutral-ink" : good ? "bg-brand-soft text-brand-ink" : "bg-danger-soft text-danger-ink",
      )}
    >
      {percent > 0 ? "▲" : percent < 0 ? "▼" : ""}
      <span className="sr-only">{percent > 0 ? "Up " : percent < 0 ? "Down " : "No change "}</span>
      {Math.abs(percent)}%
    </span>
  );
}
function CompareSelect({ value, onChange }) {
  return (
    <Select aria-label="Compare with" value={value} onChange={(e) => onChange(e.target.value)}>
      {compareModes.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </Select>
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
  const motion = useChartMotion();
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
            {...motion}
            dataKey="sales"
            name="Sales"
            fill="var(--k-chart-1)"
            radius={[4, 4, 0, 0]}
          />
          <Bar
            {...motion}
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
function Insight({ label, value, note }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-control bg-surface-2 px-3.5 py-3">
      <dt className="text-[12px] text-fg-2">{label}</dt>
      <dd className="truncate font-display text-[18px] font-semibold">
        {value}
        {note && <small className="ml-1.5 font-sans text-[12px] font-bold text-brand-fg">{note}</small>}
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
