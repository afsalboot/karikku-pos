"use client";
import Select from "@/components/ui/select";
import DateInput from "@/components/ui/date-input";
import SegmentedTabs from "@/components/ui/segmented-tabs";
import { useMemo, useState } from "react";
import { Download, Printer } from "lucide-react";
import { useData } from "@/hooks/useData";
import { previousRange, shiftDate } from "./dashboard/period";
import { istMinutes } from "./dashboard/dashboard-live";
import { businessDate } from "@/lib/dates";
import { ErrorBanner, PageHeading } from "@/components/ui/shared";
import { usePhone, useDelayed } from "@/components/ui/use-media";
import { reportRange, reportPayments, reportHours, reportCsv } from "@/lib/report-presentation";
import { alert, btn, cx, iconBtn, label as fieldLabel, pageStack, pill } from "@/components/ui/kit";
import { ReportSkeleton, rows } from "./reports/report-ui";
import ReportOverview from "./reports/report-overview";
import ReportSales from "./reports/report-sales";
import ReportProducts from "./reports/report-products";
import ReportForecast from "./reports/report-forecast";
import { ReportCustomers, ReportStaff } from "./reports/report-people";
import { ReportExpenses, ReportRegister } from "./reports/report-money";

const dateLabel = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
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
const presets = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["thisWeek", "This week"],
  ["lastWeek", "Last week"],
  ["thisMonth", "This month"],
  ["lastMonth", "Last month"],
  ["custom", "Custom"],
];
const sections = [
  ["overview", "Overview"],
  ["sales", "Sales"],
  ["products", "Products"],
  ["customers", "Customers"],
  ["expenses", "Expenses"],
  ["register", "Cash register"],
  ["staff", "Staff"],
  ["forecast", "Forecast"],
];

