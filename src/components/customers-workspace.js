"use client";
import Select from "@/components/ui/select";
import { useCallback, useState } from "react";
import Link from "next/link";
import {
  Search,
  RotateCcw,
  MoreHorizontal,
  Users,
  Funnel,
  Plus,
} from "lucide-react";
import AddCustomer from "./customers/add-customer";
import { usePhone, useDelayed } from "./ui/use-media";
import { useData, useDebounce } from "@/hooks/useData";
import { formatCurrency, formatDate, formatPhone } from "@/lib/client";
import { EmptyState, ErrorBanner, PageHeading } from "./ui/shared";
import RecordPagination from "./ui/record-pagination";
import Modal from "./modal";
import CustomerDetails from "./customers/customer-details";
import CustomerActions from "./customers/customer-actions";
import SaleDetails from "./sales/sale-details";
import {
  btn,
  cx,
  iconBtn,
  pageStack,
  panel,
  pill,
  searchInput,
  searchWrap,
  skeleton,
  statCard,
  statGrid,
  statLabel,
  statValue,
  table,
  tableScroll,
  td,
  th,
  tr, moreBtn } from "@/components/ui/kit";

export default function CustomersWorkspace() {
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [lastPurchase, setLastPurchase] = useState("");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [selected, setSelected] = useState(null);
  const [sale, setSale] = useState(null);
  const [version, setVersion] = useState(0);
  const [menu, setMenu] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  const phone = usePhone();
  const q = useDebounce(query, 350);
  const result = useData(
    `/customers?${new URLSearchParams({ q, type, lastPurchase, sort, page, limit })}`,
  );
  const data = result.data;
  const slow = useDelayed(result.loading);
  const closeMenu = useCallback(() => setMenu(null), []);
  function filter(set, value) {
    set(value);
    setPage(1);
  }
  function reset() {
    setQuery("");
    setType("");
    setLastPurchase("");
    setSort("newest");
    setPage(1);
  }
  function view(id, full = false) {
    setSelected({ id, full });
  }
  const filtered = Boolean(query || type || lastPurchase);
  const initials = (name) =>
    (name || "Customer")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("");
  const avatar = (c) => (
    <span
      className="inline-grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-[12px] font-bold text-brand-ink"
      aria-hidden="true"
    >
      {initials(c.name)}
    </span>
  );
  const wallet = (c) => c.loyalty?.walletBalance || 0;
  const moreButton = (c) => (
    <button
      className={cx(moreBtn, "customer-more")}
      aria-label={`Actions for ${c.name || "Customer"}`}
      aria-haspopup="menu"
      aria-expanded={menu?.customer._id === c._id}
      onClick={(e) => {
        e.stopPropagation();
        setMenu({
          customer: c,
          rect: e.currentTarget.getBoundingClientRect(),
          trigger: e.currentTarget,
        });
      }}
    >
      <MoreHorizontal size={19} />
    </button>
  );
  const typeLabels = [
    ["", "All"],
    ["returning", "Returning"],
    ["new", "New"],
    ["reward", "Reward ready"],
  ];
  const typeSelect = (
    <Select
      aria-label="Customer type"
      value={type}
      onChange={(e) => filter(setType, e.target.value)}
    >
      <option value="">All customers</option>
      <option value="new">New customers</option>
      <option value="returning">Returning customers</option>
      <option value="reward">Reward ready</option>
    </Select>
  );
  const lastSelect = (
    <Select
      aria-label="Last purchase"
      value={lastPurchase}
      onChange={(e) => filter(setLastPurchase, e.target.value)}
    >
      <option value="">Bought any time</option>
      {[
        ["today", "Bought today"],
        ["7", "Bought in 7 days"],
        ["30", "Bought in 30 days"],
        ["month", "Bought this month"],
        ["none", "No purchases"],
      ].map(([v, l]) => (
        <option value={v} key={v}>
          {l}
        </option>
      ))}
    </Select>
  );
  const sortSelect = (
    <Select
      aria-label="Sort customers"
      value={sort}
      onChange={(e) => filter(setSort, e.target.value)}
    >
      {[
        ["newest", "Newest first"],
        ["oldest", "Oldest first"],
        ["orders", "Most visits"],
        ["spend", "Highest spend"],
        ["recent", "Recent purchase"],
        ["name", "Name A–Z"],
      ].map(([v, l]) => (
        <option value={v} key={v}>
          {l}
        </option>
      ))}
    </Select>
  );
  const statBlock = (items) => (
    <div className={statGrid} aria-label="Customer statistics">
      {items.map(([label, key]) => (
        <section
          key={key}
          className={cx(statCard, result.loading && "animate-pulse")}
        >
          <span className={statLabel}>{label}</span>
          <strong className={statValue}>
            {data?.summary
              ? ["customerSales", "walletBalances"].includes(key)
                ? formatCurrency(data.summary[key])
                : data.summary[key]
              : "—"}
          </strong>
        </section>
      ))}
    </div>
  );
  const stats = [
    ["Customers", "totalCustomers"],
    ["Returning", "returningCustomers"],
    ["New this month", "newCustomers"],
    ["Wallet balances", "walletBalances"],
  ].filter((_, i) => !phone || i === 0 || i === 3);
  return (
    <div className={pageStack}>
      <PageHeading
        title="Customers"
        description="Buyers, their visits and rewards"
      >
        <button type="button" className={btn("primary")} aria-label="Add customer" onClick={() => setAdding(true)}>
          <Plus size={17} aria-hidden="true" />
          Add<span className="max-md:hidden"> customer</span>
        </button>
      </PageHeading>
      {!phone && statBlock(stats)}
      <section className={cx(panel, "flex flex-col gap-3")}>
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className={cx(
              searchWrap,
              "min-w-[min(100%,220px)] flex-[2_1_260px]",
            )}
          >
            <Search size={18} aria-hidden="true" />
            <input
              className={searchInput}
              type="search"
              suppressHydrationWarning
              aria-label="Search customers"
              placeholder={
                phone ? "Name or phone number" : "Search by name or phone"
              }
              value={query}
              onChange={(e) => filter(setQuery, e.target.value)}
            />
          </div>
          {phone ? (
            <button
              className={cx(
                "relative inline-flex size-11 items-center justify-center rounded-control border bg-surface text-fg",
                lastPurchase || sort !== "newest"
                  ? "border-2 border-brand bg-brand-soft text-brand"
                  : "border-line",
              )}
              aria-label="Filters"
              aria-expanded={expanded}
              aria-controls="customer-extra-filters"
              onClick={() => setExpanded(!expanded)}
            >
              <Funnel size={17} />
            </button>
          ) : (
            <div className="flex flex-[1_1_420px] flex-wrap items-center gap-2.5 [&>*]:min-w-0 [&>*]:flex-1">
              {typeSelect}
              {lastSelect}
              {sortSelect}
            </div>
          )}
          {filtered && !phone && (
            <button className={btn("dangerText")} onClick={reset}>
              <RotateCcw size={15} />
              Clear
            </button>
          )}
        </div>
        {phone && expanded && (
          <div id="customer-extra-filters" className="grid grid-cols-2 gap-2.5">
            {lastSelect}
            {sortSelect}
          </div>
        )}
        {phone && (
          <div
            className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]"
            role="group"
            aria-label="Customer type"
          >
            {typeLabels.map(([v, l]) => (
              <button
                key={v || "all"}
                type="button"
                className={cx(pill, "shrink-0")}
                aria-pressed={type === v}
                onClick={() => filter(setType, v)}
              >
                {l}
              </button>
            ))}
          </div>
        )}
        {phone && statBlock(stats)}
        <div className="overflow-hidden rounded-card border border-line bg-surface">
          {result.error ? (
            <ErrorBanner
              message={result.error}
              retry={result.refresh}
              className="m-3"
            />
          ) : result.loading ? (
            slow ? (
              <div
                className="flex flex-col gap-2.5 p-4"
                role="status"
                aria-label="Loading customers"
              >
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className={cx(skeleton, "h-12")} />
                ))}
              </div>
            ) : (
              <div
                className="h-40"
                role="status"
                aria-label="Loading customers"
              />
            )
          ) : data?.items.length ? (
            phone ? (
              <ul
                className="divide-y divide-line-soft"
                aria-label="Customers list"
              >
                {data.items.map((c) => (
                  <li
                    key={c._id}
                    className="flex min-h-16 items-center gap-3 py-2 pl-3.5 pr-1.5"
                  >
                    <button
                      className="customer-name flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left"
                      onClick={() => view(c._id)}
                    >
                      {avatar(c)}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold">
                          {c.name || "Customer"}
                        </span>
                        <span className="block truncate text-[12px] text-fg-2">
                          {formatPhone(c.phone)} · {c.orders}{" "}
                          {c.orders === 1 ? "visit" : "visits"}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end">
                        <strong className="text-[15px] tabular-nums">
                          {formatCurrency(c.totalSpent)}
                        </strong>
                        <small className="text-[12px] text-fg-2">
                          Wallet {formatCurrency(wallet(c))}
                        </small>
                      </span>
                    </button>
                    {moreButton(c)}
                  </li>
                ))}
              </ul>
            ) : (
              <div className={tableScroll}>
                <table className={table}>
                  <thead>
                    <tr>
                      {[
                        "Customer",
                        "Phone",
                        "Visits",
                        "Spent",
                        "Wallet",
                        "Last purchase",
                        "Actions",
                      ].map((h) => (
                        <th
                          key={h}
                          className={cx(
                            th,
                            ["Visits", "Spent", "Wallet"].includes(h) &&
                              "text-right",
                            h === "Last purchase" && "max-xl:hidden",
                            h === "Actions" && "w-14",
                          )}
                        >
                          {h === "Actions" ? (
                            <span className="sr-only">{h}</span>
                          ) : (
                            h
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((c) => (
                      <tr
                        key={c._id}
                        className={cx(tr, "cursor-pointer")}
                        onClick={() => view(c._id)}
                      >
                        <td className={cx(td, "py-2")}>
                          <button
                            className="customer-name flex min-h-11 items-center gap-2.5 text-left"
                            onClick={(e) => {
                              e.stopPropagation();
                              view(c._id);
                            }}
                          >
                            {avatar(c)}
                            <span className="flex flex-col">
                              <strong className="font-semibold hover:underline">
                                {c.name || "Customer"}
                              </strong>
                              <small className="text-[12px] text-fg-2">
                                {c.orders > 1 ? "Returning" : "New"}
                              </small>
                            </span>
                          </button>
                        </td>
                        <td className={cx(td, "tabular-nums text-fg-2")}>
                          {formatPhone(c.phone)}
                        </td>
                        <td className={cx(td, "text-right tabular-nums")}>
                          {c.orders}
                        </td>
                        <td
                          className={cx(
                            td,
                            "text-right font-semibold tabular-nums",
                          )}
                        >
                          {formatCurrency(c.totalSpent)}
                        </td>
                        <td
                          className={cx(
                            td,
                            "text-right tabular-nums text-fg-2",
                          )}
                        >
                          {formatCurrency(wallet(c))}
                        </td>
                        <td className={cx(td, "text-fg-2 max-xl:hidden")}>
                          {c.lastPurchase
                            ? formatDate(c.lastPurchase)
                            : "No purchases"}
                        </td>
                        <td className={cx(td, "py-1.5")}>{moreButton(c)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <EmptyState
              icon={Users}
              message={filtered ? "No customers found" : "No customers yet"}
              description={
                filtered
                  ? "No customers match your search or filters."
                  : "Add a customer here or save one during checkout."
              }
            >
              {filtered ? (
                <button className={btn("secondary")} onClick={reset}>
                  Clear filters
                </button>
              ) : (
                <Link className={btn("primary")} href="/pos">
                  New sale
                </Link>
              )}
            </EmptyState>
          )}
          {data && data.total > 0 && (
            <RecordPagination
              data={data}
              page={page}
              setPage={setPage}
              limit={limit}
              setLimit={setLimit}
              label="customers"
              loading={result.loading}
            />
          )}
        </div>
      </section>
      {adding && (
        <AddCustomer
          onClose={() => setAdding(false)}
          onSaved={(customer) => {
            result.refresh();
            view(customer._id);
          }}
        />
      )}
      {menu && (
        <CustomerActions menu={menu} onClose={closeMenu} onView={view} />
      )}
      {selected && (
        <Modal
          drawer
          title={
            selected.full ? "Customer Purchase History" : "Customer Details"
          }
          onClose={() => setSelected(null)}
        >
          <CustomerDetails
            id={selected.id}
            full={selected.full}
            version={version}
            onFull={() => setSelected((s) => ({ ...s, full: true }))}
            onSale={setSale}
          />
        </Modal>
      )}
      {sale && (
        <Modal drawer title="Sale Details" onClose={() => setSale(null)}>
          <SaleDetails
            id={sale}
            embedded
            onClose={() => setSale(null)}
            onUpdated={() => {
              result.refresh();
              setVersion((v) => v + 1);
            }}
          />
        </Modal>
      )}
    </div>
  );
}
