"use client";
import DateInput from "@/components/ui/date-input";
import Select from "@/components/ui/select";
import { useState } from "react";
import { RefreshCw, Search, Wallet } from "lucide-react";
import { useData, useDebounce } from "@/hooks/useData";
import { formatCurrency as currency, formatDate } from "@/lib/client";
import { EmptyState, ErrorBanner, Pagination } from "@/components/ui/shared";
import { useDelayed } from "@/components/ui/use-media";
import Modal from "@/components/modal";
import { denominations } from "@/lib/day-closing";
import {
  sessionLabel,
  duration,
  DrawerSummary,
  MoneyRows,
  DifferenceBadge,
  NegativeWarning,
  PaymentSummary,
  CashMovements,
} from "./day-session-summary";
import { btn, card, cx, label as fieldLabel, modalBody, modalFooter, searchInput, searchWrap, sectionTitle, skeleton, table, tableScroll, td, th, tr } from "@/components/ui/kit";
export default function SessionHistory({ version }) {
  const [page, setPage] = useState(1),
    [filters, setFilters] = useState({
      from: "",
      to: "",
      balance: "",
      search: "",
    }),
    [detail, setDetail] = useState(null);
  const search = useDebounce(filters.search);
  const result = useData(
    `/day-sessions?${new URLSearchParams({ ...filters, search, page: String(page), version: String(version) })}`,
  );
  const items = result.data?.items || [];
  function filter(key, value) {
    setFilters({ ...filters, [key]: value });
    setPage(1);
  }
  const slow = useDelayed(result.loading);
  return (
    <section className={cx(card, "overflow-hidden")}>
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
        <div>
          <h2 className={sectionTitle}>Recent sessions</h2>
          <p className="mt-0.5 text-[13px] text-fg-2">Closed drawer counts</p>
        </div>
        <button
          className={btn("secondary")}
          disabled={result.refreshing}
          onClick={result.refresh}
        >
          <RefreshCw size={15} aria-hidden="true" />
          Refresh
        </button>
      </header>
      <div className="grid grid-cols-2 gap-3 px-5 pb-4 sm:px-6 lg:grid-cols-[1fr_1fr_1fr_1.4fr]">
        <label className={fieldLabel}>
          From
          <DateInput
            type="date"
            aria-label="From date"
            value={filters.from}
            rangeStart={filters.from} rangeEnd={filters.to}
            max={filters.to || undefined}
            onChange={(e) => filter("from", e.target.value)}
          />
        </label>
        <label className={fieldLabel}>
          To
          <DateInput
            type="date"
            aria-label="To date"
            value={filters.to}
            rangeStart={filters.from} rangeEnd={filters.to}
            min={filters.from || undefined}
            onChange={(e) => filter("to", e.target.value)}
          />
        </label>
        <label className={fieldLabel}>
          Status
          <Select
            value={filters.balance}
            onChange={(e) => filter("balance", e.target.value)}
          >
            {[
              ["", "All statuses"],
              ["balanced", "Balanced"],
              ["short", "Short"],
              ["over", "Over"],
              ["review", "Needs review"],
            ].map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </label>
        <label className={cx(fieldLabel, "max-lg:col-span-2 max-lg:row-start-1")}>
          Search
          <span className={searchWrap}>
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              suppressHydrationWarning
              className={searchInput}
              placeholder="Name, reason, note or session code"
              maxLength={100}
              value={filters.search}
              onChange={(e) => filter("search", e.target.value)}
            />
          </span>
        </label>
      </div>
      {result.loading ? (
        slow ? (
          <div role="status" aria-label="Loading sessions" className="flex flex-col gap-2 px-5 pb-5 sm:px-6">
            {[0, 1, 2].map((i) => (
              <i key={i} className={cx(skeleton, "block h-14")} />
            ))}
          </div>
        ) : (
          <div role="status" aria-label="Loading sessions" className="h-24" />
        )
      ) : result.error ? (
        <ErrorBanner message={result.error} retry={result.refresh} className="mx-5 mb-5 sm:mx-6" />
      ) : !items.length ? (
        <EmptyState
          icon={Wallet}
          message="No sessions match these filters"
          description="Closed days appear here after the cash count."
        />
      ) : (
        <>
          <div className={cx(tableScroll, "drawer-history-table relative border-t border-line max-md:hidden")}>
            <table className={cx(table, "min-w-[860px]")}>
              <thead>
                <tr>
                  {["Session", "Opened", "Closed", "Opening cash", "Expected", "Counted", "Difference", "Status", ""].map((h, i) => (
                    <th key={i} className={cx(th, i >= 3 && i <= 6 && "text-right")}>
                      {h || <span className="sr-only">Action</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((d) => (
                  <tr key={d._id} className={tr}>
                    <td className={td}>
                      <b className="block font-semibold">{d.sessionCode || name(d)}</b>
                      <small className="text-xs text-fg-2">{sessionLabel(d)}</small>
                    </td>
                    <td className={cx(td, "text-fg-2")}>{when(d.openedAt)}</td>
                    <td className={cx(td, "text-fg-2")}>
                      {when(d.closedAt)}
                      <small className="block text-xs text-fg-3">{d.closedBy?.name || "Unknown"}</small>
                    </td>
                    <td className={cx(td, "text-right tabular-nums")}>{currency(d.openingCash ?? 0)}</td>
                    <td className={cx(td, "text-right tabular-nums")}>{currency(d.expectedCash)}</td>
                    <td className={cx(td, "text-right tabular-nums")}>{currency(d.actualCash)}</td>
                    <td className={cx(td, "text-right font-semibold tabular-nums", diffTone(d))}>
                      {d.expectedCash < 0 ? "Review required" : currency(d.difference)}
                    </td>
                    <td className={td}>
                      <DifferenceBadge day={d} compact />
                    </td>
                    <td className={cx(td, "text-right")}>
                      <button
                        className={btn("secondary", "sm")}
                        onClick={() => setDetail(d._id)}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="drawer-history-cards border-t border-line md:hidden">
            {items.map((d) => (
              <li key={d._id} className="flex items-center gap-3 border-b border-line-soft px-4 py-3 last:border-b-0">
                <span className="grid size-11 shrink-0 place-items-center rounded-control bg-brand-soft text-brand-ink max-[419px]:hidden" aria-hidden="true">
                  <Wallet size={19} />
                </span>
                <div className="min-w-0 flex-1">
                  <b className="block truncate text-[14px] font-semibold">{name(d)}</b>
                  <small className="block truncate text-xs text-fg-2">
                    {day(d)} · {time(d.openedAt)}–{time(d.closedAt)}
                  </small>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <b className={cx("text-[14px] font-semibold tabular-nums", diffTone(d))}>
                    {d.expectedCash < 0 ? "Review" : currency(d.difference)}
                  </b>
                  <DifferenceBadge day={d} compact />
                </div>
                <button
                  className={cx(btn("ghost", "sm"), "px-2.5")}
                  onClick={() => setDetail(d._id)}
                >
                  View
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <Pagination data={result.data} page={page} setPage={setPage} />
      {detail && <SessionDetails id={detail} onClose={() => setDetail(null)} />}
    </section>
  );
}
const time = (v) =>
  v ? new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(v)) : "—";
const name = (d) => (d.sessionNumber ? `Session #${d.sessionNumber}` : "Older session");
const day = (d) => sessionLabel({ businessDate: d.businessDate }).replace(/ \d{4}$/, "");
const when = (v) => (v ? formatDate(v) : "—");
const diffTone = (d) =>
  d.expectedCash < 0 ? "text-warning" : d.difference < 0 ? "text-danger-ink" : d.difference > 0 ? "text-warning" : "text-fg";
function SessionDetails({ id, onClose }) {
  const result = useData(`/day-sessions?sessionId=${id}`),
    day = result.data;
  return (
    <Modal title="Session details" onClose={onClose}>
      <div className={cx(modalBody, "gap-3 [overflow-wrap:anywhere] [&>p]:text-[14px]")}>
        {result.loading ? (
          <p role="status">Loading session…</p>
        ) : result.error ? (
          <ErrorBanner message={result.error} retry={result.refresh} />
        ) : (
          day && (
            <>
              <h3 className={cx(sectionTitle, "mt-2 text-[16px]")}>Session information</h3>
              <p>{sessionLabel(day)}</p>
              <dl className="my-1 [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&>div]:border-b [&>div]:border-line-soft [&>div]:py-2.5 [&>div]:text-[14px] [&_dt]:text-fg-2 [&_dd]:m-0 [&_dd]:min-w-0 [&_dd]:text-right [&_dd]:font-semibold [&_dd]:tabular-nums [&_dd]:[overflow-wrap:anywhere]">
                {[
                  ["Session code", day.sessionCode || "Not recorded"],
                  ["Opened at", formatDate(day.openedAt)],
                  ["Opened by", day.openedBy?.name || "Unknown"],
                  ["Closed at", formatDate(day.closedAt)],
                  ["Closed by", day.closedBy?.name || "Unknown"],
                  ["Duration", duration(day.openedAt, day.closedAt)],
                  ["Opening source", day.openingSource || "Not recorded"],
                  ["Opening adjustment", day.openingAdjustmentReason || "—"],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <h3 className={cx(sectionTitle, "mt-2 text-[16px]")}>Drawer summary</h3>
              <DrawerSummary day={day} />
              <MoneyRows
                rows={[
                  ["Actual cash", day.actualCash],
                  ["Difference", day.difference],
                ]}
              />
              <DifferenceBadge day={day} />
              <NegativeWarning day={day} />
              <h3 className={cx(sectionTitle, "mt-2 text-[16px]")}>Closing</h3>
              {day.closingFloat == null ? (
                <p className="text-xs leading-relaxed text-fg-3">
                  Closing float and cash removal were not recorded for this
                  older session.
                </p>
              ) : (
                <MoneyRows
                  rows={[
                    ["Cash removed", day.cashRemovedAtClosing],
                    ["Closing float", day.closingFloat],
                  ]}
                />
              )}
              <p>Difference reason: {day.differenceReason || "—"}</p>
              {day.differenceDescription && <p>{day.differenceDescription}</p>}
              <p>Closing note: {day.closingNote || "—"}</p>
              <h3 className={cx(sectionTitle, "mt-2 text-[16px]")}>Denomination count</h3>
              {day.denominationBreakdown ? (
                <MoneyRows
                  rows={[
                    ...denominations.map((d) => [
                      `₹${d} × ${day.denominationBreakdown[d] || 0}`,
                      d * (day.denominationBreakdown[d] || 0),
                    ]),
                    ["Coins", day.denominationBreakdown.coins],
                    ["Total counted", day.denominationCount],
                  ]}
                />
              ) : (
                <p className="text-xs leading-relaxed text-fg-3">
                  {day.sessionNumber
                    ? "Cash was entered manually; denomination details were not recorded."
                    : "Denomination details were not recorded for this older session."}
                </p>
              )}
              <PaymentSummary day={day} />
              <CashMovements movements={day.movements} />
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
