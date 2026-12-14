"use client";
import DateInput from "@/components/ui/date-input";
import SegmentedTabs from "@/components/ui/segmented-tabs";
import { useState } from "react";
import { ArrowLeftRight, CalendarDays, ChevronRight, Clock3, Coins, CreditCard, NotebookPen, RefreshCw, Search, Wallet } from "lucide-react";
import { useData, useDebounce } from "@/hooks/useData";
import { formatCurrency as currency, formatDate } from "@/lib/client";
import { EmptyState, ErrorBanner, Pagination } from "@/components/ui/shared";
import { useDelayed } from "@/components/ui/use-media";
import Modal from "@/components/modal";
import { denominations, reconciliationState } from "@/lib/day-closing";
import { sessionLabel, duration, clock, dayName, DrawerSum, DifferenceBadge, NegativeWarning, PaymentSplit, CashMovements } from "./day-session-summary";
import { badge, btn, card, cx, iconBtn, modalBody, modalFooter, searchInput, searchWrap, skeleton, table, tableScroll, td, th, tr } from "@/components/ui/kit";

const statuses = [
  ["", "All"],
  ["balanced", "Matched"],
  ["short", "Short"],
  ["over", "Extra"],
  ["review", "Check needed", "Check"],
];
const reasonText = {
  "Counting Error": "Counted wrong",
  "Unrecorded Cash Sale": "Sale not entered",
  "Unrecorded Cash Expense": "Expense not entered",
  "Change / Rounding Difference": "Change / rounding",
  "Opening Cash Error": "Start cash was wrong",
};
const sourceText = { PREVIOUS_FLOAT: "Cash left at last close", ADJUSTED: "Changed at start", FIRST: "First day" };