export default function ReportsAnalytics() {
  const [period, setPeriod] = useState("today");
  const [range, setRange] = useState(() => getRange("today"));
  const [compare, setCompare] = useState("previous");
  // Minutes into today (IST) when today was chosen: the comparison stops there.
  const [cut, setCut] = useState(() => istMinutes());
  const [draft, setDraft] = useState(range);
  const [rangeError, setRangeError] = useState("");
  const [section, setSection] = useState("overview");
  const phone = usePhone();
  const report = useData(`/reports?${new URLSearchParams(range)}`);
  const data = report.data;
  const today = period === "today" && range.from === businessDate() && range.to === range.from;
  const against = compareRange(range, compare, today ? cut : null);
  const previous = useData(against && `/reports?view=summary&${new URLSearchParams(against)}`);
  const before = previous.data?.summary;
  const slow = useDelayed(report.loading);
  const days = Math.max(1, Math.round((new Date(`${range.to}T12:00:00`) - new Date(`${range.from}T12:00:00`)) / 86400000) + 1);
  const weekday = (date) => new Date(`${date}T12:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "long", timeZone: "Asia/Kolkata" });
  const compareText = !against
    ? ""
    : compare === "lastWeek"
      ? days === 1
        ? `vs last ${weekday(range.from)}`
        : "vs same days last week"
      : compare === "lastMonth"
        ? days === 1
          ? `vs ${dateLabel.format(new Date(`${against.from}T12:00:00+05:30`))}`
          : "vs same days last month"
        : today
          ? "vs yesterday by now"
          : days === 1
            ? "vs day before"
            : `vs previous ${days} days`;
  const compareName = compareText.replace(/^vs /, "");
  const payments = useMemo(() => reportPayments(data?.payments), [data?.payments]);
  const ranked = useMemo(
    () => [...rows(data?.products)].sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name)),
    [data?.products],
  );
  // Sales by hour for one day, by day for longer, with the comparison beside.
  const trend = useMemo(() => {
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
    ? ranked.map((p) => ({ ...p, gain: p.revenue - (beforeProducts.get(p._id) || 0) })).sort((a, b) => b.gain - a.gain)[0]
    : null;
  const peak = trend.reduce((best, item) => (item.sales > (best?.sales || 0) ? item : best), null);

  function setPreset(next) {
    setPeriod(next);
    if (next === "today") setCut(istMinutes());
    setRangeError("");
    if (next !== "custom") {
      const selected = getRange(next);
      setRange(selected);
      setDraft(selected);
    } else setDraft(range);
  }
  function exportCsv() {
    if (!data) return;
    const csv = reportCsv(data, range);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = `karikku-report-${range.from}-to-${range.to}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  function applyRange(event) {
    event.preventDefault();
    const span = (Date.parse(draft.to) - Date.parse(draft.from)) / 86400000;
    if (!draft.from || !draft.to || !Number.isFinite(span) || span < 0 || span > 365) {
      setRangeError("Choose a valid range of up to 366 days.");
      return;
    }
    setRangeError("");
    setRange(draft);
  }
  const rangeText = (() => {
    const from = new Date(`${range.from}T12:00:00+05:30`);
    const to = new Date(`${range.to}T12:00:00+05:30`);
    const year = range.to.slice(0, 4);
    if (range.from === range.to) return `${dateLabel.format(from)} ${year}`;
    if (range.from.slice(0, 7) === range.to.slice(0, 7)) return `${from.getDate()}–${dateLabel.format(to)} ${year}`;
    return `${dateLabel.format(from)} – ${dateLabel.format(to)} ${year}`;
  })();
  const shared = {
    data,
    before,
    previousLoaded: Boolean(previous.data),
    compareText,
    compareName,
    days,
    today,
    payments,
    ranked,
    peak,
    riser,
    trend,
    beforeProducts,
  };
  const panels = {
    overview: ReportOverview,
    sales: ReportSales,
    products: ReportProducts,
    customers: ReportCustomers,
    expenses: ReportExpenses,
    register: ReportRegister,
    staff: ReportStaff,
    forecast: ReportForecast,
  };
  return (
    <div className={cx("reports-workspace", pageStack)}>
      <PageHeading title="Reports" description={`${rangeText}${compareText ? ` · ${compareText}` : ""}`}>
        <div className="flex items-center gap-2.5 print:hidden">
          <button className={phone ? iconBtn : btn("secondary")} disabled={!data} onClick={() => window.print()} aria-label="Print">
            <Printer size={17} />
            {!phone && "Print"}
          </button>
          <button className={phone ? cx(iconBtn, "border-brand text-brand") : btn("primary")} onClick={exportCsv} disabled={!data} aria-label="Export">
            <Download size={17} />
            {!phone && "Export"}
          </button>
        </div>
      </PageHeading>
      <p className="hidden text-xs print:block">
        Report period: {range.from} to {range.to} · India Standard Time
      </p>
      <section className="flex flex-col gap-3 print:hidden" aria-label="Report filters">
        {phone ? (
          <>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]" role="group" aria-label="Period">
              {presets.map(([v, l]) => (
                <button key={v} type="button" className={cx(pill, "shrink-0")} aria-pressed={period === v} onClick={() => setPreset(v)}>
                  {l}
                </button>
              ))}
            </div>
            <CompareSelect value={compare} onChange={setCompare} />
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-48">
              <Select aria-label="Period" value={period} onChange={(e) => setPreset(e.target.value)}>
                {presets.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l === "Custom" ? "Custom range" : l}
                  </option>
                ))}
              </Select>
            </div>
            <div className="w-52">
              <CompareSelect value={compare} onChange={setCompare} />
            </div>
          </div>
        )}
        {period === "custom" && (
          <form className="flex flex-wrap items-end gap-2.5 max-sm:grid max-sm:grid-cols-2 [&>label]:min-w-0 sm:[&>label]:w-44" onSubmit={applyRange}>
            <DateField label="From date" rangeStart={draft.from} rangeEnd={draft.to} value={draft.from} onChange={(from) => setDraft({ ...draft, from })} />
            <DateField label="To date" rangeStart={draft.from} rangeEnd={draft.to} value={draft.to} onChange={(to) => setDraft({ ...draft, to })} />
            <button className={cx(btn("primary"), "max-sm:col-span-2")} type="submit">
              Apply
            </button>
            {rangeError && (
              <p className={cx(alert("danger"), "w-full max-sm:col-span-2")} role="alert">
                {rangeError}
              </p>
            )}
          </form>
        )}
      </section>
      <nav className="sticky top-0 z-10 -mx-4 bg-bg/95 px-4 py-1 backdrop-blur print:hidden md:static md:mx-0 md:bg-transparent md:px-0 md:py-0" aria-label="Report sections">
        {phone ? (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]" role="group" aria-label="Report section">
            {sections.map(([key, text]) => (
              <button key={key} type="button" className={cx(pill, "shrink-0")} aria-pressed={section === key} onClick={() => setSection(key)}>
                {text}
              </button>
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto [scrollbar-width:none]">
            <SegmentedTabs id="report-section" label="Report section" options={sections} value={section} onChange={setSection} />
          </div>
        )}
      </nav>
      {report.error ? (
        <ErrorBanner message={report.error} retry={report.refresh} />
      ) : report.loading || !data ? (
        slow ? <ReportSkeleton /> : <div className="h-64" role="status" aria-label="Loading report" />
      ) : (
        sections.map(([key, text]) => {
          const Panel = panels[key];
          return (
            <div
              key={key}
              className={cx("report-panel flex-col gap-4", section === key ? "flex" : key === "forecast" ? "hidden" : "hidden print:flex")}
              data-section={key}
              aria-label={text}
              role="region"
            >
              <h2 className="hidden font-display text-[20px] font-semibold print:block">{text}</h2>
              <Panel {...shared} active={section === key} />
            </div>
          );
        })
      )}
      {data && (
        <p className="text-[12px] leading-relaxed text-fg-2">
          Completed bills only, unless a section says otherwise. Product, category and cashier lists include up to 500 groups. All times are India Standard Time.
        </p>
      )}
    </div>
  );
}

function DateField({ label, value, onChange, rangeStart, rangeEnd }) {
  return (
    <label className={fieldLabel}>
      <span>{label}</span>
      <DateInput rangeStart={rangeStart} rangeEnd={rangeEnd} type="date" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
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
