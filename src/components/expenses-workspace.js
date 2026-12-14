"use client";
import DateInput from "@/components/ui/date-input";
import Select from "@/components/ui/select";
import SegmentedTabs from "@/components/ui/segmented-tabs";
import AnimatedNumber from "@/components/ui/animated-number";
import ActionMenu from "@/components/ui/action-menu";
import { useCallback, useState } from "react";
import {
  Copy,
  Eye,
  Home,
  Megaphone,
  MoreHorizontal,
  Pencil,
  Plus,
  Receipt,
  Search,
  ShoppingBasket,
  SlidersHorizontal,
  Trash2,
  Truck,
  TrendingDown,
  TrendingUp,
  Users,
  WalletCards,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { format, startOfMonth, startOfWeek, subDays } from "date-fns";
import { toast } from "sonner";
import { useAuth } from "@/components/layout/app-shell";
import Modal from "@/components/modal";
import { ConfirmModal, EmptyState, ErrorBanner, PageHeading } from "@/components/ui/shared";
import { usePhone, useDelayed } from "@/components/ui/use-media";
import { useData, useDebounce } from "@/hooks/useData";
import { api, formatCurrency } from "@/lib/client";
import { businessDate } from "@/lib/dates";
import { ExpenseInsights, ExpenseSkeleton, useExpenseRecords } from "@/components/expense-insights";
import { filterExpenses, summarizeExpenses } from "@/lib/expense-insights";
import { photoTint } from "@/components/pos/product-image";
import { PayTile } from "@/components/sales/sale-bits";
import {
  alert,
  badge,
  btn,
  control,
  cx,
  hint,
  label as fieldLabel,
  modalBody,
  modalFooter,
  moreBtn,
  pageStack,
  pagerBar,
  pagerBtn,
  paymentTone,
  pill,
  searchInput,
  searchWrap,
  skeleton,
  table,
  tableScroll,
  td,
  th,
  tr,
} from "@/components/ui/kit";

const paymentMethods = ["Cash", "UPI", "Card", "Bank Transfer"];
const defaultCategories = ["Purchase", "Utilities", "Salary", "Transport", "Maintenance", "Rent", "Marketing", "Other"];
const periods = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "custom", label: "Custom" },
];
// Phone chips lead with the default period so it is never scrolled away (PhExpenses).
const phonePeriods = ["month", "week", "today", "yesterday", "custom"].map((key) => periods.find((p) => p.key === key));
// Bar colours for the category split, biggest first.
const splitColors = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4"];
// An icon for the usual categories; anything else gets a receipt.
const categoryIcons = [
  [/purchase|stock|fruit|grocer|coconut|supplier/i, ShoppingBasket],
  [/utilit|electric|power|water|gas|internet/i, Zap],
  [/salary|wage|staff/i, Users],
  [/transport|fuel|petrol|delivery/i, Truck],
  [/mainten|repair/i, Wrench],
  [/rent|lease/i, Home],
  [/market|advert|promo/i, Megaphone],
];
function CategoryTile({ name, size = "md" }) {
  const Icon = categoryIcons.find(([re]) => re.test(name || ""))?.[1] || Receipt;
  return (
    <span
      className={cx("grid shrink-0 place-items-center rounded-control text-fg", size === "lg" ? "size-14" : size === "sm" ? "size-9" : "size-11")}
      style={{ background: photoTint(name || "Other") }}
      aria-hidden="true"
    >
      <Icon size={size === "lg" ? 24 : size === "sm" ? 16 : 19} />
    </span>
  );
}

function blankExpense() {
  return { categoryId: "", description: "", amount: "", paymentMethod: "", expenseDate: businessDate(), note: "" };
}
function formatExpenseDate(value) {
  return format(new Date(value), "dd MMM yyyy");
}
function paymentLabel(method) {
  if (method === "UPI") return "GPay / UPI";
  return method;
}
function rangeForPeriod(key) {
  const now = new Date(`${businessDate()}T12:00:00`);
  let from = now;
  let to = now;
  if (key === "yesterday") from = to = subDays(now, 1);
  if (key === "week") from = startOfWeek(now, { weekStartsOn: 1 });
  if (key === "month") from = startOfMonth(now);
  return { from: format(from, "yyyy-MM-dd"), to: format(to, "yyyy-MM-dd") };
}
// "Today", "Yesterday", "Mon, 14 Dec" for the day groups.
function dayLabel(value) {
  const day = businessDate(new Date(value));
  if (day === businessDate()) return "Today";
  if (day === format(subDays(new Date(`${businessDate()}T12:00:00`), 1), "yyyy-MM-dd")) return "Yesterday";
  return format(new Date(`${day}T12:00:00`), "EEE, d MMM");
}
function groupByDay(items) {
  const groups = [];
  for (const item of items) {
    const day = dayLabel(item.expenseDate);
    let group = groups.at(-1);
    if (group?.day !== day) groups.push((group = { day, items: [], total: 0 }));
    group.items.push(item);
    group.total += item.amount;
  }
  return groups;
}

