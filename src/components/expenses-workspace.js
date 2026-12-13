"use client";
import DateInput from "@/components/ui/date-input";
import Select from "@/components/ui/select";

import { useEffect, useRef, useState } from "react";
import {
  Eye,
  Funnel,
  MoreHorizontal,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  WalletCards,
  X,
} from "lucide-react";
import { format, startOfMonth, startOfWeek, subDays } from "date-fns";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { useAuth } from "@/components/layout/app-shell";
import Modal from "@/components/modal";
import {
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  PageHeading,
} from "@/components/ui/shared";
import { usePhone, useDelayed } from "@/components/ui/use-media";
import { useData, useDebounce } from "@/hooks/useData";
import { api, formatCurrency } from "@/lib/client";
import { businessDate } from "@/lib/dates";
import {
  ExpenseInsights,
  ExpenseSkeleton,
  useExpenseRecords,
} from "@/components/expense-insights";
import { filterExpenses, summarizeExpenses } from "@/lib/expense-insights";
import {
  alert,
  badge,
  btn,
  control,
  cx,
  hint,
  iconBtn,
  label as fieldLabel,
  menuItem,
  modalBody,
  modalFooter,
  pageStack,
  pagerBar,
  pagerBtn,
  panel,
  paymentTone,
  pill,
  searchInput,
  searchWrap,
  segment,
  segmented,
  skeleton,
  statCard,
  statGrid,
  statLabel,
  statNote,
  statValue,
  table,
  tableScroll,
  td,
  th,
  tr,
} from "@/components/ui/kit";

const paymentMethods = ["Cash", "UPI", "Card", "Bank Transfer"];
const defaultCategories = [
  "Purchase",
  "Utilities",
  "Salary",
  "Transport",
  "Maintenance",
  "Rent",
  "Marketing",
  "Other",
];
const periods = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "week", label: "This week" },
  { key: "month", label: "This month" },
  { key: "custom", label: "Custom" },
];
// Phone chips lead with the default period so it is never scrolled away (PhExpenses).
const phonePeriods = ["month", "week", "today", "yesterday", "custom"].map((key) => periods.find((p) => p.key === key));

