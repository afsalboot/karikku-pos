"use client";
import Select from "@/components/ui/select";
import DateInput from "@/components/ui/date-input";
import SegmentedTabs from "@/components/ui/segmented-tabs";
import AnimatedNumber from "@/components/ui/animated-number";
import Link from "next/link";
import { Fragment, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Search, MoreHorizontal, RotateCcw, SlidersHorizontal, ReceiptText, ChevronRight } from "lucide-react";
import { usePhone, useDelayed } from "@/components/ui/use-media";
import { useData, useDebounce } from "@/hooks/useData";
import { useAuth } from "@/components/layout/app-shell";
import { formatCurrency, formatPhone } from "@/lib/client";
import { businessDate, dateBounds } from "@/lib/dates";
import { EmptyState, ErrorBanner, PageHeading } from "@/components/ui/shared";
import Modal from "@/components/modal";
import { KitchenTicketModal, ReceiptModal } from "./receipt";
import { tokenOf } from "@/lib/offline-sale";
import SaleDetails from "./sale-details";
import SaleActions from "./sale-actions";
import { salesRange, saleDate, saleDay } from "./history-utils";
import { PartRefundChip, PayTile, PayChip, StatusChip, payBar } from "./sale-bits";
import { orderTypesOf } from "@/lib/settings-config";
import { paymentLabel } from "@/lib/payments";
import { btn, cx, pageStack, pagerBar, pagerBtn, pill, searchInput, searchWrap, skeleton, table, tableScroll, td, th, tr, moreBtn } from "@/components/ui/kit";
import { can } from "@/lib/permissions";

const presets = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["7", "Last 7 days"],
  ["month", "This month"],
  ["last-month", "Last month"],
  ["custom", "Custom range"],
];
const methods = ["Cash", "UPI", "Card", "Split"];