export default function ExpensesWorkspace({ initialAdd = false }) {
  const { user } = useAuth();
  const [period, setPeriod] = useState("month");
  const [range, setRange] = useState(() => rangeForPeriod("month"));
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [viewing, setViewing] = useState(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [payment, setPayment] = useState("");
  const [createdBy, setCreatedBy] = useState("");
  const [editor, setEditor] = useState(() => (initialAdd ? blankExpense() : null));
  const [deleting, setDeleting] = useState(null);
  const [pending, setPending] = useState(false);
  const [menu, setMenu] = useState(null);
  const phone = usePhone();
  const q = useDebounce(query);
  const records = useExpenseRecords(range);
  const filters = { q, category, payment, createdBy };
  const matching = filterExpenses(records.items, filters);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(matching.length / limit)));
  const creators = [...new Map(records.items.map((item) => [item.createdBy?.userId, { _id: item.createdBy?.userId, name: item.createdBy?.name }])).values()].filter((item) => item._id);
  const result = {
    ...records,
    data:
      records.loading || records.error
        ? null
        : {
            items: matching.slice((currentPage - 1) * limit, currentPage * limit),
            total: matching.length,
            pages: Math.ceil(matching.length / limit),
            summary: summarizeExpenses(matching),
            previous: summarizeExpenses(filterExpenses(records.previous, filters)),
            creators,
          },
  };
  const categories = useData("/expense-categories");
  const slow = useDelayed(result.loading);
  const filtersActive = Boolean(query || category || payment || createdBy);
  const closeMenu = useCallback(() => setMenu(null), []);
  function editExpense(expense) {
    setViewing(null);
    setEditor({ ...expense, expenseDate: businessDate(new Date(expense.expenseDate)) });
  }
  function addAgain(expense) {
    setViewing(null);
    setEditor({ ...blankExpense(), categoryId: expense.categoryId, description: expense.description, amount: expense.amount, paymentMethod: expense.paymentMethod, note: expense.note || "" });
  }
  function choosePeriod(key) {
    setPeriod(key);
    setPage(1);
    if (key !== "custom") setRange(rangeForPeriod(key));
  }
  function clearFilters() {
    setQuery("");
    setCategory("");
    setPayment("");
    setCreatedBy("");
    setPage(1);
  }
  const paged = (set) => (value) => {
    set(value);
    setPage(1);
  };
  async function remove() {
    setPending(true);
    try {
      await api(`/expenses/${deleting._id}`, { method: "DELETE", body: {} });
      setDeleting(null);
      result.refresh();
      toast.success("Expense deleted successfully.");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setPending(false);
    }
  }
  const canManage = user.role === "ADMIN";
  const periodLabel = periods.find((p) => p.key === period)?.label || "Selected dates";
  const openMenu = (expense, event) => {
    event.stopPropagation();
    setMenu({ expense, rect: event.currentTarget.getBoundingClientRect(), trigger: event.currentTarget });
  };
  const handlers = { canManage, onView: setViewing, onEdit: editExpense, onDelete: setDeleting, onMenu: openMenu, menuFor: menu?.expense?._id };
  return (
    <>
      <div className={pageStack}>
        <PageHeading title="Expenses" description={rangeLabel(range)}>
          <button className={btn("primary")} onClick={() => setEditor(blankExpense())}>
            <Plus size={18} />
            {phone ? "Add" : "Add expense"}
          </button>
        </PageHeading>
        <ExpensePeriodControl
          period={period}
          choosePeriod={choosePeriod}
          range={range}
          phone={phone}
          apply={(value) => {
            setRange(value);
            setPage(1);
          }}
        />
        {result.loading
          ? slow && <ExpenseSkeleton />
          : !result.error && (
              <ExpenseHero
                summary={result.data?.summary}
                previous={result.data?.previous}
                label={periodLabel}
                categories={categories.data || []}
                category={category}
                setCategory={paged(setCategory)}
              />
            )}
        <section className="flex min-w-0 flex-col gap-3">
          <h2 className="sr-only">Expense Records</h2>
          <ExpenseFilters
            phone={phone}
            query={query}
            setQuery={paged(setQuery)}
            category={category}
            setCategory={paged(setCategory)}
            payment={payment}
            setPayment={paged(setPayment)}
            createdBy={createdBy}
            setCreatedBy={paged(setCreatedBy)}
            categories={categories.data || []}
            creators={result.data?.creators || []}
            filtersActive={filtersActive}
            clearFilters={clearFilters}
          />
          <div className="overflow-hidden rounded-card border border-line bg-surface">
            {result.error ? (
              <ErrorBanner message={result.error} retry={result.refresh} className="m-3" />
            ) : result.loading ? (
              <div className={cx("flex flex-col gap-2.5 p-4", !slow && "h-40")} role="status" aria-label="Loading expenses">
                {slow && [0, 1, 2, 3, 4].map((i) => <div key={i} className={cx(skeleton, "h-12")} />)}
              </div>
            ) : result.data?.items.length ? (
              phone ? (
                <ExpenseMobileList items={result.data.items} {...handlers} />
              ) : (
                <ExpenseTable items={result.data.items} {...handlers} />
              )
            ) : (
              <EmptyState
                icon={WalletCards}
                message={filtersActive ? "No matching expenses" : "No expenses recorded"}
                description={filtersActive ? "Try changing or clearing your filters." : "Money spent on stock, bills and staff shows up here."}
              >
                {filtersActive ? (
                  <button className={btn("secondary")} onClick={clearFilters}>
                    Clear filters
                  </button>
                ) : (
                  <button className={btn("primary")} onClick={() => setEditor(blankExpense())}>
                    <Plus size={16} />
                    Add first expense
                  </button>
                )}
              </EmptyState>
            )}
            {result.data?.total > 0 && (
              <ExpensePagination
                data={result.data}
                page={currentPage}
                setPage={setPage}
                limit={limit}
                phone={phone}
                setLimit={(value) => {
                  setLimit(value);
                  setPage(1);
                }}
              />
            )}
          </div>
        </section>
        {!phone && !result.loading && !result.error && <ExpenseInsights items={matching} previous={records.previous} filters={filters} range={range} />}
      </div>

      {menu && (
        <ActionMenu
          menu={menu}
          phone={phone}
          label="Expense actions"
          onClose={closeMenu}
          header={{
            title: menu.expense.description,
            subtitle: `${formatCurrency(menu.expense.amount)} · ${menu.expense.categoryName || "Other"}`,
            visual: <CategoryTile name={menu.expense.categoryName} size="sm" />,
          }}
          groups={[
            [
              { label: "View details", note: "Amount, date, who added it", icon: Eye, onSelect: () => setViewing(menu.expense) },
              canManage && { label: "Edit expense", note: "Fix the amount, date or category", icon: Pencil, onSelect: () => editExpense(menu.expense) },
              { label: "Add again", note: "Same expense, today’s date", icon: Copy, onSelect: () => addAgain(menu.expense) },
            ],
            canManage ? [{ label: "Delete expense", note: "Remove this entry for good", icon: Trash2, danger: true, onSelect: () => setDeleting(menu.expense) }] : [],
          ]}
        />
      )}
      {viewing && (
        <ExpenseDetails
          expense={viewing}
          canManage={canManage}
          onClose={() => setViewing(null)}
          onEdit={editExpense}
          onAgain={addAgain}
          onDelete={(expense) => {
            setViewing(null);
            setDeleting(expense);
          }}
        />
      )}
      {editor && (
        <ExpenseFormModal
          initial={editor}
          categories={categories.data || []}
          reloadCategories={categories.refresh}
          onClose={() => setEditor(null)}
          onSaved={() => {
            setEditor(null);
            result.refresh();
          }}
        />
      )}
      {deleting && (
        <ConfirmModal
          title="Delete this expense?"
          message={`${deleting.description} · ${formatCurrency(deleting.amount)} will be removed. This cannot be undone.`}
          icon={<Trash2 size={22} />}
          pending={pending}
          confirmLabel="Delete expense"
          pendingLabel="Deleting…"
          onClose={() => setDeleting(null)}
          onConfirm={remove}
        />
      )}
    </>
  );
}

