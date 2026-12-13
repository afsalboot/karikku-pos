"use client";
import Select from "@/components/ui/select";
import DateInput from "@/components/ui/date-input";
import Link from "next/link";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Search,
  MoreHorizontal,
  RotateCcw,
  Funnel,
  Banknote,
  CreditCard,
  Smartphone,
  Wallet,
  ReceiptText,
} from "lucide-react";
import { usePhone, useDelayed } from "@/components/ui/use-media";
import { useData, useDebounce } from "@/hooks/useData";
import { useAuth } from "@/components/layout/app-shell";
import { formatCurrency, formatPhone } from "@/lib/client";
import { businessDate, dateBounds } from "@/lib/dates";
import { EmptyState, ErrorBanner, PageHeading } from "@/components/ui/shared";
import Modal from "@/components/modal";
import { ReceiptModal } from "./receipt";
import SaleDetails from "./sale-details";
import SaleActions from "./sale-actions";
import { salesRange, saleDate, saleDay, statusLabel } from "./history-utils";
import { paymentLabel } from "@/lib/payments";
import {
  badge,
  btn,
  cx,
  iconBtn,
  pageStack,
  pagerBar,
  pagerBtn,
  panel,
  paymentTone,
  pill,
  searchInput,
  searchWrap,
  skeleton,
  statCard,
  statGrid,
  statLabel,
  statNote,
  statValue,
  statusTone,
  table,
  tableScroll,
  td,
  th,
  tr, moreBtn } from "@/components/ui/kit";