function blankExpense() {
  return {
    categoryId: "",
    description: "",
    amount: "",
    paymentMethod: "",
    expenseDate: businessDate(),
    note: "",
  };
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
  return {
    from: format(from, "yyyy-MM-dd"),
    to: format(to, "yyyy-MM-dd"),
  };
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
  const [editor, setEditor] = useState(() =>
    initialAdd ? blankExpense() : null,
  );
  const [deleting, setDeleting] = useState(null);
  const [pending, setPending] = useState(false);
  const phone = usePhone();
  const q = useDebounce(query);
  const records = useExpenseRecords(range);
  const filters = { q, category, payment, createdBy };
  const matching = filterExpenses(records.items, filters);
  const currentPage = Math.min(
    page,
    Math.max(1, Math.ceil(matching.length / limit)),
  );
  const creators = [
    ...new Map(
      records.items.map((item) => [
        item.createdBy?.userId,
        { _id: item.createdBy?.userId, name: item.createdBy?.name },
      ]),
    ).values(),
  ].filter((item) => item._id);
  const result = {
    ...records,
    data:
      records.loading || records.error
        ? null
        : {
            items: matching.slice(
              (currentPage - 1) * limit,
              currentPage * limit,
            ),
            total: matching.length,
            pages: Math.ceil(matching.length / limit),
            summary: summarizeExpenses(matching),
            creators,
          },
  };
  const categories = useData("/expense-categories");
  const slow = useDelayed(result.loading);
  const filtersActive = Boolean(query || category || payment || createdBy);
  function editExpense(expense) {
    setViewing(null);
    setEditor({
      ...expense,
      expenseDate: businessDate(new Date(expense.expenseDate)),
    });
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
  const periodLabel =
    periods.find((p) => p.key === period)?.label || "Selected dates";
  const periodControl = (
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
  );
  return (
    <>
      <div className={pageStack}>
        <PageHeading title="Expenses" description={rangeLabel(range)}>
          {!phone && periodControl}
          <button
            className={btn("primary")}
            onClick={() => setEditor(blankExpense())}
          >
            <Plus size={18} />
            {phone ? "Add" : "Add expense"}
          </button>
        </PageHeading>
        {phone && periodControl}
        {result.loading
          ? slow && <ExpenseSkeleton />
          : !result.error && (
              <>
                {phone ? (
                  <ExpensePhoneSummary
                    summary={result.data?.summary}
                    label={periodLabel}
                  />
                ) : (
                  <ExpenseSummaryCards summary={result.data?.summary} />
                )}
              </>
            )}
        <section className={cx(panel, "flex flex-col gap-3")}>
          <h2 className="sr-only">Expense Records</h2>
          <ExpenseFilters
            phone={phone}
            query={query}
            setQuery={(value) => {
              setQuery(value);
              setPage(1);
            }}
            category={category}
            setCategory={(value) => {
              setCategory(value);
              setPage(1);
            }}
            payment={payment}
            setPayment={(value) => {
              setPayment(value);
              setPage(1);
            }}
            createdBy={createdBy}
            setCreatedBy={(value) => {
              setCreatedBy(value);
              setPage(1);
            }}
            categories={categories.data || []}
            creators={result.data?.creators || []}
            filtersActive={filtersActive}
            clearFilters={clearFilters}
          />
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
                  aria-label="Loading expenses"
                >
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div key={i} className={cx(skeleton, "h-12")} />
                  ))}
                </div>
              ) : (
                <div
                  className="h-40"
                  role="status"
                  aria-label="Loading expenses"
                />
              )
            ) : result.data?.items.length ? (
              phone ? (
                <ExpenseMobileList
                  items={result.data.items}
                  canManage={canManage}
                  onView={setViewing}
                  onEdit={editExpense}
                  onDelete={setDeleting}
                />
              ) : (
                <ExpenseTable
                  items={result.data.items}
                  canManage={canManage}
                  onView={setViewing}
                  onEdit={editExpense}
                  onDelete={setDeleting}
                />
              )
            ) : (
              <EmptyState
                icon={WalletCards}
                message={
                  filtersActive
                    ? "No matching expenses"
                    : "No expenses recorded"
                }
                description={
                  filtersActive
                    ? "Try changing or clearing your filters."
                    : "Expenses for these dates appear here."
                }
              >
                {filtersActive ? (
                  <button className={btn("secondary")} onClick={clearFilters}>
                    Clear filters
                  </button>
                ) : (
                  <button
                    className={btn("primary")}
                    onClick={() => setEditor(blankExpense())}
                  >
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
        {!phone && !result.loading && !result.error && (
          <ExpenseInsights
            items={matching}
            previous={records.previous}
            filters={filters}
            range={range}
          />
        )}
      </div>

      {viewing && (
        <ExpenseDetails
          expense={viewing}
          canManage={canManage}
          onClose={() => setViewing(null)}
          onEdit={editExpense}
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
  if (format(from, "MMM yyyy") === format(to, "MMM yyyy"))
    return `${format(from, "d")}–${format(to, "d MMM yyyy")}`;
  return `${format(from, "d MMM")} – ${format(to, "d MMM yyyy")}`;
}

function shortAmount(value) {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}

function ExpensePhoneSummary({ summary, label }) {
  const pay = (m) => summary?.payments?.find((p) => p._id === m)?.amount || 0;
  const parts = [
    `${summary?.transactions || 0} ${summary?.transactions === 1 ? "entry" : "entries"}`,
  ];
  if (pay("Cash")) parts.push(`Cash ${shortAmount(pay("Cash"))}`);
  if (pay("UPI")) parts.push(`UPI ${shortAmount(pay("UPI"))}`);
  return (
    <section
      className="flex flex-col gap-1 rounded-[18px] bg-rail p-4 text-white"
      aria-label="Expense summary"
    >
      <span className="text-[13px] text-rail-fg">
        Spent {label.toLowerCase()}
      </span>
      <strong className="expense-summary-card font-display text-[32px] font-bold leading-tight tabular-nums">
        {formatCurrency(summary?.amount || 0)}
      </strong>
      <span className="expense-summary-card text-[12px] text-rail-fg">
        {parts.join(" · ")}
      </span>
    </section>
  );
}

function ExpenseSummaryCards({ summary }) {
  const cash = summary?.payments?.find((p) => p._id === "Cash")?.amount || 0;
  const cards = [
    { label: "Total spent", value: formatCurrency(summary?.amount || 0) },
    {
      label: "Entries",
      value: summary?.transactions || 0,
      meta: summary?.transactions
        ? `Average ${formatCurrency(summary.average)}`
        : "",
    },
    {
      label: "Biggest",
      value: summary?.topCategory?._id || "—",
      meta: summary?.topCategory
        ? `${formatCurrency(summary.topCategory.amount)} · ${Math.round((summary.topCategory.amount / summary.amount) * 100)}%`
        : "No spending yet",
    },
    { label: "Paid in cash", value: formatCurrency(cash) },
  ];
  return (
    <div className={statGrid}>
      {cards.map((card) => (
        <ExpenseSummaryCard key={card.label} {...card} />
      ))}
    </div>
  );
}

function ExpenseSummaryCard({ label, value, meta }) {
  return (
    <article className={cx("expense-summary-card", statCard)}>
      <span className={statLabel}>{label}</span>
      <strong className={cx(statValue, "truncate")}>{value}</strong>
      {meta && <small className={statNote}>{meta}</small>}
    </article>
  );
}

function ExpensePeriodControl({ period, choosePeriod, range, apply, phone }) {
  const [draft, setDraft] = useState(range);
  return (
    <div className={cx("flex flex-col gap-3", phone && "-mb-2")}>
      {phone ? (
        <div
          className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]"
          role="group"
          aria-label="Expense period"
        >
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
        <div className={segmented} role="group" aria-label="Expense period">
          {periods.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={period === item.key}
              className={segment}
              onClick={() => {
                setDraft(range);
                choosePeriod(item.key);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      {period === "custom" && (
        <form
          className="flex flex-wrap items-end gap-2.5 [&>label]:min-w-36 [&>label]:flex-1"
          onSubmit={(event) => {
            event.preventDefault();
            apply(draft);
          }}
        >
          <label className={fieldLabel}>
            From date
            <DateInput
              type="date"
              required
              value={draft.from}
              rangeStart={draft.from}
              rangeEnd={draft.to}
              max={draft.to}
              onChange={(event) =>
                setDraft({ ...draft, from: event.target.value })
              }
            />
          </label>
          <label className={fieldLabel}>
            To date
            <DateInput
              type="date"
              required
              value={draft.to}
              rangeStart={draft.from}
              rangeEnd={draft.to}
              min={draft.from}
              onChange={(event) =>
                setDraft({ ...draft, to: event.target.value })
              }
            />
          </label>
          <button className={btn("primary")} type="submit">
            Apply
          </button>
        </form>
      )}
    </div>
  );
}

function ExpenseFilters({
  phone,
  query,
  setQuery,
  category,
  setCategory,
  payment,
  setPayment,
  createdBy,
  setCreatedBy,
  categories,
  creators,
  filtersActive,
  clearFilters,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const count = [category, payment, createdBy].filter(Boolean).length;
  const selects = [
    <Select
      key="c"
      aria-label="Expense category"
      value={category}
      onChange={(event) => setCategory(event.target.value)}
    >
      <option value="">All categories</option>
      {categories.map((item) => (
        <option key={item._id} value={item._id}>
          {item.name}
        </option>
      ))}
    </Select>,
    <Select
      key="p"
      aria-label="Expense payment"
      value={payment}
      onChange={(event) => setPayment(event.target.value)}
    >
      <option value="">All payments</option>
      {paymentMethods.map((method) => (
        <option key={method} value={method}>
          {paymentLabel(method)}
        </option>
      ))}
    </Select>,
    <Select
      key="u"
      aria-label="Created by"
      value={createdBy}
      onChange={(event) => setCreatedBy(event.target.value)}
    >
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
      <label
        className={cx(searchWrap, "min-w-[min(100%,220px)] flex-[2_1_260px]")}
      >
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          className={searchInput}
          aria-label="Search expenses"
          placeholder={
            phone
              ? "Search expenses"
              : "Search description, category, amount or person"
          }
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {phone ? (
        <button
          className={cx(
            "relative inline-flex size-11 items-center justify-center rounded-control border bg-surface text-fg",
            count
              ? "border-2 border-brand bg-brand-soft text-brand"
              : "border-line",
          )}
          aria-label="Filters"
          onClick={() => setMobileOpen(true)}
        >
          <Funnel size={17} />
          {count > 0 && (
            <span className="absolute -right-1.5 -top-1.5 grid min-w-5.5 place-items-center rounded-full bg-brand px-1.5 text-[12px] font-bold leading-5.5 text-on-brand">
              {count}
            </span>
          )}
        </button>
      ) : (
        <div className="flex flex-[1_1_420px] flex-wrap items-center gap-2.5 [&>*]:min-w-0 [&>*]:flex-1">
          {selects}
        </div>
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
              ["Payment", selects[1]],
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
            <button
              className={btn("primary")}
              onClick={() => setMobileOpen(false)}
            >
              Show expenses
            </button>
          </footer>
        </Modal>
      )}
    </div>
  );
}

function ExpenseTable({ items, canManage, onEdit, onDelete, onView }) {
  return (
    <div className={cx("expense-table-scroll", tableScroll)}>
      <table className={cx("expense-table", table)}>
        <thead>
          <tr>
            <th className={th}>Date</th>
            <th className={th}>Description</th>
            <th className={th}>Category</th>
            <th className={th}>Payment</th>
            <th className={cx(th, "max-xl:hidden")}>Added by</th>
            <th className={cx(th, "text-right")}>Amount</th>
            <th className={cx(th, "w-14")}>
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((expense) => (
            <tr
              key={expense._id}
              className={cx(tr, "cursor-pointer")}
              onClick={() => onView(expense)}
            >
              <td className={cx(td, "whitespace-nowrap text-fg-2")}>
                {format(new Date(expense.expenseDate), "d MMM")}
                <small
                  className="block text-[12px] text-fg-3"
                  title="Time this entry was recorded"
                >
                  {recordedTime(expense.createdAt)}
                </small>
              </td>
              <td className={td}>
                <button
                  className="max-w-72 truncate text-left font-semibold hover:underline"
                  onClick={(event) => {
                    event.stopPropagation();
                    onView(expense);
                  }}
                >
                  {expense.description}
                </button>
                {expense.note && (
                  <small className="block max-w-72 truncate text-[12px] text-fg-2">
                    {expense.note}
                  </small>
                )}
              </td>
              <td className={td}>
                <ExpenseCategoryBadge category={expense.categoryName} />
              </td>
              <td className={td}>
                <PaymentBadge method={expense.paymentMethod} />
              </td>
              <td className={cx(td, "text-fg-2 max-xl:hidden")}>
                {expense.createdBy?.name || "Unknown"}
              </td>
              <td className={cx(td, "text-right font-semibold tabular-nums")}>
                {formatCurrency(expense.amount)}
              </td>
              <td className={cx(td, "py-1.5")}>
                <ExpenseActionMenu
                  expense={expense}
                  canManage={canManage}
                  onView={onView}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const payTile = {
  info: "bg-info-soft text-info",
  warning: "bg-warning-soft text-warning",
  neutral: "bg-surface-3 text-neutral-ink",
};

function ExpenseMobileList({ items, canManage, onEdit, onDelete, onView }) {
  return (
    <ul className="divide-y divide-line-soft" aria-label="Expenses list">
      {items.map((expense) => (
        <li
          className="expense-mobile-card flex min-h-16 items-center gap-3 py-2 pl-3.5 pr-1.5"
          key={expense._id}
        >
          <button
            className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left"
            onClick={() => onView(expense)}
          >
            <span
              className={cx(
                "grid size-10 shrink-0 place-items-center rounded-control",
                payTile[paymentTone[expense.paymentMethod] || "neutral"],
              )}
              aria-hidden="true"
            >
              <Receipt size={19} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold">
                {expense.description}
              </span>
              <span className="block truncate text-[12px] text-fg-2">
                {format(new Date(expense.expenseDate), "d MMM")} ·{" "}
                {expense.categoryName || "Other"}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1">
              <strong className="text-[15px] tabular-nums">
                {formatCurrency(expense.amount)}
              </strong>
              <PaymentBadge method={expense.paymentMethod} />
            </span>
          </button>
          <ExpenseActionMenu
            expense={expense}
            canManage={canManage}
            onView={onView}
            onEdit={onEdit}
            onDelete={onDelete}
          />
        </li>
      ))}
    </ul>
  );
}

function ExpenseActionMenu({ expense, canManage, onView, onEdit, onDelete }) {
  const [position, setPosition] = useState(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!position) return;
    function close(event) {
      if (
        buttonRef.current?.contains(event.target) ||
        event.target.closest?.(".expense-action-menu")
      )
        return;
      setPosition(null);
    }
    function escape(event) {
      if (event.key === "Escape") {
        setPosition(null);
        buttonRef.current?.focus();
      }
    }
    function moved() {
      setPosition(null);
    }
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", escape);
    window.addEventListener("resize", moved);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", escape);
      window.removeEventListener("resize", moved);
    };
  }, [position]);

  function toggle() {
    if (position) {
      setPosition(null);
      return;
    }
    const rect = buttonRef.current.getBoundingClientRect();
    setPosition({
      top: Math.max(12, Math.min(rect.bottom + 6, window.innerHeight - 155)),
      left: Math.max(12, rect.right - 190),
    });
  }

  return (
    <>
      <button
        ref={buttonRef}
        className={cx(iconBtn, "ml-auto shrink-0")}
        aria-label={`Open actions for ${expense.description}`}
        aria-haspopup="menu"
        aria-expanded={Boolean(position)}
        onClick={(event) => {
          event.stopPropagation();
          toggle();
        }}
      >
        <MoreHorizontal size={20} />
      </button>
      {position &&
        createPortal(
          <div
            className="expense-action-menu fixed z-[100] flex w-[190px] flex-col rounded-xl border border-line bg-surface p-1.5 shadow-float animate-fade-in"
            role="menu"
            ref={(node) =>
              node?.querySelector("button")?.focus({ preventScroll: true })
            }
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              const buttons = [
                ...event.currentTarget.querySelectorAll("button"),
              ];
              const index = buttons.indexOf(document.activeElement);
              if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
                event.preventDefault();
                buttons[
                  event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? buttons.length - 1
                      : (index +
                          (event.key === "ArrowDown" ? 1 : -1) +
                          buttons.length) %
                        buttons.length
                ]?.focus();
              }
              if (event.key === "Escape" || event.key === "Tab") {
                setPosition(null);
                buttonRef.current?.focus();
              }
            }}
            style={{ top: position.top, left: position.left }}
          >
            <button
              role="menuitem"
              className={menuItem}
              onClick={() => {
                setPosition(null);
                onView(expense);
              }}
            >
              <Eye size={15} />
              View details
            </button>
            {canManage && (
              <>
                <button
                  role="menuitem"
                  className={menuItem}
                  onClick={() => {
                    setPosition(null);
                    onEdit(expense);
                  }}
                >
                  <Pencil size={15} />
                  Edit expense
                </button>
                <button
                  role="menuitem"
                  className={cx(menuItem, "text-danger")}
                  onClick={() => {
                    setPosition(null);
                    onDelete(expense);
                  }}
                >
                  <Trash2 size={15} />
                  Delete expense
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

function ExpenseCategoryBadge({ category }) {
  return <span className={badge("neutral")}>{category || "Other"}</span>;
}

function PaymentBadge({ method }) {
  return (
    <span className={badge(paymentTone[method] || "neutral")}>
      {paymentLabel(method)}
    </span>
  );
}

function ExpensePagination({ data, page, setPage, limit, setLimit, phone }) {
  const total = data?.total || 0;
  const pages = Math.max(1, data?.pages || 1);
  const start = total ? (page - 1) * limit + 1 : 0;
  const end = Math.min(page * limit, total);
  const pageNumbers = [...new Set([1, page - 1, page, page + 1, pages])]
    .filter((value) => value >= 1 && value <= pages)
    .sort((a, b) => a - b);

  return (
    <footer className={pagerBar}>
      <span>
        Showing {start}–{end} of {total} expenses
      </span>
      {!phone && (
        <label className="flex items-center gap-2 [&>*:last-child]:w-24">
          Rows per page
          <Select
            value={limit}
            onChange={(event) => setLimit(Number(event.target.value))}
          >
            {[10, 25, 50].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </label>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          className={cx(pagerBtn, "gap-1")}
          disabled={page <= 1}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </button>
        {pageNumbers.map((item, index) => (
          <span className="inline-flex items-center gap-1.5" key={item}>
            {index > 0 && item - pageNumbers[index - 1] > 1 && <span>…</span>}
            <button
              key={item}
              className={pagerBtn}
              aria-current={page === item ? "page" : undefined}
              onClick={() => setPage(item)}
            >
              {item}
            </button>
          </span>
        ))}
        <button
          className={cx(pagerBtn, "gap-1")}
          disabled={page >= pages}
          onClick={() => setPage(page + 1)}
        >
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
    ? new Intl.DateTimeFormat("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      }).format(new Date(value))
    : "Not recorded";
}

function ExpenseDetails({ expense, canManage, onClose, onEdit, onDelete }) {
  const timestamp = (value) =>
    value
      ? new Intl.DateTimeFormat("en-IN", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Kolkata",
        }).format(new Date(value))
      : "Not recorded";
  const fields = [
    ["Paid by", paymentLabel(expense.paymentMethod)],
    ["Date", formatExpenseDate(expense.expenseDate)],
    ["Added by", expense.createdBy?.name || "Unknown"],
    ["Note", expense.note || "No note"],
    ["Recorded", timestamp(expense.createdAt)],
    ["Last updated", timestamp(expense.updatedAt)],
  ];
  return (
    <Modal title="Expense Details" drawer onClose={onClose}>
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <section className="flex flex-col gap-1 rounded-[18px] bg-rail p-4 text-white">
          <span className="text-[13px] text-rail-fg">
            {expense.categoryName || "Other"}
          </span>
          <strong className="font-display text-[32px] font-bold leading-tight tabular-nums">
            {formatCurrency(expense.amount)}
          </strong>
          <span className="text-[14px]">{expense.description}</span>
        </section>
        <dl className="rounded-card border border-line bg-surface px-4 [&>div]:flex [&>div]:min-h-12 [&>div]:items-center [&>div]:justify-between [&>div]:gap-4 [&>div]:border-b [&>div]:border-line-soft [&>div]:py-2.5 [&>div:last-child]:border-0 [&>div]:text-[14px] [&_dt]:shrink-0 [&_dt]:text-fg-2 [&_dd]:m-0 [&_dd]:text-right [&_dd]:font-medium [&_dd]:[overflow-wrap:anywhere]">
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {canManage && (
        <footer className={modalFooter}>
          <button
            className={btn("dangerText")}
            onClick={() => onDelete(expense)}
          >
            <Trash2 size={16} />
            Delete expense
          </button>
          <button className={btn("primary")} onClick={() => onEdit(expense)}>
            <Pencil size={16} />
            Edit expense
          </button>
        </footer>
      )}
    </Modal>
  );
}