function rangeLabel(range) {
  const from = new Date(`${range.from}T12:00:00`);
  const to = new Date(`${range.to}T12:00:00`);
  if (range.from === range.to) return format(from, "d MMM yyyy");
  if (format(from, "MMM yyyy") === format(to, "MMM yyyy")) return `${format(from, "d")}–${format(to, "d MMM yyyy")}`;
  return `${format(from, "d MMM")} – ${format(to, "d MMM yyyy")}`;
}

// The money spent: a dark card with the total, change against the period
// before, and the split by category (tap a category to filter by it).
function ExpenseHero({ summary, previous, label, categories, category, setCategory }) {
  const amount = summary?.amount || 0;
  const before = previous?.amount || 0;
  const change = before ? ((amount - before) / before) * 100 : null;
  const top = (summary?.categories || []).slice(0, 4);
  const rest = amount - top.reduce((s, c) => s + c.amount, 0);
  const idFor = (name) => categories.find((c) => c.name === name)?._id;
  const cash = summary?.payments?.find((p) => p._id === "Cash")?.amount || 0;
  return (
    <section aria-label="Expense summary" className="grid gap-4 rounded-card bg-rail p-4 text-white sm:p-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)] md:items-center">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-[13px] text-rail-fg">Spent {label.toLowerCase()}</span>
        <strong className="expense-summary-card figure text-[34px] font-bold leading-tight tabular-nums">
          <AnimatedNumber value={formatCurrency(amount)} />
        </strong>
        <span className="expense-summary-card flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-rail-fg">
          <span>
            <b className="font-semibold text-white">{summary?.transactions || 0}</b> {summary?.transactions === 1 ? "entry" : "entries"}
          </span>
          {summary?.transactions > 0 && <span>Average {formatCurrency(summary.average)}</span>}
          {cash > 0 && <span>Cash {formatCurrency(cash)}</span>}
        </span>
        {change !== null && Number.isFinite(change) && (
          <span className={cx("mt-1 inline-flex items-center gap-1.5 self-start rounded-full px-2.5 py-1 text-[12px] font-semibold", change > 0 ? "bg-danger/25 text-white" : "bg-white/15 text-white")}>
            {change > 0 ? <TrendingUp size={13} aria-hidden="true" /> : <TrendingDown size={13} aria-hidden="true" />}
            {Math.abs(Math.round(change))}% {change > 0 ? "more" : "less"} than the period before
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-2.5">
        <div className="flex h-3 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
          {amount > 0 &&
            top.map((c, i) => <span key={c._id} className={cx("bar-grow h-full", splitColors[i])} style={{ width: `${(c.amount / amount) * 100}%` }} />)}
          {rest > 0.004 && <span className="h-full bg-white/25" style={{ width: `${(rest / amount) * 100}%` }} />}
        </div>
        {top.length ? (
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Spending by category">
            {top.map((c, i) => {
              const id = idFor(c._id);
              const on = id && category === id;
              return (
                <button
                  key={c._id}
                  type="button"
                  disabled={!id}
                  aria-pressed={Boolean(on)}
                  onClick={() => setCategory(on ? "" : id)}
                  className={cx("flex min-h-11 min-w-0 items-center gap-2 rounded-control px-2.5 text-left text-[13px] transition-colors", on ? "bg-white/20" : "hover:bg-white/10")}
                >
                  <span className={cx("size-2.5 shrink-0 rounded-full", splitColors[i])} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-rail-fg">{c._id}</span>
                  <b className="shrink-0 font-semibold tabular-nums">{Math.round((c.amount / amount) * 100)}%</b>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-[13px] text-rail-fg">Nothing spent yet.</p>
        )}
      </div>
    </section>
  );
}

function ExpensePeriodControl({ period, choosePeriod, range, apply, phone }) {
  const [draft, setDraft] = useState(range);
  return (
    <div className="flex flex-col gap-3">
      {phone ? (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]" role="group" aria-label="Expense period">
          {phonePeriods.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={period === item.key}
              className={cx(pill, "shrink-0")}
              onClick={() => {
                setDraft(range);
                choosePeriod(item.key);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : (
        <SegmentedTabs
          id="expense-period"
          label="Expense period"
          className="self-start"
          options={periods.map((p) => [p.key, p.label])}
          value={period}
          onChange={(key) => {
            setDraft(range);
            choosePeriod(key);
          }}
        />
      )}
      {period === "custom" && (
        <form
          className="flex flex-wrap items-end gap-2.5 rounded-card border border-line bg-surface p-3 animate-fade-in [&>label]:min-w-36 [&>label]:flex-1"
          onSubmit={(event) => {
            event.preventDefault();
            apply(draft);
          }}
        >
          <label className={fieldLabel}>
            From date
            <DateInput type="date" required value={draft.from} rangeStart={draft.from} rangeEnd={draft.to} max={draft.to} onChange={(event) => setDraft({ ...draft, from: event.target.value })} />
          </label>
          <label className={fieldLabel}>
            To date
            <DateInput type="date" required value={draft.to} rangeStart={draft.from} rangeEnd={draft.to} min={draft.from} onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
          </label>
          <button className={cx(btn("primary"), "max-sm:w-full")} type="submit">
            Apply
          </button>
        </form>
      )}
    </div>
  );
}

function ExpenseFilters({ phone, query, setQuery, category, setCategory, payment, setPayment, createdBy, setCreatedBy, categories, creators, filtersActive, clearFilters }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const count = [category, payment, createdBy].filter(Boolean).length;
  const selects = [
    <Select key="c" aria-label="Expense category" value={category} onChange={(event) => setCategory(event.target.value)}>
      <option value="">All categories</option>
      {categories.map((item) => (
        <option key={item._id} value={item._id}>
          {item.name}
        </option>
      ))}
    </Select>,
    <Select key="p" aria-label="Expense payment" value={payment} onChange={(event) => setPayment(event.target.value)}>
      <option value="">All payments</option>
      {paymentMethods.map((method) => (
        <option key={method} value={method}>
          {paymentLabel(method)}
        </option>
      ))}
    </Select>,
    <Select key="u" aria-label="Created by" value={createdBy} onChange={(event) => setCreatedBy(event.target.value)}>
      <option value="">Anyone</option>
      {creators.map((creator) => (
        <option key={creator._id} value={creator._id}>
          {creator.name || "Unknown user"}
        </option>
      ))}
    </Select>,
  ];
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <label className={cx(searchWrap, "min-w-[min(100%,220px)] flex-[2_1_260px]")}>
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          className={searchInput}
          aria-label="Search expenses"
          placeholder={phone ? "Search expenses" : "Search description, category, amount or person"}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {phone ? (
        <button
          className={cx("relative inline-flex size-11 items-center justify-center rounded-control border bg-surface text-fg", count ? "border-2 border-brand bg-brand-soft text-brand" : "border-line")}
          aria-label="Filters"
          onClick={() => setMobileOpen(true)}
        >
          <SlidersHorizontal size={17} />
          {count > 0 && <span className="absolute -right-1.5 -top-1.5 grid min-w-5.5 place-items-center rounded-full bg-brand px-1.5 text-[12px] font-bold leading-5.5 text-on-brand">{count}</span>}
        </button>
      ) : (
        <div className="flex flex-[1_1_420px] flex-wrap items-center gap-2.5 [&>*]:min-w-0 [&>*]:flex-1">{selects}</div>
      )}
      {filtersActive && !phone && (
        <button className={btn("dangerText")} onClick={clearFilters}>
          <X size={15} />
          Clear
        </button>
      )}
      {mobileOpen && (
        <Modal title="Filters" onClose={() => setMobileOpen(false)}>
          <div className={modalBody}>
            {[
              ["Category", selects[0]],
              ["Paid by", selects[1]],
              ["Added by", selects[2]],
            ].map(([text, control]) => (
              <div className={fieldLabel} key={text}>
                {text}
                {control}
              </div>
            ))}
          </div>
          <footer className={modalFooter}>
            {filtersActive && (
              <button className={btn("dangerText")} onClick={clearFilters}>
                Clear all
              </button>
            )}
            <button className={btn("primary")} onClick={() => setMobileOpen(false)}>
              Show expenses
            </button>
          </footer>
        </Modal>
      )}
    </div>
  );
}

function MoreButton({ expense, onMenu, menuFor }) {
  return (
    <button
      className={cx(moreBtn, "ml-auto shrink-0")}
      aria-label={`Open actions for ${expense.description}`}
      aria-haspopup="menu"
      aria-expanded={menuFor === expense._id}
      onClick={(event) => onMenu(expense, event)}
    >
      <MoreHorizontal size={20} />
    </button>
  );
}

function ExpenseTable({ items, onView, onMenu, menuFor }) {
  return (
    <div className={cx("expense-table-scroll", tableScroll)}>
      <table className={cx("expense-table", table)}>
        <thead>
          <tr>
            <th className={th}>Expense</th>
            <th className={th}>Category</th>
            <th className={th}>Paid by</th>
            <th className={cx(th, "max-xl:hidden")}>Added by</th>
            <th className={cx(th, "text-right")}>Amount</th>
            <th className={cx(th, "w-14")}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        {groupByDay(items).map((g) => (
          <tbody key={g.day}>
            <tr className="expense-day">
              <td colSpan={6} className="border-t border-line-soft bg-surface-2/70 px-4 py-2 text-[12px] font-semibold text-fg-2">
                <span className="flex justify-between">
                  <span>{g.day}</span>
                  <span className="tabular-nums">
                    {g.items.length} {g.items.length === 1 ? "entry" : "entries"} · {formatCurrency(g.total)}
                  </span>
                </span>
              </td>
            </tr>
            {g.items.map((expense) => (
              <tr key={expense._id} className={cx(tr, "expense-row cursor-pointer")} onClick={() => onView(expense)}>
                <td className={cx(td, "py-2")}>
                  <span className="flex items-center gap-3">
                    <CategoryTile name={expense.categoryName} size="sm" />
                    <span className="min-w-0">
                      <button
                        className="block max-w-72 truncate text-left font-semibold hover:underline"
                        onClick={(event) => {
                          event.stopPropagation();
                          onView(expense);
                        }}
                      >
                        {expense.description}
                      </button>
                      <small className="block max-w-72 truncate text-[12px] text-fg-2">
                        <span title="Time this entry was recorded">{recordedTime(expense.createdAt)}</span>
                        {expense.note && ` · ${expense.note}`}
                      </small>
                    </span>
                  </span>
                </td>
                <td className={td}>
                  <span className={badge("neutral")}>{expense.categoryName || "Other"}</span>
                </td>
                <td className={td}>
                  <PaymentBadge method={expense.paymentMethod} />
                </td>
                <td className={cx(td, "text-fg-2 max-xl:hidden")}>{expense.createdBy?.name || "Unknown"}</td>
                <td className={cx(td, "text-right font-semibold tabular-nums")}>{formatCurrency(expense.amount)}</td>
                <td className={cx(td, "py-1.5")}>
                  <MoreButton expense={expense} onMenu={onMenu} menuFor={menuFor} />
                </td>
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function ExpenseMobileList({ items, onView, onMenu, menuFor }) {
  return (
    <div aria-label="Expenses list" role="list">
      {groupByDay(items).map((g) => (
        <div key={g.day} role="presentation">
          <div className="flex items-center justify-between border-b border-line-soft bg-surface-2 px-4 py-2 text-[12px] font-semibold text-fg-2">
            <span>{g.day}</span>
            <span className="tabular-nums">{formatCurrency(g.total)}</span>
          </div>
          {g.items.map((expense) => (
            <div role="listitem" className="expense-mobile-card flex min-h-16 items-center gap-2 border-b border-line-soft py-2 pl-3.5 pr-1 last:border-b-0" key={expense._id}>
              <button className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onView(expense)}>
                <CategoryTile name={expense.categoryName} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold">{expense.description}</span>
                  <span className="block truncate text-[12px] text-fg-2">
                    {expense.categoryName || "Other"} · {paymentLabel(expense.paymentMethod)}
                  </span>
                </span>
                <strong className="shrink-0 text-[15px] tabular-nums">{formatCurrency(expense.amount)}</strong>
              </button>
              <MoreButton expense={expense} onMenu={onMenu} menuFor={menuFor} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function PaymentBadge({ method }) {
  return <span className={badge(paymentTone[method] || "neutral")}>{paymentLabel(method)}</span>;
}

function ExpensePagination({ data, page, setPage, limit, setLimit, phone }) {
  const total = data?.total || 0;
  const pages = Math.max(1, data?.pages || 1);
  const start = total ? (page - 1) * limit + 1 : 0;
  const end = Math.min(page * limit, total);
  const pageNumbers = [...new Set([1, page - 1, page, page + 1, pages])].filter((value) => value >= 1 && value <= pages).sort((a, b) => a - b);
  return (
    <footer className={pagerBar}>
      <span>
        {start}–{end} of {total} expenses
      </span>
      {!phone && (
        <label className="flex items-center gap-2 [&>*:last-child]:w-24">
          Rows per page
          <Select value={limit} onChange={(event) => setLimit(Number(event.target.value))}>
            {[10, 25, 50].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <button className={cx(pagerBtn, "gap-1")} disabled={page <= 1} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        {pageNumbers.map((item, index) => (
          <span className="inline-flex items-center gap-1.5" key={item}>
            {index > 0 && item - pageNumbers[index - 1] > 1 && <span>…</span>}
            <button className={pagerBtn} aria-current={page === item ? "page" : undefined} onClick={() => setPage(item)}>
              {item}
            </button>
          </span>
        ))}
        <button className={cx(pagerBtn, "gap-1")} disabled={page >= pages} onClick={() => setPage(page + 1)}>
          Next
        </button>
      </div>
    </footer>
  );
}

function ExpenseFormModal({
  initial,
  categories,
  reloadCategories,
  onClose,
  onSaved,
}) {
  const isEdit = Boolean(initial._id);
  const [form, setForm] = useState({
    categoryId: initial.categoryId || "",
    description: initial.description || "",
    amount: initial.amount || "",
    paymentMethod: initial.paymentMethod || "",
    expenseDate: initial.expenseDate || businessDate(),
    note: initial.note || "",
  });
  const [errors, setErrors] = useState({});
  const [pending, setPending] = useState(false);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [extraCategories, setExtraCategories] = useState([]);
  const choices = [
    ...categories,
    ...extraCategories.filter(
      (item) => !categories.some((category) => category._id === item._id),
    ),
  ];

  function update(key, value) {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
  }

  function validate() {
    const nextErrors = {};
    if (!Number(form.amount) || Number(form.amount) <= 0)
      nextErrors.amount = "Amount must be greater than 0.";
    if (!form.categoryId) nextErrors.categoryId = "Choose a category.";
    if (!form.description.trim())
      nextErrors.description = "Enter an expense description.";
    if (!form.paymentMethod)
      nextErrors.paymentMethod = "Choose a payment method.";
    if (!form.expenseDate) nextErrors.expenseDate = "Choose an expense date.";
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function submit(event) {
    event.preventDefault();
    if (!validate()) return;
    setPending(true);
    setErrors({});
    try {
      await api(initial._id ? `/expenses/${initial._id}` : "/expenses", {
        method: initial._id ? "PATCH" : "POST",
        body: {
          ...form,
          amount: Number(form.amount),
          note: form.note.trim(),
          description: form.description.trim(),
        },
      });
      toast.success(
        isEdit
          ? "Expense updated successfully."
          : "Expense added successfully.",
      );
      onSaved();
    } catch (e) {
      setErrors({ form: e.message });
      toast.error(e.message);
    } finally {
      setPending(false);
    }
  }

  const chip =
    "inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-4 text-[14px] font-semibold text-fg transition-colors hover:bg-surface-2 aria-pressed:border-2 aria-pressed:border-brand aria-pressed:bg-brand-soft aria-pressed:px-[15px] aria-pressed:text-brand";
  const errorText = (key) =>
    errors[key] && (
      <small className="text-[12px] font-normal text-danger" role="alert">
        {errors[key]}
      </small>
    );
  return (
    <>
      <Modal
        title={isEdit ? "Edit expense" : "Add expense"}
        onClose={pending ? () => {} : onClose}
      >
        <form onSubmit={submit} noValidate>
          <fieldset
            className={cx(modalBody, "m-0 gap-4 border-0")}
            disabled={pending}
          >
            <label className={fieldLabel}>
              Amount
              <span className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-display text-[24px] font-semibold text-fg-2">
                  ₹
                </span>
                <input
                  className={cx(
                    control,
                    "h-[60px] pl-10 font-display text-[28px] font-semibold tabular-nums",
                  )}
                  name="amount"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  max="1000000"
                  step="0.01"
                  placeholder="0"
                  autoFocus={!isEdit}
                  value={form.amount}
                  onChange={(event) => update("amount", event.target.value)}
                />
              </span>
              {errorText("amount")}
            </label>
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-2 text-[13px] font-semibold">
                Category
              </legend>
              <div className="flex flex-wrap gap-2">
                {choices
                  .filter((c) => c.active || c._id === form.categoryId)
                  .map((c) => (
                    <button
                      type="button"
                      key={c._id}
                      className={chip}
                      aria-pressed={form.categoryId === c._id}
                      onClick={() => update("categoryId", c._id)}
                    >
                      {c.name}
                    </button>
                  ))}
                <button
                  type="button"
                  className={cx(chip, "border-dashed text-brand-fg")}
                  onClick={() => setCategoryOpen(true)}
                >
                  <Plus size={16} className="-ml-1 mr-1" />
                  New category
                </button>
              </div>
              {errorText("categoryId")}
            </fieldset>
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-2 text-[13px] font-semibold">
                Paid by
              </legend>
              <div className="flex flex-wrap gap-2">
                {paymentMethods.map((method) => (
                  <button
                    type="button"
                    key={method}
                    className={chip}
                    aria-pressed={form.paymentMethod === method}
                    onClick={() => update("paymentMethod", method)}
                  >
                    {paymentLabel(method)}
                  </button>
                ))}
              </div>
              {errorText("paymentMethod")}
            </fieldset>
            <label className={fieldLabel}>
              What was it for?
              <input
                name="description"
                placeholder="e.g. Tender coconuts, 40 pcs"
                maxLength={200}
                value={form.description}
                onChange={(event) => update("description", event.target.value)}
              />
              {errorText("description")}
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className={fieldLabel}>
                Date
                <DateInput
                  name="expenseDate"
                  type="date"
                  value={form.expenseDate}
                  onChange={(event) =>
                    update("expenseDate", event.target.value)
                  }
                />
                {errorText("expenseDate")}
              </label>
              <label className={fieldLabel}>
                <span>
                  Note <span className="font-normal text-fg-2">(optional)</span>
                </span>
                <input
                  name="note"
                  placeholder="Bill number, supplier…"
                  maxLength={500}
                  value={form.note}
                  onChange={(event) => update("note", event.target.value)}
                />
              </label>
            </div>
            {isEdit && (
              <p className={hint}>
                Added by {initial.createdBy?.name || "unknown user"}.
              </p>
            )}
            {errors.form && <p className={alert("danger")}>{errors.form}</p>}
          </fieldset>
          <footer className={modalFooter}>
            <button
              type="button"
              className={btn("secondary")}
              disabled={pending}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className={cx(btn("primary"), "flex-[2]")}
              disabled={pending}
            >
              {pending ? "Saving…" : isEdit ? "Save changes" : "Save expense"}
            </button>
          </footer>
        </form>
      </Modal>
      {categoryOpen && (
        <ExpenseCategoryModal
          onClose={() => setCategoryOpen(false)}
          onCreated={(category) => {
            setExtraCategories((current) => [...current, category]);
            update("categoryId", category._id);
            reloadCategories();
            setCategoryOpen(false);
          }}
        />
      )}
    </>
  );
}

function ExpenseField({ label, error, children }) {
  return (
    <label className={fieldLabel}>
      <span>{label}</span>
      {children}
      {error && (
        <small className="text-xs font-normal text-danger">{error}</small>
      )}
    </label>
  );
}

function ExpenseCategoryModal({ onClose, onCreated }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const category = await api("/expense-categories", {
        method: "POST",
        body: { name, active: true },
      });
      toast.success("Expense category created");
      onCreated(category);
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal title="New expense category" onClose={pending ? () => {} : onClose}>
      <form onSubmit={submit}>
        <div className={modalBody}>
          <label className={fieldLabel}>
            <span>Category name</span>
            <input
              autoFocus
              required
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            {defaultCategories.map((category) => (
              <button
                type="button"
                className={pill}
                key={category}
                onClick={() => setName(category)}
              >
                {category}
              </button>
            ))}
          </div>
          {error && <p className={alert("danger")}>{error}</p>}
        </div>
        <footer className={modalFooter}>
          <button
            type="button"
            className={btn("secondary")}
            disabled={pending}
            onClick={onClose}
          >
            Cancel
          </button>
          <button className={btn("primary")} disabled={pending}>
            {pending ? "Creating..." : "Create"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function recordedTime(value) {
  return value
    ? new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).format(new Date(value))
    : "Not recorded";
}

// One expense in the drawer: amount and what it was for, the facts, and
// Edit / Add again / Delete.
function ExpenseDetails({ expense, canManage, onClose, onEdit, onAgain, onDelete }) {
  const timestamp = (value) =>
    value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value)) : "Not recorded";
  const fields = [
    ["Date", formatExpenseDate(expense.expenseDate)],
    ["Category", expense.categoryName || "Other"],
    ["Added by", expense.createdBy?.name || "Unknown"],
    ["Recorded", timestamp(expense.createdAt)],
    ["Last changed", timestamp(expense.updatedAt)],
  ];
  return (
    <Modal title="Expense details" drawer onClose={onClose}>
      <div className="flex min-h-full flex-col">
        <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
          <section className="flex flex-col gap-3 rounded-card bg-rail p-4 text-white">
            <div className="flex items-center gap-3">
              <CategoryTile name={expense.categoryName} />
              <span className="min-w-0">
                <span className="block text-[13px] text-rail-fg">{expense.categoryName || "Other"}</span>
                <b className="block text-[15px] font-semibold [overflow-wrap:anywhere]">{expense.description}</b>
              </span>
            </div>
            <strong className="figure text-[34px] font-bold leading-none tabular-nums">{formatCurrency(expense.amount)}</strong>
          </section>
          <div className="flex items-center gap-3 rounded-card border border-line px-4 py-3">
            <PayTile method={expense.paymentMethod === "Bank Transfer" ? "Other" : expense.paymentMethod} size="sm" />
            <span className="flex-1 text-[14px] text-fg-2">Paid by</span>
            <b className="text-[14px] font-semibold">{paymentLabel(expense.paymentMethod)}</b>
          </div>
          {expense.note && (
            <div className="rounded-card border border-line bg-surface-2 px-4 py-3">
              <span className="block text-[12px] font-semibold text-fg-2">Note</span>
              <p className="mt-0.5 whitespace-pre-wrap text-[14px] [overflow-wrap:anywhere]">{expense.note}</p>
            </div>
          )}
          <dl className="rounded-card border border-line bg-surface px-4 [&>div]:flex [&>div]:min-h-12 [&>div]:items-center [&>div]:justify-between [&>div]:gap-4 [&>div]:border-b [&>div]:border-line-soft [&>div]:py-2.5 [&>div:last-child]:border-0 [&>div]:text-[14px] [&_dt]:shrink-0 [&_dt]:text-fg-2 [&_dd]:m-0 [&_dd]:text-right [&_dd]:font-medium [&_dd]:[overflow-wrap:anywhere]">
            {fields.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <footer className="sticky bottom-0 flex flex-col gap-2 border-t border-line bg-surface px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:px-5">
          <div className="grid grid-cols-[1fr_auto] gap-2.5 [&>button]:min-h-12">
            {canManage ? (
              <button className={btn("primary")} onClick={() => onEdit(expense)}>
                <Pencil size={16} />
                Edit expense
              </button>
            ) : (
              <button className={btn("primary")} onClick={() => onAgain(expense)}>
                <Copy size={16} />
                Add again
              </button>
            )}
            {canManage ? (
              <button className={btn("secondary")} onClick={() => onAgain(expense)}>
                <Copy size={16} />
                Add again
              </button>
            ) : (
              <button className={btn("secondary")} onClick={onClose}>
                Close
              </button>
            )}
          </div>
          {canManage && (
            <button className={cx(btn("dangerText"), "self-center")} onClick={() => onDelete(expense)}>
              <Trash2 size={16} />
              Delete expense
            </button>
          )}
        </footer>
      </div>
    </Modal>
  );
}