export default function SessionHistory({ version }) {
  const [page, setPage] = useState(1),
    [filters, setFilters] = useState({ from: "", to: "", balance: "", search: "" }),
    [detail, setDetail] = useState(null);
  const search = useDebounce(filters.search);
  const result = useData(`/day-sessions?${new URLSearchParams({ ...filters, search, page: String(page), version: String(version) })}`);
  const items = result.data?.items || [];
  function filter(key, value) {
    setFilters({ ...filters, [key]: value });
    setPage(1);
  }
  const slow = useDelayed(result.loading);
  const filtered = filters.from || filters.to || filters.balance || filters.search;
  return (
    <section className={cx(card, "overflow-hidden")} aria-labelledby="past-days">
      <header className="flex items-center gap-3 px-4 pb-3 pt-4 sm:px-6 sm:pt-5">
        <span className="inline-grid size-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand-ink" aria-hidden="true">
          <CalendarDays size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="past-days" className="font-display text-[18px] font-semibold leading-6 text-fg">Past days</h2>
          <p className="text-[13px] text-fg-2">Every closed day and its cash count</p>
        </div>
        <button className={iconBtn} aria-label="Refresh past days" disabled={result.refreshing} onClick={result.refresh}>
          <RefreshCw size={18} className={cx(result.refreshing && "animate-spin")} aria-hidden="true" />
        </button>
      </header>
      <div className="flex flex-col gap-3 px-4 pb-4 sm:px-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <span className={cx(searchWrap, "max-lg:col-span-2")}>
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              suppressHydrationWarning
              className={searchInput}
              placeholder="Search name, reason, note or code"
              maxLength={100}
              value={filters.search}
              aria-label="Search past days"
              onChange={(e) => filter("search", e.target.value)}
            />
          </span>
          <DateInput type="date" aria-label="From date" placeholder="From date" value={filters.from} rangeStart={filters.from} rangeEnd={filters.to} max={filters.to || undefined} onChange={(e) => filter("from", e.target.value)} />
          <DateInput type="date" aria-label="To date" placeholder="To date" value={filters.to} rangeStart={filters.from} rangeEnd={filters.to} min={filters.from || undefined} onChange={(e) => filter("to", e.target.value)} />
        </div>
        <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
          <SegmentedTabs id="day-status" label="Result" variant="soft" options={statuses} value={filters.balance} onChange={(v) => filter("balance", v)} />
        </div>
      </div>
      {result.loading ? (
        <div role="status" aria-label="Loading past days" className={cx("flex flex-col gap-2 px-4 pb-5 sm:px-6", !slow && "h-24")}>
          {slow && [0, 1, 2].map((i) => <i key={i} className={cx(skeleton, "block h-16")} />)}
        </div>
      ) : result.error ? (
        <ErrorBanner message={result.error} retry={result.refresh} className="mx-4 mb-5 sm:mx-6" />
      ) : !items.length ? (
        <EmptyState
          icon={Wallet}
          message={filtered ? "No days match" : "No closed days yet"}
          description={filtered ? "Try another date, result or search." : "Days show up here after you close them."}
        />
      ) : (
        <>
          <div className={cx(tableScroll, "drawer-history-table relative border-t border-line max-md:hidden")}>
            <table className={cx(table, "min-w-[860px]")}>
              <thead>
                <tr>
                  {["Day", "Opened", "Closed", "Start cash", "Should be", "Counted", "Difference", "Result", ""].map((h, i) => (
                    <th key={i} className={cx(th, i >= 3 && i <= 6 && "text-right")}>
                      {h || <span className="sr-only">Action</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((d) => (
                  <tr key={d._id} className={cx(tr, "cursor-pointer")} onClick={() => setDetail(d._id)}>
                    <td className={td}>
                      <b className="block font-semibold">{dayName(d)}</b>
                      <small className="text-xs text-fg-2">{d.sessionCode || name(d)}</small>
                    </td>
                    <td className={cx(td, "text-fg-2")}>
                      {clock(d.openedAt)}
                      <small className="block text-xs text-fg-3">{d.openedBy?.name || "Unknown"}</small>
                    </td>
                    <td className={cx(td, "text-fg-2")}>
                      {clock(d.closedAt)}
                      <small className="block text-xs text-fg-3">{d.closedBy?.name || "Unknown"}</small>
                    </td>
                    <td className={cx(td, "text-right tabular-nums")}>{currency(d.openingCash ?? 0)}</td>
                    <td className={cx(td, "text-right tabular-nums")}>{currency(d.expectedCash)}</td>
                    <td className={cx(td, "text-right tabular-nums")}>{currency(d.actualCash)}</td>
                    <td className={cx(td, "text-right font-semibold tabular-nums", diffTone(d))}>{d.expectedCash < 0 ? "Check" : signed(d.difference)}</td>
                    <td className={td}>
                      <DifferenceBadge day={d} compact />
                    </td>
                    <td className={cx(td, "text-right")}>
                      <button
                        className={btn("secondary", "sm")}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetail(d._id);
                        }}
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="drawer-history-cards flex flex-col gap-2 border-t border-line bg-surface-2/50 p-3 md:hidden">
            {items.map((d) => {
              const date = new Date(`${d.businessDate}T12:00:00+05:30`);
              const ok = Number.isFinite(date.getTime());
              return (
                <li key={d._id}>
                  <button
                    type="button"
                    aria-label={`Details for ${sessionLabel(d)}`}
                    className="flex min-h-16 w-full items-center gap-3 rounded-card border border-line bg-surface p-3 text-left transition-colors active:bg-surface-2"
                    onClick={() => setDetail(d._id)}
                  >
                    <span className="flex w-12 shrink-0 flex-col items-center rounded-control bg-brand-soft py-1.5 text-brand-ink" aria-hidden="true">
                      <b className="font-display text-[18px] font-bold leading-none">{ok ? date.getDate() : "—"}</b>
                      <small className="mt-0.5 text-[11px] font-semibold uppercase">{ok ? new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "Asia/Kolkata" }).format(date) : ""}</small>
                    </span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate text-[14px] font-semibold">
                        {ok ? new Intl.DateTimeFormat("en-IN", { weekday: "long", timeZone: "Asia/Kolkata" }).format(date) : name(d)}
                        {d.sessionNumber > 1 ? ` · #${d.sessionNumber}` : ""}
                      </b>
                      <small className="block truncate text-[12px] text-fg-2">
                        {clock(d.openedAt)} – {clock(d.closedAt)}
                      </small>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <b className="text-[14px] font-semibold tabular-nums text-fg">{currency(d.actualCash)}</b>
                      {d.difference && d.expectedCash >= 0 ? (
                        <span className={cx(badge(d.difference < 0 ? "danger" : "warning"), "tabular-nums")}>
                          {signed(d.difference)}
                        </span>
                      ) : (
                        <DifferenceBadge day={d} compact />
                      )}
                    </span>
                    <ChevronRight size={18} className="shrink-0 text-fg-3" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <Pagination data={result.data} page={page} setPage={setPage} />
      {detail && <SessionDetails id={detail} onClose={() => setDetail(null)} />}
    </section>
  );
}
const name = (d) => (d.sessionNumber ? `Session #${d.sessionNumber}` : "Older day");
const signed = (v) => (v > 0 ? "+" : "") + currency(v ?? 0);
const diffTone = (d) => (d.expectedCash < 0 ? "text-warning" : d.difference < 0 ? "text-danger-ink" : d.difference > 0 ? "text-warning" : "text-brand-ink");

function Block({ icon: Icon, title, children }) {
  return (
    <section className="flex flex-col gap-2 rounded-card border border-line p-4">
      <h3 className="flex items-center gap-2 font-display text-[15px] font-semibold text-fg">
        <Icon size={17} className="text-brand-ink" aria-hidden="true" />
        {title}
      </h3>
      {children}
    </section>
  );
}
function Facts({ rows }) {
  return (
    <dl className="[&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&>div]:border-b [&>div]:border-line-soft [&>div:last-child]:border-b-0 [&>div]:py-2 [&>div]:text-[14px] [&_dt]:text-fg-2 [&_dd]:m-0 [&_dd]:min-w-0 [&_dd]:text-right [&_dd]:font-semibold [&_dd]:[overflow-wrap:anywhere]">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function SessionDetails({ id, onClose }) {
  const result = useData(`/day-sessions?sessionId=${id}`),
    day = result.data;
  const state = day ? reconciliationState(day) : null;
  return (
    <Modal title="Day summary" description={day ? sessionLabel(day) : undefined} onClose={onClose}>
      <div className={cx(modalBody, "gap-3 [overflow-wrap:anywhere]")}>
        {result.loading ? (
          <p role="status">Loading day…</p>
        ) : result.error ? (
          <ErrorBanner message={result.error} retry={result.refresh} />
        ) : (
          day && (
            <>
              <div className={cx("flex flex-col gap-3 rounded-card p-4", state === "BALANCED" ? "bg-brand-soft" : state === "SHORT" ? "bg-danger-soft" : "bg-warning-soft")}>
                <DifferenceBadge day={day} />
                <dl className="grid grid-cols-3 gap-2 [&_dt]:text-[12px] [&_dt]:text-fg-2 [&_dd]:m-0 [&_dd]:figure [&_dd]:text-[17px] [&_dd]:font-semibold [&_dd]:tabular-nums">
                  <div>
                    <dt>Counted</dt>
                    <dd>{currency(day.actualCash)}</dd>
                  </div>
                  <div>
                    <dt>Difference</dt>
                    <dd>{signed(day.difference)}</dd>
                  </div>
                  <div>
                    <dt>Left for next day</dt>
                    <dd>{day.closingFloat == null ? "—" : currency(day.closingFloat)}</dd>
                  </div>
                </dl>
              </div>
              <NegativeWarning day={day} />
              <Block icon={Wallet} title="Cash in the drawer">
                <DrawerSum day={day} total="Should have been" />
                {day.closingFloat == null ? (
                  <p className="text-xs leading-relaxed text-fg-3">How much was taken out at close was not saved for this older day.</p>
                ) : (
                  <Facts
                    rows={[
                      ["Taken out at close", currency(day.cashRemovedAtClosing ?? 0)],
                      ["Left in drawer", currency(day.closingFloat)],
                    ]}
                  />
                )}
              </Block>
              <Block icon={Coins} title="Counted notes">
                {day.denominationBreakdown ? (
                  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {denominations.map((d) => {
                      const n = day.denominationBreakdown[d] || 0;
                      return (
                        <li key={d} className={cx("flex flex-col rounded-control border border-line px-3 py-2", !n && "opacity-55")}>
                          <b className="text-[13px] font-semibold">{`₹${d} × ${n}`}</b>
                          <small className="text-[12px] tabular-nums text-fg-2">{currency(d * n)}</small>
                        </li>
                      );
                    })}
                    <li className="flex flex-col rounded-control border border-line px-3 py-2">
                      <b className="text-[13px] font-semibold">Coins</b>
                      <small className="text-[12px] tabular-nums text-fg-2">{currency(day.denominationBreakdown.coins || 0)}</small>
                    </li>
                    <li className="flex flex-col rounded-control bg-brand-soft px-3 py-2 text-brand-ink">
                      <b className="text-[13px] font-semibold">Total counted</b>
                      <small className="text-[12px] font-semibold tabular-nums">{currency(day.denominationCount)}</small>
                    </li>
                  </ul>
                ) : (
                  <p className="text-xs leading-relaxed text-fg-3">
                    {day.sessionNumber ? "The total was typed in, so notes were not counted one by one." : "Denomination details were not recorded for this older session."}
                  </p>
                )}
              </Block>
              <Block icon={CreditCard} title="How customers paid">
                <PaymentSplit day={day} />
              </Block>
              <Block icon={ArrowLeftRight} title="Cash added & taken out">
                <CashMovements movements={day.movements} empty="No cash was added or taken out." />
              </Block>
              <Block icon={NotebookPen} title="Notes">
                <Facts
                  rows={[
                    ["Why different", day.differenceReason ? reasonText[day.differenceReason] || day.differenceReason : "—"],
                    ...(day.differenceDescription ? [["What happened", day.differenceDescription]] : []),
                    ["Note for the day", day.closingNote || "—"],
                    ["Start cash came from", sourceText[day.openingSource] || day.openingSource || "Not recorded"],
                    ...(day.openingAdjustmentReason ? [["Why start cash changed", day.openingAdjustmentReason]] : []),
                  ]}
                />
              </Block>
              <Block icon={Clock3} title="Who and when">
                <Facts
                  rows={[
                    ["Opened", `${formatDate(day.openedAt)} · ${day.openedBy?.name || "Unknown"}`],
                    ["Closed", `${formatDate(day.closedAt)} · ${day.closedBy?.name || "Unknown"}`],
                    ["Open for", duration(day.openedAt, day.closedAt)],
                    ["Day code", day.sessionCode || "Not recorded"],
                  ]}
                />
              </Block>
            </>
          )
        )}
      </div>
      <footer className={modalFooter}>
        <button className={btn("primary")} onClick={onClose}>
          Done
        </button>
      </footer>
    </Modal>
  );
}
