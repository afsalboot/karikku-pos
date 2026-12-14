"use client";
import Select from "@/components/ui/select";
import SegmentedTabs from "@/components/ui/segmented-tabs";
import AnimatedNumber from "@/components/ui/animated-number";
import { useCallback, useState } from "react";
import Link from "next/link";
import { Search, RotateCcw, MoreHorizontal, Users, SlidersHorizontal, Plus, Gift } from "lucide-react";
import AddCustomer from "./customers/add-customer";
import { usePhone, useDelayed } from "./ui/use-media";
import { useData, useDebounce } from "@/hooks/useData";
import { formatCurrency, formatPhone } from "@/lib/client";
import { EmptyState, ErrorBanner, PageHeading } from "./ui/shared";
import RecordPagination from "./ui/record-pagination";
import Modal from "./modal";
import CustomerDetails from "./customers/customer-details";
import CustomerActions from "./customers/customer-actions";
import SaleDetails from "./sales/sale-details";
import { Initials } from "./ui/action-menu";
import { ago } from "./sales/history-utils";
import { badge, btn, cx, pageStack, pill, searchInput, searchWrap, skeleton, table, tableScroll, td, th, tr, moreBtn } from "@/components/ui/kit";

const lastOptions = [
  ["", "Any time"],
  ["today", "Today"],
  ["7", "Last 7 days"],
  ["30", "Last 30 days"],
  ["month", "This month"],
  ["none", "Never bought"],
];
const sorts = [
  ["newest", "Newest first"],
  ["oldest", "Oldest first"],
  ["orders", "Most visits"],
  ["spend", "Highest spend"],
  ["recent", "Recent purchase"],
  ["name", "Name A–Z"],
];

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
  const [editing, setEditing] = useState(null);
  const phone = usePhone();
  const q = useDebounce(query, 350);
  const result = useData(`/customers?${new URLSearchParams({ q, type, lastPurchase, sort, page, limit })}`);
  const data = result.data;
  const summary = data?.summary;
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
  const view = (id, full = false) => setSelected({ id, full });
  const filtered = Boolean(query || type || lastPurchase);
  const extra = [lastPurchase, sort !== "newest"].filter(Boolean).length;
  const wallet = (c) => c.loyalty?.walletBalance || 0;
  const rewardReady = (c) => (c.loyalty?.availableStampRewards || 0) > 0;
  const moreButton = (c) => (
    <button
      className={cx(moreBtn, "customer-more")}
      aria-label={`Actions for ${c.name || "Customer"}`}
      aria-haspopup="menu"
      aria-expanded={menu?.customer._id === c._id}
      onClick={(e) => {
        e.stopPropagation();
        setMenu({ customer: c, rect: e.currentTarget.getBoundingClientRect(), trigger: e.currentTarget });
      }}
    >
      <MoreHorizontal size={19} />
    </button>
  );
  const tag = (c) =>
    rewardReady(c) ? (
      <span className={badge("warning")}>
        <Gift size={11} aria-hidden="true" />
        Reward
      </span>
    ) : c.orders > 1 ? (
      <span className={badge("brand")}>Returning</span>
    ) : (
      <span className={badge("neutral")}>New</span>
    );
  const tiles = [
    ["Customers", summary?.totalCustomers, false],
    ["Returning", summary?.returningCustomers, false],
    ["New this month", summary?.newCustomers, false],
    ["In wallets", summary?.walletBalances, true],
  ];
  return (
    <div className={pageStack}>
      <PageHeading title="Customers" description="Your regulars, their visits and rewards">
        <button type="button" className={btn("primary")} aria-label="Add customer" onClick={() => setAdding(true)}>
          <Plus size={17} aria-hidden="true" />
          <span>Add<span className="max-md:hidden"> customer</span></span>
        </button>
      </PageHeading>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3" aria-label="Customer statistics">
        {tiles.map(([label, value, money], i) => (
          <section key={label} className={cx("flex min-w-0 flex-col gap-0.5 rounded-card border px-3.5 py-3 md:px-4", i === 3 ? "border-transparent bg-rail text-white" : "border-line bg-surface", result.loading && "animate-pulse")}>
            <span className={cx("text-[12px]", i === 3 ? "text-rail-fg" : "text-fg-2")}>{label}</span>
            <strong className="figure text-[22px] font-semibold leading-tight tabular-nums md:text-[24px]">
              {value == null ? "—" : <AnimatedNumber value={money ? formatCurrency(value) : String(value)} />}
            </strong>
          </section>
        ))}
      </div>
      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <div className={cx(searchWrap, "min-w-0 flex-1")}>
            <Search size={18} aria-hidden="true" />
            <input
              className={searchInput}
              type="search"
              suppressHydrationWarning
              aria-label="Search customers"
              placeholder={phone ? "Name or phone number" : "Search by name or phone number"}
              value={query}
              onChange={(e) => filter(setQuery, e.target.value)}
            />
          </div>
          <button
            className={cx(
              "relative inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-control border bg-surface text-[14px] font-semibold text-fg",
              phone ? "w-11" : "px-3.5",
              extra ? "border-2 border-brand bg-brand-soft text-brand" : "border-line",
            )}
            aria-label={phone ? "Filters" : undefined}
            aria-expanded={expanded}
            aria-controls="customer-extra-filters"
            onClick={() => setExpanded(!expanded)}
          >
            <SlidersHorizontal size={17} />
            {!phone && "Filter & sort"}
            {extra > 0 && <span className={cx("grid min-w-5.5 place-items-center rounded-full bg-brand px-1.5 text-[12px] font-bold leading-5.5 text-on-brand", phone && "absolute -right-1.5 -top-1.5")}>{extra}</span>}
          </button>
        </div>
        {expanded && (
          <div id="customer-extra-filters" className="flex flex-col gap-3 rounded-card border border-line bg-surface p-3.5 animate-fade-in">
            <div className="flex flex-col gap-1.5">
              <span id="cust-last" className="text-[12px] font-semibold text-fg-2">Last bought</span>
              <div className="flex flex-wrap gap-2" role="group" aria-labelledby="cust-last">
                {lastOptions.map(([v, l]) => (
                  <button key={v || "any"} type="button" className={pill} aria-pressed={lastPurchase === v} onClick={() => filter(setLastPurchase, v)}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex min-w-[220px] flex-1 flex-col gap-1.5 text-[12px] font-semibold text-fg-2 sm:max-w-xs">
                Sort by
                <Select aria-label="Sort customers" value={sort} onChange={(e) => filter(setSort, e.target.value)}>
                  {sorts.map(([v, l]) => (
                    <option value={v} key={v}>
                      {l}
                    </option>
                  ))}
                </Select>
              </label>
              {(filtered || sort !== "newest") && (
                <button className={btn("dangerText")} onClick={reset}>
                  <RotateCcw size={14} />
                  Clear all
                </button>
              )}
            </div>
          </div>
        )}
        <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
          <SegmentedTabs
            id="customer-type"
            label="Customer type"
            variant="soft"
            options={[
              ["", "All"],
              ["returning", "Returning"],
              ["new", "New"],
              ["reward", "Reward ready"],
            ]}
            value={type}
            onChange={(v) => filter(setType, v)}
          />
        </div>
        <div className="overflow-hidden rounded-card border border-line bg-surface">
          {result.error ? (
            <ErrorBanner message={result.error} retry={result.refresh} className="m-3" />
          ) : result.loading ? (
            <div className={cx("flex flex-col gap-2.5 p-4", !slow && "h-40")} role="status" aria-label="Loading customers">
              {slow && [0, 1, 2, 3, 4, 5].map((i) => <div key={i} className={cx(skeleton, "h-12")} />)}
            </div>
          ) : data?.items.length ? (
            phone ? (
              <ul className="divide-y divide-line-soft" aria-label="Customers list">
                {data.items.map((c) => (
                  <li key={c._id} className="flex min-h-16 items-center gap-2 py-2 pl-3.5 pr-1">
                    <button className="customer-name flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left" onClick={() => view(c._id)}>
                      <Initials name={c.name} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[15px] font-semibold">{c.name || "Customer"}</span>
                          {rewardReady(c) && <Gift size={14} className="shrink-0 text-warning" aria-label="Reward ready" />}
                        </span>
                        <span className="block truncate text-[12px] text-fg-2">
                          {formatPhone(c.phone)} · {c.orders} {c.orders === 1 ? "visit" : "visits"}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end">
                        <strong className="text-[15px] tabular-nums">{formatCurrency(c.totalSpent)}</strong>
                        <small className="text-[12px] text-fg-2">{c.lastPurchase ? ago(c.lastPurchase) : "No visits"}</small>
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
                      {["Customer", "Phone", "Visits", "Spent", "Wallet", "Last visit", "Actions"].map((h) => (
                        <th key={h} className={cx(th, ["Visits", "Spent", "Wallet"].includes(h) && "text-right", h === "Last visit" && "max-xl:hidden", h === "Actions" && "w-14")}>
                          {h === "Actions" ? <span className="sr-only">{h}</span> : h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((c) => (
                      <tr key={c._id} className={cx(tr, "cursor-pointer")} onClick={() => view(c._id)}>
                        <td className={cx(td, "py-2")}>
                          <button
                            className="customer-name flex min-h-11 items-center gap-3 text-left"
                            onClick={(e) => {
                              e.stopPropagation();
                              view(c._id);
                            }}
                          >
                            <Initials name={c.name} size="sm" />
                            <span className="flex flex-col items-start gap-0.5">
                              <strong className="font-semibold hover:underline">{c.name || "Customer"}</strong>
                              {tag(c)}
                            </span>
                          </button>
                        </td>
                        <td className={cx(td, "tabular-nums text-fg-2")}>{formatPhone(c.phone)}</td>
                        <td className={cx(td, "text-right tabular-nums")}>{c.orders}</td>
                        <td className={cx(td, "text-right font-semibold tabular-nums")}>{formatCurrency(c.totalSpent)}</td>
                        <td className={cx(td, "text-right tabular-nums", wallet(c) > 0 ? "font-semibold text-brand-ink" : "text-fg-3")}>{formatCurrency(wallet(c))}</td>
                        <td className={cx(td, "text-fg-2 max-xl:hidden")}>{c.lastPurchase ? ago(c.lastPurchase) : "Never"}</td>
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
              description={filtered ? "No customers match your search or filters." : "Add a customer here, or save one while billing."}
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
          {data && data.total > 0 && <RecordPagination data={data} page={page} setPage={setPage} limit={limit} setLimit={setLimit} label="customers" loading={result.loading} />}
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
      {editing && (
        <AddCustomer
          customer={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            result.refresh();
            setVersion((v) => v + 1);
          }}
        />
      )}
      {menu && <CustomerActions menu={menu} phone={phone} onClose={closeMenu} onView={view} onEdit={setEditing} />}
      {selected && (
        <Modal drawer title={selected.full ? "Purchase history" : "Customer details"} onClose={() => setSelected(null)}>
          <CustomerDetails id={selected.id} full={selected.full} version={version} onEdit={setEditing} onFull={() => setSelected((s) => ({ ...s, full: true }))} onSale={setSale} />
        </Modal>
      )}
      {sale && (
        <Modal drawer title="Sale details" onClose={() => setSale(null)}>
          <SaleDetails
            id={sale}
            embedded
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
