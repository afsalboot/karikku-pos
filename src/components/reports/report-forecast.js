"use client";
import { useState } from "react";
import { CalendarRange, CupSoda } from "lucide-react";
import { useData } from "@/hooks/useData";
import { ErrorBanner } from "@/components/ui/shared";
import { alert, btn, cx } from "@/components/ui/kit";
import { longDate } from "@/lib/dates";
import { Card, DataTable, Empty, ReportSkeleton, count, dayText, money, plural } from "./report-ui";

const rupees = (value) => money(value).replace(/\.00$/, "");

// Always the next seven days, whatever period the rest of Reports shows.
export default function ReportForecast({ active }) {
  const [opened, setOpened] = useState(active);
  if (active && !opened) setOpened(true);
  const { data, error, loading, refresh } = useData(opened ? "/reports?view=forecast" : null);
  const [chosen, setChosen] = useState(null);
  const [showAll, setShowAll] = useState(false);
  if (error && !data) return <ErrorBanner message={error} retry={refresh} />;
  if (loading || !data) return opened ? <ReportSkeleton /> : null;
  if (!data.ready)
    return (
      <Card icon={CalendarRange} title="Sales forecast">
        <Empty text={`The forecast needs at least ${data.needed} finished days with sales. There ${data.tradingDays === 1 ? "is 1" : `are ${data.tradingDays}`} so far.`} />
      </Card>
    );
  // Tomorrow, or the next day the shop is open.
  const day = data.days.find((d) => d.date === chosen) || data.days.find((d) => !d.closed) || data.days[0];
  const top = Math.max(...data.days.map((d) => d.high), 1);
  return (
    <>
      <Card icon={CalendarRange} title="Sales forecast" sub={`From the last ${plural(data.tradingDays, "day")} with sales. Choose a day to see its products.`} className="report-forecast">
        {data.tradingDays < 14 && (
          <p className={cx(alert("warning"), "m-0")}>An early guess: there are only {plural(data.tradingDays, "day")} of sales to go on. It gets better after a few weeks.</p>
        )}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {data.days.map((d, i) => (
            <li key={d.date}>
              <button
                type="button"
                aria-pressed={d.date === day.date}
                disabled={d.closed}
                onClick={() => setChosen(d.date)}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 rounded-control border border-line px-3.5 py-3 text-left transition-colors hover:enabled:bg-surface-2 aria-pressed:border-brand aria-pressed:bg-brand-soft disabled:opacity-60 md:grid-cols-[150px_minmax(0,1fr)_auto]"
              >
                <span className="text-[14px] font-semibold">{i === 0 ? "Tomorrow" : dayText(d.date)}{i === 0 && <small className="ml-1.5 text-[12px] font-normal text-fg-2">{dayText(d.date)}</small>}</span>
                <span className="relative order-last col-span-2 block h-2.5 rounded-full bg-surface-3 md:order-none md:col-span-1" aria-hidden="true">
                  {!d.closed && <i className="absolute inset-y-0 rounded-full bg-[var(--k-chart-1)]" style={{ left: `${(d.low / top) * 100}%`, width: `${((d.high - d.low) / top) * 100}%` }} />}
                </span>
                <span className="text-right md:min-w-44">
                  {d.closed ? <span className="text-[13px] text-fg-2">Usually closed</span> : <><strong className="font-display text-[18px] font-semibold tabular-nums">{rupees(d.expected)}</strong><small className="block text-[12px] tabular-nums text-fg-2">{rupees(d.low)} to {rupees(d.high)}</small></>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="m-0 text-[13px] text-fg-2">
          {data.accuracy !== null && <>Tested on your recent days, it was about {data.accuracy}% right on average. </>}
          It looks at the same weekday in past weeks and at your recent sales. It doesn’t know about rain, holidays or festivals.
        </p>
      </Card>
      <Card icon={CupSoda} title={`What may sell on ${longDate(day.date)}`} sub="Drinks and items to prepare for, before any extra you want in hand" className="report-forecast-products">
        <DataTable
          label="Expected products"
          items={day.products}
          visibleLimit={showAll ? day.products.length : 12}
          empty={day.closed ? "The shop is usually closed on this day." : "No single product sells often enough to guess yet."}
          numeric={["quantity"]}
          cols={[["Product", "name"], ["Expected", "quantity"]]}
          render={(p, key) => (key === "name" ? <b className="font-semibold">{p.name}</b> : `About ${count(p.quantity)}`)}
        />
        {day.products.length > 12 && (
          <footer className="flex justify-center print:hidden">
            <button type="button" className={btn("secondary")} onClick={() => setShowAll(!showAll)}>{showAll ? "Show first 12" : `View all ${day.products.length} products`}</button>
          </footer>
        )}
      </Card>
    </>
  );
}