export default function SalesWorkspace() {
  const router = useRouter();
  const { user, settings } = useAuth();
  const [ticket, setTicket] = useState(null);
  const [range, setRange] = useState(() => salesRange("today"));
  const [preset, setPreset] = useState("today");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [query, setQuery] = useState("");
  const [payment, setPayment] = useState("");
  const [status, setStatus] = useState("");
  const [cashier, setCashier] = useState("");
  const [orderType, setOrderType] = useState("");
  const orderTypes = orderTypesOf(settings);
  const [receipt, setReceipt] = useState(null);
  const [details, setDetails] = useState(null);
  const [menu, setMenu] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const q = useDebounce(query, 350);
  const phone = usePhone();
  let dateError = "";
  try {
    dateBounds(range.from, range.to);
    if (!range.from || !range.to) dateError = "Choose both dates";
  } catch (error) {
    dateError = error.message;
  }
  const result = useData(dateError ? null : `/sales?${new URLSearchParams({ ...range, page, limit, q, payment, status, cashier, orderType, summary: "true" })}`);
  const closeMenu = useCallback(() => setMenu(null), []);
  function reset() {
    setRange(salesRange("today"));
    setPreset("today");
    setQuery("");
    setPayment("");
    setStatus("");
    setCashier("");
    setOrderType("");
    setPage(1);
  }
  const slow = useDelayed(result.loading);
  const data = result.data;
  const summary = data?.summary;
  const today = range.from === businessDate() && range.to === businessDate();
  const moneyBy = (method) => summary?.payments.find((row) => row._id === method)?.total || 0;
  function filter(setter, value) {
    setter(value);
    setPage(1);
  }
  const view = (sale, action = "") => setDetails({ id: sale._id, action });
  const pageCount = Math.max(1, data?.pages || 1);
  const pages = [...new Set([1, page - 1, page, page + 1, pageCount])].filter((p) => p > 0 && p <= pageCount).sort((a, b) => a - b);
  const activeFilters = [payment, cashier, orderType].filter(Boolean).length;
  const presetLabel = Object.fromEntries(presets)[preset];
  const choosePreset = (value) => {
    setPreset(value);
    if (value !== "custom") filter(setRange, salesRange(value));
  };
  const customDates = (
    <>
      <DateInput type="date" aria-label="From date" value={range.from} rangeStart={range.from} rangeEnd={range.to} max={range.to || undefined} onChange={(e) => filter(setRange, { ...range, from: e.target.value })} />
      <DateInput type="date" aria-label="To date" min={range.from} value={range.to} rangeStart={range.from} rangeEnd={range.to} onChange={(e) => filter(setRange, { ...range, to: e.target.value })} />
    </>
  );
  const moreButton = (s) => (
    <button
      className={cx("sales-more", moreBtn, "ml-auto")}
      aria-label={`Actions for ${s.invoiceNumber}`}
      aria-haspopup="menu"
      aria-expanded={menu?.sale._id === s._id}
      onClick={(e) => {
        e.stopPropagation();
        setMenu({ sale: s, rect: e.currentTarget.getBoundingClientRect(), trigger: e.currentTarget });
      }}
    >
      <MoreHorizontal size={20} />
    </button>
  );
  // Bills on this page, grouped by day ("Today", "Yesterday", "12 Dec").
  const groups = [];
  for (const s of data?.items || []) {
    const day = saleDay(s.createdAt);
    let group = groups.at(-1);
    if (group?.day !== day) groups.push((group = { day, items: [], total: 0 }));
    group.items.push(s);
    if (s.status === "COMPLETED") group.total += s.total;
  }
  const split = [
    ["Cash", moneyBy("Cash")],
    ["UPI", moneyBy("UPI")],
    ["Card", moneyBy("Card")],
    ["Other", moneyBy("Other")],
  ].filter(([m, v]) => v > 0 || m !== "Other");
  const splitTotal = split.reduce((sum, [, v]) => sum + v, 0);

  const hero = (
    <section aria-label="Sales summary" aria-busy={result.loading} className="grid gap-4 rounded-card border border-line bg-surface p-4 sm:p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:items-center">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-[13px] font-medium text-fg-2">{today ? "Today’s sales" : `Sales · ${(presetLabel || "Selected dates").toLowerCase()}`}</span>
        <strong className={cx("figure text-[32px] font-bold leading-tight tabular-nums text-fg md:text-[36px]", result.loading && "animate-pulse")}>
          {summary ? <AnimatedNumber value={formatCurrency(summary.sales)} /> : "—"}
        </strong>
        <span className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-fg-2">
          <span>
            <b className="font-semibold text-fg tabular-nums">{summary ? summary.orders.toLocaleString("en-IN") : "—"}</b> paid {summary?.orders === 1 ? "bill" : "bills"}
          </span>
          <span>
            Average <b className="font-semibold text-fg tabular-nums">{summary ? formatCurrency(summary.averageBill) : "—"}</b>
          </span>
        </span>
      </div>
      <div className="flex min-w-0 flex-col gap-2.5">
        <div className="flex h-3 overflow-hidden rounded-full bg-track" aria-hidden="true">
          {splitTotal > 0 && split.map(([m, v]) => (v > 0 ? <span key={m} className={cx("bar-grow h-full", payBar[m])} style={{ width: `${(v / splitTotal) * 100}%` }} /> : null))}
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
          {split.map(([m, v]) => (
            <div key={m} className="flex min-w-0 items-center gap-2 text-[13px]">
              <span className={cx("size-2.5 shrink-0 rounded-full", payBar[m])} aria-hidden="true" />
              <dt className="truncate text-fg-2">{paymentLabel(m)}</dt>
              <dd className="m-0 ml-auto font-semibold tabular-nums text-fg">{summary ? formatCurrency(v) : "—"}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );

  return (
    <div className={pageStack}>
      <PageHeading
        title="Sales history"
        description={data ? `${data.total.toLocaleString("en-IN")} ${data.total === 1 ? "bill" : "bills"} · ${(presetLabel || "Selected dates").toLowerCase()}` : "Every bill, newest first."}
      >
        {!phone && (
          <Link className={btn("primary")} href="/pos">
            <Plus size={17} />
            New sale
          </Link>
        )}
      </PageHeading>
      {hero}
      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className={cx(searchWrap, "min-w-[min(100%,240px)] flex-[2_1_280px]")}>
            <Search size={18} />
            <input
              type="search"
              suppressHydrationWarning
              className={searchInput}
              aria-label="Search sales"
              placeholder={phone ? "Invoice, name or phone" : "Search invoice, customer, phone or product"}
              value={query}
              onChange={(e) => filter(setQuery, e.target.value)}
            />
          </div>
          {!phone && (
            <div className="flex flex-wrap items-center gap-2.5 [&>*]:min-w-40">
              <Select aria-label="Date range" value={preset} onChange={(e) => choosePreset(e.target.value)}>
                {presets.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
              {preset === "custom" && customDates}
            </div>
          )}
          <button
            className={cx(
              "relative inline-flex min-h-11 items-center justify-center gap-2 rounded-control border bg-surface text-[14px] font-semibold text-fg transition-colors",
              phone ? "w-11" : "px-3.5",
              activeFilters ? "border-2 border-brand bg-brand-soft text-brand" : "border-line hover:border-fg-3",
            )}
            aria-expanded={expanded}
            aria-controls="sales-extra-filters"
            aria-label={phone ? "Filters" : undefined}
            onClick={() => setExpanded(!expanded)}
          >
            <SlidersHorizontal size={17} />
            {!phone && "Filters"}
            {activeFilters > 0 && (
              <span className={cx("grid min-w-5.5 place-items-center rounded-full bg-brand px-1.5 text-[12px] font-bold leading-5.5 text-on-brand", phone && "absolute -right-1.5 -top-1.5")}>{activeFilters}</span>
            )}
          </button>
        </div>
        {phone && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]" role="group" aria-label="Period">
            {presets
              .filter(([value]) => value !== "last-month")
              .map(([value, label]) => (
                <button key={value} type="button" className={cx(pill, "shrink-0")} aria-pressed={preset === value} onClick={() => choosePreset(value)}>
                  {label}
                </button>
              ))}
          </div>
        )}
        {phone && preset === "custom" && <div className="grid grid-cols-2 gap-2.5 [&_.picker-date]:w-full">{customDates}</div>}
        <div id="sales-extra-filters" className={cx("flex-col gap-3 rounded-card border border-line bg-surface p-3.5 animate-fade-in", expanded ? "flex" : "hidden")}>
          <div className="flex flex-col gap-1.5">
            <span id="sales-pay-label" className="text-[12px] font-semibold text-fg-2">Paid by</span>
            <div className="flex flex-wrap gap-2" role="group" aria-labelledby="sales-pay-label">
              {["", ...methods].map((m) => (
                <button key={m || "all"} type="button" className={pill} aria-pressed={payment === m} onClick={() => filter(setPayment, m)}>
                  {m ? paymentLabel(m) : "Any"}
                </button>
              ))}
            </div>
          </div>
          {orderTypes.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span id="sales-type-label" className="text-[12px] font-semibold text-fg-2">Order type</span>
              <div className="flex flex-wrap gap-2" role="group" aria-labelledby="sales-type-label">
                {["", ...orderTypes].map((type) => (
                  <button key={type || "all"} type="button" className={pill} aria-pressed={orderType === type} onClick={() => filter(setOrderType, type)}>
                    {type || "Any"}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-[220px] flex-1 flex-col gap-1.5 text-[12px] font-semibold text-fg-2 sm:max-w-xs">
              Billed by
              <Select aria-label="Cashier" value={cashier} onChange={(e) => filter(setCashier, e.target.value)}>
                <option value="">All cashiers</option>
                {data?.cashiers.map((u) => (
                  <option key={u._id} value={u._id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </label>
            {(activeFilters > 0 || query || status || preset !== "today") && (
              <button className={btn("dangerText")} onClick={reset}>
                <RotateCcw size={14} />
                Clear all
              </button>
            )}
          </div>
        </div>
        <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
          <SegmentedTabs
            id="sales-status"
            label="Bill status"
            variant="soft"
            options={[
              ["", "All bills"],
              ["COMPLETED", "Paid"],
              ["REFUNDED", "Refunded"],
              ["PARTIAL", "Part refunds"],
              ["CANCELLED", "Cancelled"],
            ]}
            value={status}
            onChange={(v) => filter(setStatus, v)}
          />
        </div>
        <div className="overflow-hidden rounded-card border border-line bg-surface">
          {dateError || result.error ? (
            <ErrorBanner message={dateError || result.error} retry={dateError ? undefined : result.refresh} className="m-3" />
          ) : result.loading ? (
            <div className={cx("flex flex-col gap-2.5 p-4", !slow && "h-40")} role="status" aria-label="Loading sales">
              {slow && [0, 1, 2, 3, 4, 5].map((i) => <div key={i} className={cx(skeleton, "h-12")} />)}
            </div>
          ) : data?.items.length ? (
            phone ? (
              <div aria-label="Sales history list" role="list">
                {groups.map((g) => (
                  <div key={g.day} role="presentation">
                    <div className="sticky top-0 z-[1] flex items-center justify-between border-b border-line-soft bg-surface-2 px-4 py-2 text-[12px] font-semibold text-fg-2">
                      <span>{g.day}</span>
                      <span className="tabular-nums">{formatCurrency(g.total)}</span>
                    </div>
                    {g.items.map((s) => (
                      <div role="listitem" key={s._id} className="flex min-h-16 items-center gap-3 border-b border-line-soft py-2 pl-3.5 pr-1 last:border-b-0">
                        <PayTile method={s.paymentMethod} />
                        <button className="sales-invoice flex min-h-12 min-w-0 flex-1 items-center gap-2 text-left" onClick={() => view(s)}>
                          <span className="min-w-0 flex-1">
                            <span className={cx("block truncate text-[15px] font-semibold", s.status !== "COMPLETED" && "text-fg-2")}>{s.customer?.name || "Walk-in"}</span>
                            {/* Wraps rather than shortens: staff look bills up by these. */}
                            <span className="sale-refs flex flex-wrap gap-x-2 text-[12px] text-fg-2 [overflow-wrap:anywhere]">
                              <span>{saleDate(s.createdAt, true)}</span>
                              <span>{s.invoiceNumber}</span>
                              {tokenOf(s) && <span className="sale-token-tag font-medium">Token {tokenOf(s)}</span>}
                              {s.tableName && <span>{s.tableName}</span>}
                              {s.orderType && <span>{s.orderType}</span>}
                            </span>
                          </span>
                          <span className="flex shrink-0 flex-col items-end gap-1">
                            <strong className={cx("text-[15px] tabular-nums", s.status !== "COMPLETED" && "text-fg-3 line-through")}>{formatCurrency(s.total)}</strong>
                            {s.status !== "COMPLETED" ? <StatusChip status={s.status} /> : s.refunds?.length ? <PartRefundChip /> : <PayChip method={s.paymentMethod} />}
                          </span>
                        </button>
                        {moreButton(s)}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <div className={cx("sales-table-scroll", tableScroll)} tabIndex={0} aria-label="Sales history table">
                <table className={table}>
                  <thead>
                    <tr>
                      {["Bill", "Time", "Customer", "Items", "Payment", "Amount", "Status", "Actions"].map((label) => (
                        <th key={label} className={cx(th, label === "Amount" && "text-right", label === "Items" && "max-xl:hidden", label === "Actions" && "w-14 text-right")}>
                          {label === "Actions" ? <span className="sr-only">{label}</span> : label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((g) => (
                      <Fragment key={g.day}>
                        <tr>
                          <td colSpan={8} className="border-t border-line-soft bg-surface-2/70 px-4 py-2 text-[12px] font-semibold text-fg-2">
                            <span className="flex justify-between">
                              <span>{g.day}</span>
                              <span className="tabular-nums">
                                {g.items.length} {g.items.length === 1 ? "bill" : "bills"} · {formatCurrency(g.total)}
                              </span>
                            </span>
                          </td>
                        </tr>
                        {g.items.map((s) => {
                          const count = s.items.reduce((sum, item) => sum + item.quantity, 0);
                          const done = s.status === "COMPLETED";
                          return (
                            <tr key={s._id} className={cx(tr, "cursor-pointer")} onClick={() => view(s)}>
                              <td className={td}>
                                <span className="flex items-center gap-3">
                                  <PayTile method={s.paymentMethod} size="sm" />
                                  <button
                                    className="sales-invoice font-semibold text-fg hover:text-brand-fg hover:underline"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      view(s);
                                    }}
                                  >
                                    {s.invoiceNumber}
                                    {tokenOf(s) && <small className="block text-left text-[12px] font-normal text-fg-2">Token {tokenOf(s)}</small>}
                                  </button>
                                </span>
                              </td>
                              <td className={cx(td, "text-fg-2")}>{saleDate(s.createdAt, true)}</td>
                              <td className={td}>
                                <span className="font-medium">{s.customer?.name || "Walk-in"}</span>
                                {s.customer?.phone && <small className="block text-[12px] text-fg-2">{formatPhone(s.customer.phone)}</small>}
                              </td>
                              <td className={cx(td, "text-fg-2 max-xl:hidden")}>
                                {count} {count === 1 ? "item" : "items"}
                                {(s.tableName || s.orderType) && <small className="block text-[12px]">{[s.tableName, s.orderType].filter(Boolean).join(" · ")}</small>}
                              </td>
                              <td className={td}>
                                <PayChip method={s.paymentMethod} />
                              </td>
                              <td className={cx(td, "text-right tabular-nums")}>
                                <strong className={cx("font-semibold", !done && "text-fg-3 line-through")}>{formatCurrency(s.total)}</strong>
                              </td>
                              <td className={td}>
                                {done && s.refunds?.length ? <PartRefundChip /> : <StatusChip status={s.status} />}
                              </td>
                              <td className={cx(td, "py-1.5")}>{moreButton(s)}</td>
                            </tr>
                          );
                        })}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <EmptyState icon={ReceiptText} message="No sales found" description={today && !query && !status && !activeFilters ? "No bills yet today. Your first sale will show up here." : "No bills match these filters."}>
              <button className={btn("secondary")} onClick={reset}>
                Clear filters
              </button>
              <Link href="/pos" className={btn("primary")}>
                New sale
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
            </EmptyState>
          )}
          {data && data.total > 0 && (
            <footer className={pagerBar}>
              <span>
                {data.total ? Math.min((page - 1) * limit + 1, data.total) : 0}–{Math.min(page * limit, data.total)} of {data.total} bills
              </span>
              {!phone && (
                <Select
                  aria-label="Sales per page"
                  value={limit}
                  onChange={(e) => {
                    setLimit(Number(e.target.value));
                    setPage(1);
                  }}
                >
                  {[25, 50, 100].map((n) => (
                    <option key={n} value={n}>
                      {n} per page
                    </option>
                  ))}
                </Select>
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                <button className={pagerBtn} disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                {pages.map((n, i) => (
                  <span key={n}>
                    {i > 0 && n - pages[i - 1] > 1 && <span className="px-1">…</span>}
                    <button className={pagerBtn} aria-label={`Page ${n}`} aria-current={page === n ? "page" : undefined} onClick={() => setPage(n)}>
                      {n}
                    </button>
                  </span>
                ))}
                <button className={pagerBtn} disabled={page >= pageCount} onClick={() => setPage(page + 1)}>
                  Next
                </button>
              </div>
            </footer>
          )}
        </div>
      </section>
      {menu && (
        <SaleActions
          menu={menu}
          phone={phone}
          onClose={closeMenu}
          onView={view}
          onPrint={setReceipt}
          onTicket={settings.kitchen?.ticket ? setTicket : undefined}
          admin={can(user, "sales.refund")}
          onDuplicate={(sale) => router.push(`/pos?duplicate=${sale._id}`)}
        />
      )}
      {details && (
        <Modal drawer title="Sale details" onClose={() => setDetails(null)}>
          <SaleDetails key={details.id} id={details.id} embedded initialAction={details.action} onUpdated={result.refresh} />
        </Modal>
      )}
      {ticket && <KitchenTicketModal sale={ticket} onClose={() => setTicket(null)} />}
      {receipt && <ReceiptModal sale={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}