const presets = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["7", "Last 7 days"],
  ["month", "This month"],
  ["last-month", "Last month"],
  ["custom", "Custom range"],
];
// Lead tiles in phone rows use the payment chip colours (DESIGN.md 2.2).
const payTile = {
  info: "bg-info-soft text-info",
  warning: "bg-warning-soft text-warning",
  neutral: "bg-surface-3 text-neutral-ink",
};
const paymentIcons = {
  Cash: Banknote,
  UPI: Smartphone,
  Card: CreditCard,
  Other: Wallet,
  Split: Wallet,
};
export default function SalesWorkspace() {
  const router = useRouter();
  const { user } = useAuth();
  const [range, setRange] = useState(() => salesRange("today"));
  const [preset, setPreset] = useState("today");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [query, setQuery] = useState("");
  const [payment, setPayment] = useState("");
  const [status, setStatus] = useState("");
  const [cashier, setCashier] = useState("");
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
  const result = useData(
    dateError
      ? null
      : `/sales?${new URLSearchParams({ ...range, page, limit, q, payment, status, cashier, summary: "true" })}`,
  );
  const closeMenu = useCallback(() => setMenu(null), []);
  function reset() {
    setRange(salesRange("today"));
    setPreset("today");
    setQuery("");
    setPayment("");
    setStatus("");
    setCashier("");
    setPage(1);
  }
  const slow = useDelayed(result.loading);
  const data = result.data;
  const summary = data?.summary;
  const today = range.from === businessDate() && range.to === businessDate();
  const moneyBy = (method) =>
    summary?.payments.find((row) => row._id === method)?.total || 0;
  function filter(setter, value) {
    setter(value);
    setPage(1);
  }
  function view(sale, action = "") {
    setDetails({ id: sale._id, action });
  }
  const pageCount = Math.max(1, data?.pages || 1);
  const pages = [...new Set([1, page - 1, page, page + 1, pageCount])]
    .filter((p) => p > 0 && p <= pageCount)
    .sort((a, b) => a - b);
  const activeFilters = [payment, status, cashier].filter(Boolean).length;
  const presetLabel = Object.fromEntries(presets)[preset];
  const choosePreset = (value) => {
    setPreset(value);
    if (value !== "custom") filter(setRange, salesRange(value));
  };
  const customDates = (
    <>
      <DateInput
        type="date"
        aria-label="From date"
        value={range.from}
        rangeStart={range.from}
        rangeEnd={range.to}
        max={range.to || undefined}
        onChange={(e) => filter(setRange, { ...range, from: e.target.value })}
      />
      <DateInput
        type="date"
        aria-label="To date"
        min={range.from}
        value={range.to}
        rangeStart={range.from}
        rangeEnd={range.to}
        onChange={(e) => filter(setRange, { ...range, to: e.target.value })}
      />
    </>
  );
  const dateControls = (
    <>
      <Select
        aria-label="Date range"
        value={preset}
        onChange={(e) => choosePreset(e.target.value)}
      >
        {presets.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
      {preset === "custom" && customDates}
    </>
  );
  const extraFilters = (
    <>
      <Select
        aria-label="Payment method"
        value={payment}
        onChange={(e) => filter(setPayment, e.target.value)}
      >
        <option value="">All payments</option>
        {Object.keys(paymentIcons).map((p) => (
          <option key={p} value={p}>
            {paymentLabel(p)}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Sale status"
        value={status}
        onChange={(e) => filter(setStatus, e.target.value)}
      >
        <option value="">All statuses</option>
        {["COMPLETED", "CANCELLED", "REFUNDED"].map((s) => (
          <option key={s} value={s}>
            {statusLabel(s)}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Cashier"
        value={cashier}
        onChange={(e) => filter(setCashier, e.target.value)}
      >
        <option value="">All cashiers</option>
        {data?.cashiers.map((u) => (
          <option key={u._id} value={u._id}>
            {u.name}
          </option>
        ))}
      </Select>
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
        setMenu({
          sale: s,
          rect: e.currentTarget.getBoundingClientRect(),
          trigger: e.currentTarget,
        });
      }}
    >
      <MoreHorizontal size={20} />
    </button>
  );
  const stats = (
    <div className={statGrid} aria-busy={result.loading}>
      {[
        [
          today ? "Today's sales" : "Sales",
          summary ? formatCurrency(summary.sales) : "—",
          data
            ? `${data.total.toLocaleString("en-IN")} ${data.total === 1 ? "bill" : "bills"}`
            : "",
        ],
        [
          "Average bill",
          summary ? formatCurrency(summary.averageBill) : "—",
          "Paid bills",
        ],
        ["Cash", summary ? formatCurrency(moneyBy("Cash")) : "—", ""],
        [
          "UPI / Card",
          summary
            ? formatCurrency(
                moneyBy("UPI") + moneyBy("Card") + moneyBy("Other"),
              )
            : "—",
          "",
        ],
      ]
        .slice(0, phone ? 2 : 4)
        .map(([label, value, note]) => (
          <div
            className={cx(statCard, result.loading && "animate-pulse")}
            key={label}
          >
            <span className={statLabel}>{label}</span>
            <strong className={statValue}>{value}</strong>
            {note && <small className={statNote}>{note}</small>}
          </div>
        ))}
    </div>
  );
  return (
    <div className={pageStack}>
      <PageHeading
        title="Sales history"
        description={
          data
            ? `${data.total.toLocaleString("en-IN")} ${data.total === 1 ? "bill" : "bills"} · ${(presetLabel || "Selected dates").toLowerCase()}`
            : "Every bill, newest first."
        }
      >
        {!phone && (
          <Link className={btn("secondary")} href="/pos">
            <Plus size={17} />
            New sale
          </Link>
        )}
      </PageHeading>
      {!phone && stats}
      <section className={cx(panel, "flex flex-col gap-3")}>
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className={cx(
              searchWrap,
              "min-w-[min(100%,240px)] flex-[2_1_280px]",
            )}
          >
            <Search size={18} />
            <input
              type="search"
              suppressHydrationWarning
              className={searchInput}
              aria-label="Search sales"
              placeholder={
                phone
                  ? "Invoice, name or phone"
                  : "Search invoice, customer or product"
              }
              value={query}
              onChange={(e) => filter(setQuery, e.target.value)}
            />
          </div>
          {!phone && (
            <div className="flex flex-wrap items-center gap-2.5 [&>*]:min-w-40">
              {dateControls}
            </div>
          )}
          <button
            className={cx(
              "relative inline-flex min-h-11 items-center justify-center gap-2 rounded-control border bg-surface text-[14px] font-semibold text-fg transition-colors",
              phone ? "w-11" : "px-3.5",
              activeFilters
                ? "border-2 border-brand bg-brand-soft text-brand"
                : "border-line hover:border-fg-3",
            )}
            aria-expanded={expanded}
            aria-controls="sales-extra-filters"
            aria-label={phone ? "Filters" : undefined}
            onClick={() => setExpanded(!expanded)}
          >
            <Funnel size={17} />
            {!phone && "Filters"}
            {activeFilters > 0 && (
              <span
                className={cx(
                  "grid min-w-5.5 place-items-center rounded-full bg-brand px-1.5 text-[12px] font-bold leading-5.5 text-on-brand",
                  phone && "absolute -right-1.5 -top-1.5",
                )}
              >
                {activeFilters}
              </span>
            )}
          </button>
        </div>
        {phone && (
          <div
            className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]"
            role="group"
            aria-label="Period"
          >
            {presets
              .filter(([value]) => value !== "last-month")
              .map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={cx(pill, "shrink-0")}
                  aria-pressed={preset === value}
                  onClick={() => choosePreset(value)}
                >
                  {label}
                </button>
              ))}
          </div>
        )}
        {phone && preset === "custom" && (
          <div className="grid grid-cols-2 gap-2.5 [&_.picker-date]:w-full">
            {customDates}
          </div>
        )}
        {phone && stats}
        <div
          id="sales-extra-filters"
          className={cx(
            "grid-cols-1 gap-2.5 rounded-card border border-line bg-surface p-3 sm:grid-cols-3",
            expanded ? "grid" : "hidden",
          )}
        >
          {extraFilters}
          {(activeFilters > 0 || query || preset !== "today") && (
            <button
              className={cx(
                btn("dangerText"),
                "justify-self-start sm:col-span-3",
              )}
              onClick={reset}
            >
              <RotateCcw size={14} />
              Clear all
            </button>
          )}
        </div>
        <div className="overflow-hidden rounded-card border border-line bg-surface">
          {dateError || result.error ? (
            <ErrorBanner
              message={dateError || result.error}
              retry={dateError ? undefined : result.refresh}
              className="m-3"
            />
          ) : result.loading ? (
            slow ? (
              <div
                className="flex flex-col gap-2.5 p-4"
                role="status"
                aria-label="Loading sales"
              >
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className={cx(skeleton, "h-12")} />
                ))}
              </div>
            ) : (
              <div className="h-40" role="status" aria-label="Loading sales" />
            )
          ) : data?.items.length ? (
            phone ? (
              <ul
                className="divide-y divide-line-soft"
                aria-label="Sales history list"
              >
                {data.items.map((s) => {
                  const Icon = paymentIcons[s.paymentMethod] || Wallet;
                  return (
                    <li
                      key={s._id}
                      className="flex min-h-16 items-center gap-3 py-2 pl-3.5 pr-1.5"
                    >
                      <span
                        className={cx(
                          "grid size-10 shrink-0 place-items-center rounded-control",
                          payTile[paymentTone[s.paymentMethod] || "neutral"],
                        )}
                        aria-hidden="true"
                      >
                        <Icon size={19} />
                      </span>
                      <button
                        className="sales-invoice min-w-0 flex-1 text-left"
                        onClick={() => view(s)}
                      >
                        <span className="block truncate text-[15px] font-semibold">
                          {s.customer?.name || "Walk-in"}
                        </span>
                        <span className="block truncate text-[12px] text-fg-2">
                          {s.invoiceNumber} · {saleDate(s.createdAt, true)}
                        </span>
                      </button>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <strong className="text-[15px] tabular-nums">
                          {formatCurrency(s.total)}
                        </strong>
                        {s.status !== "COMPLETED" ? (
                          <span
                            className={badge(statusTone[s.status] || "neutral")}
                          >
                            {statusLabel(s.status)}
                          </span>
                        ) : (
                          <span
                            className={badge(
                              paymentTone[s.paymentMethod] || "neutral",
                            )}
                          >
                            {paymentLabel(s.paymentMethod)}
                          </span>
                        )}
                      </span>
                      {moreButton(s)}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div
                className={cx("sales-table-scroll", tableScroll)}
                tabIndex={0}
                aria-label="Sales history table"
              >
                <table className={table}>
                  <thead>
                    <tr>
                      {[
                        "Invoice",
                        "Date and time",
                        "Customer",
                        "Items",
                        "Payment",
                        "Amount",
                        "Status",
                        "Actions",
                      ].map((label) => (
                        <th
                          key={label}
                          className={cx(
                            th,
                            label === "Amount" && "text-right",
                            label === "Items" && "max-xl:hidden",
                            label === "Actions" && "w-14 text-right",
                          )}
                        >
                          {label === "Actions" ? (
                            <span className="sr-only">{label}</span>
                          ) : (
                            label
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((s) => {
                      const count = s.items.reduce(
                        (sum, item) => sum + item.quantity,
                        0,
                      );
                      return (
                        <tr
                          key={s._id}
                          className={cx(tr, "cursor-pointer")}
                          onClick={() => view(s)}
                        >
                          <td className={td}>
                            <button
                              className="sales-invoice font-semibold text-fg hover:text-brand-fg hover:underline"
                              onClick={(e) => {
                                e.stopPropagation();
                                view(s);
                              }}
                            >
                              {s.invoiceNumber}
                            </button>
                          </td>
                          <td className={cx(td, "text-fg-2")}>
                            {saleDay(s.createdAt)},{" "}
                            {saleDate(s.createdAt, true)}
                          </td>
                          <td className={td}>
                            <span className="font-medium">
                              {s.customer?.name || "Walk-in"}
                            </span>
                            {s.customer?.phone && (
                              <small className="block text-[12px] text-fg-2">
                                {formatPhone(s.customer.phone)}
                              </small>
                            )}
                          </td>
                          <td className={cx(td, "text-fg-2 max-xl:hidden")}>
                            {count} {count === 1 ? "item" : "items"}
                          </td>
                          <td className={td}>
                            <span
                              className={badge(
                                paymentTone[s.paymentMethod] || "neutral",
                              )}
                            >
                              {paymentLabel(s.paymentMethod)}
                            </span>
                          </td>
                          <td className={cx(td, "text-right tabular-nums")}>
                            <strong className="font-semibold">
                              {formatCurrency(s.total)}
                            </strong>
                          </td>
                          <td className={td}>
                            <span
                              className={badge(
                                statusTone[s.status] || "neutral",
                              )}
                            >
                              {s.status === "COMPLETED"
                                ? "Paid"
                                : statusLabel(s.status)}
                            </span>
                          </td>
                          <td className={cx(td, "py-1.5")}>{moreButton(s)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <EmptyState
              icon={ReceiptText}
              message="No sales found"
              description="No bills match these filters."
            >
              <button className={btn("secondary")} onClick={reset}>
                Clear filters
              </button>
              <Link href="/pos" className={btn("primary")}>
                New sale
              </Link>
            </EmptyState>
          )}
          {data && data.total > 0 && (
            <footer className={pagerBar}>
              <span>
                Showing{" "}
                {data.total ? Math.min((page - 1) * limit + 1, data.total) : 0}–
                {Math.min(page * limit, data.total)} of {data.total} sales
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
                <button
                  className={pagerBtn}
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </button>
                {pages.map((n, i) => (
                  <span key={n}>
                    {i > 0 && n - pages[i - 1] > 1 && (
                      <span className="px-1">…</span>
                    )}
                    <button
                      className={pagerBtn}
                      aria-label={`Page ${n}`}
                      aria-current={page === n ? "page" : undefined}
                      onClick={() => setPage(n)}
                    >
                      {n}
                    </button>
                  </span>
                ))}
                <button
                  className={pagerBtn}
                  disabled={page >= pageCount}
                  onClick={() => setPage(page + 1)}
                >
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
          onClose={closeMenu}
          onView={view}
          onPrint={setReceipt}
          admin={user.role === "ADMIN"}
          onDuplicate={(sale) => router.push(`/pos?duplicate=${sale._id}`)}
        />
      )}
      {details && (
        <Modal drawer title="Sale Details" onClose={() => setDetails(null)}>
          <SaleDetails
            key={details.id}
            id={details.id}
            embedded
            initialAction={details.action}
            onClose={() => setDetails(null)}
            onUpdated={result.refresh}
          />
        </Modal>
      )}
      {receipt && (
        <ReceiptModal sale={receipt} onClose={() => setReceipt(null)} />
      )}
    </div>
  );
}
