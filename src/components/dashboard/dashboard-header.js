import Link from "next/link";
import DateInput from "@/components/ui/date-input";
import { Plus, RefreshCw } from "lucide-react";
import { useState } from "react";
import { dateBounds, longDate } from "@/lib/dates";
import { alert, btn, cx, iconBtn, label, pageLead, pageTitle } from "@/components/ui/kit";
import SegmentedTabs from "@/components/ui/segmented-tabs";

// Header (DashboardLive): title, a "Live · updated …" badge and refresh on
// the right; the date line; then the period and comparison controls. On a
// phone the badge shrinks to "Live" beside the title, "updated …" joins the
// date line, the period switch spans the width and the comparison sits on
// its own line as light chips.
const day = (date, options) =>
  new Date(`${date}T12:00:00+05:30`).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", ...options });
// "Tue, 15 Dec" for the phone's date line.
const shortDate = (date) => day(date, { weekday: "short", day: "numeric", month: "short" });
// "15 Dec 2026", "9–15 Dec 2026", "28 Nov – 4 Dec 2026".
function rangeText({ from, to }) {
  const year = to.slice(0, 4);
  if (from === to) return day(from, { day: "numeric", month: "short", year: "numeric" });
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${day(to, { day: "numeric", month: "short" })} ${year}`;
  return `${day(from, { day: "numeric", month: "short" })} – ${day(to, { day: "numeric", month: "short" })} ${year}`;
}

export default function DashboardHeader({
  user,
  updated,
  children,
  period,
  range,
  onPeriod,
  onRange,
  onRefresh,
  loading,
}) {
  const [draft, setDraft] = useState(range);
  const [error, setError] = useState("");
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date()),
  );
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  function apply(event) {
    event.preventDefault();
    try {
      dateBounds(draft.from, draft.to);
      setError("");
      onRange(draft);
    } catch (e) {
      setError(e.message);
    }
  }
  return (
    <header className="masthead mb-4">
      <div className="flex items-start justify-between gap-3 md:flex-wrap">
        <div className="min-w-0">
          <h1 className={pageTitle}>Dashboard</h1>
          <p className={pageLead}>
            {period === "today" ? (
              <>
                <span className="max-md:hidden">{longDate(range.from)} · compared at the same time of day</span>
                <span className="md:hidden">{shortDate(range.from)} · updated {updated}</span>
              </>
            ) : (
              <>
                <span className="max-md:hidden">{greeting}, {user.name}. Here&apos;s the shop for this period.</span>
                <span className="md:hidden">{rangeText(range)} · IST</span>
              </>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5 md:flex-wrap">
          {period === "today" && (
            <span className="inline-flex h-9 items-center gap-2 rounded-full bg-brand-soft px-3.5 text-[13px] font-bold text-brand-ink" role="status">
              <span className="relative size-2.5" aria-hidden="true">
                <span className="absolute inset-0 rounded-full bg-success-dot/40 animate-live-pulse" />
                <span className="absolute inset-0.5 rounded-full bg-success-dot" />
              </span>
              Live<span className="max-md:hidden">· updated {updated}</span>
            </span>
          )}
          <button
            className={cx(iconBtn, "border border-line bg-surface text-fg")}
            type="button"
            aria-label="Refresh dashboard"
            disabled={loading}
            onClick={onRefresh}
          >
            <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
          </button>
          <Link className={cx(btn("primary"), "max-xl:hidden")} href="/pos">
            <Plus size={17} />
            New sale
          </Link>
          <Link className={cx(btn("secondary"), "max-xl:hidden")} href="/expenses?add=1">
            <Plus size={17} />
            Add expense
          </Link>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-3">
        <SegmentedTabs
          id="dashboard-period"
          label="Dashboard period"
          fill
          options={[
            ["today", "Today"],
            ["7", "7 days"],
            ["30", "30 days"],
            ["custom", "Custom"],
          ]}
          value={period}
          onChange={(value) => {
            setDraft(range);
            setError("");
            onPeriod(value);
          }}
        />
        {period !== "today" && (
          <span className="text-[13px] font-medium text-fg-2 max-md:hidden">
            {rangeText(range)} <small className="text-fg-3">IST</small>
          </span>
        )}
        {children}
      </div>
      {period === "custom" && (
        <form className="mt-3 flex flex-wrap items-end gap-3 rounded-card border border-line bg-surface p-4" onSubmit={apply}>
          <label className={cx(label, "min-w-40 flex-1")}>
            From date
            <DateInput
              type="date"
              required
              value={draft.from}
              rangeStart={draft.from} rangeEnd={draft.to} max={draft.to || undefined}
              onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            />
          </label>
          <label className={cx(label, "min-w-40 flex-1")}>
            To date
            <DateInput
              type="date"
              required
              min={draft.from}
              value={draft.to}
              rangeStart={draft.from} rangeEnd={draft.to}
              onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            />
          </label>
          <button className={btn("secondary")} type="submit">
            Apply dates
          </button>
          {error && <p role="alert" className={cx(alert("danger"), "basis-full")}>{error}</p>}
        </form>
      )}
    </header>
  );
}
