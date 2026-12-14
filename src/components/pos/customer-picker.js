import { useId, useState } from "react";
import { useData, useDebounce } from "@/hooks/useData";
import { Phone, User } from "lucide-react";
import { control, cx, label as fieldLabel } from "@/components/ui/kit";
const initials = (name = "") => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
// Marks the typed digits inside a phone number (DESIGN.md 7: Search).
function Highlight({ text = "", query }) {
  const digits = query.replace(/\D/g, "");
  const at = digits ? text.replace(/\D/g, "").indexOf(digits) : -1;
  if (at < 0) return text;
  let seen = 0, start = -1, end = -1;
  [...text].forEach((char, i) => {
    if (!/\d/.test(char)) return;
    if (seen === at) start = i;
    if (seen === at + digits.length - 1) end = i + 1;
    seen += 1;
  });
  if (start < 0 || end < 0) return text;
  return <>{text.slice(0, start)}<mark className="rounded-[3px] bg-warning-soft text-inherit">{text.slice(start, end)}</mark>{text.slice(end)}</>;
}
export default function CustomerPicker({ customer, setCustomer, required = false, compact = false, error = "", autoFocusField = null }) {
  const [active, setActive] = useState(null);
  const [highlight, setHighlight] = useState(0);
  const listId = useId();
  const query = active ? customer[active].trim() : "";
  const debounced = useDebounce(query, 300);
  const searching = active && query.length >= 2;
  const result = useData(
    searching && debounced === query
      ? `/customers?lookup=true&q=${encodeURIComponent(debounced)}`
      : null,
  );
  const loading = searching && (debounced !== query || result.loading);
  const items = result.data?.items || [];
  function select(c) {
    setCustomer({ name: c.name, phone: c.phone, customerId: c._id, loyalty: c.loyalty });
    setActive(null);
    setHighlight(0);
  }
  function keydown(e) {
    if (!searching) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setActive(null);
    }
    if (items.length && ["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      setHighlight(
        (n) =>
          (n + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length,
      );
    }
    if (e.key === "Enter" && items.length) {
      e.preventDefault();
      select(items[Math.min(highlight, items.length - 1)]);
    }
  }
  return (
    <section
      className={cx("checkout-customer-picker", compact ? "cart-customer relative" : "space-y-3")}
      aria-label={compact ? "Customer" : undefined}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setActive(null);
      }}
    >
      {!compact && <div>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[14px] font-bold">Customer</h3>
          <span className="text-[12px] font-semibold text-fg-2">{required ? "Required" : "Walk-in if empty"}</span>
        </div>
        <p className="mt-0.5 text-[12px] text-fg-2">
          Type a phone number or name to find a saved customer.
        </p>
      </div>}
      <div className={compact ? "grid grid-cols-2 gap-2" : "grid gap-2.5"}>
        {(compact ? [
          ["phone", "Phone number", "Phone number", 30, Phone, "Phone"],
          ["name", "Customer name", "Name", 100, User, "Name"],
        ] : [
          ["phone", "Phone number", "98470 12345", 30, Phone],
          ["name", "Customer name", "Customer name", 100, User],
        ]).map(([field, label, placeholder, maxLength, Icon, short]) => (
          <label className={compact ? "flex min-w-0 flex-col" : cx(fieldLabel, "text-[12px] text-fg-2")} key={field}>
            {compact ? <span className="sr-only">{short}</span> : label}
            <span className="relative">
            <Icon size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-fg-2" aria-hidden="true" />
            <input
              aria-label={compact ? label : undefined}
              aria-invalid={Boolean(error) || undefined}
              className={cx(control, "min-h-11 pl-9", compact && "py-1 text-[16px] md:text-[14px]")}
              type={field === "phone" ? "tel" : "text"}
              inputMode={field === "phone" ? "tel" : undefined}
              autoComplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={Boolean(searching && active === field)}
              aria-controls={searching && active === field ? listId : undefined}
              aria-activedescendant={
                searching && active === field && items.length
                  ? `${listId}-${Math.min(highlight, items.length - 1)}`
                  : undefined
              }
              maxLength={maxLength}
              value={customer[field]}
              required={required || Boolean(
                customer[field === "name" ? "phone" : "name"].trim(),
              )}
              placeholder={placeholder}
              onFocus={() => {
                setActive(field);
                setHighlight(0);
              }}
              onChange={(e) => {
                // Typed edits may describe a different customer than the saved
                // selection, so do not show that customer's loyalty status.
                const { customerId: _customerId, loyalty: _loyalty, ...details } = customer;
                setCustomer({ ...details, [field]: e.target.value });
                setActive(field);
                setHighlight(0);
              }}
              onKeyDown={keydown}
              autoFocus={autoFocusField === field}
            />
            </span>
          </label>
        ))}
      </div>
      {compact && error && <p className="mt-1.5 text-[12px] font-medium text-danger-ink" role="alert">{error}</p>}
      {searching && (
        <div className={cx(compact && "absolute inset-x-0 top-full z-30 mt-1")}><div className="checkout-customer-suggestions overflow-hidden rounded-[14px] border border-line bg-surface p-1 shadow-pop animate-fade-in [&>p]:px-2 [&>p]:pb-1 [&>p]:pt-1.5 [&>p]:text-[12px] [&>p]:text-fg-2 [&>small]:block [&>small]:px-2 [&>small]:pb-1 [&>small]:pt-1.5 [&>small]:text-[12px] [&>small]:text-fg-2">
          <div
            id={listId}
            role="listbox"
            aria-label="Existing customers"
            aria-busy={Boolean(loading)}
            className="max-h-56 overflow-y-auto empty:hidden"
          >
            {!loading &&
              items.map((c, i) => (
                <button
                  type="button"
                  role="option"
                  aria-selected={i === highlight}
                  id={`${listId}-${i}`}
                  tabIndex={-1}
                  key={c._id}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => select(c)}
                  onMouseEnter={() => setHighlight(i)}
                  className="flex min-h-13 w-full items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left aria-selected:bg-brand-soft"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-[12px] font-bold text-brand-ink" aria-hidden="true">{initials(c.name)}</span>
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-[14px] font-bold">{c.name}</strong>
                    <span className="block truncate text-[12px] text-fg-2"><Highlight text={c.phone} query={active === "phone" ? query : ""} /></span>
                  </span>
                  <span className="shrink-0 text-[13px] font-bold text-brand-fg" aria-hidden="true">Use</span>
                </button>
              ))}
          </div>
          {loading ? (
            <p role="status">Finding customers…</p>
          ) : result.error ? (
            <p role="status">
              Could not load suggestions. You can still enter customer details.
            </p>
          ) : !items.length ? (
            <p role="status">
              New customer? Type the name too, it is saved with the sale.
            </p>
          ) : (
            <small>Select a customer to fill both fields.</small>
          )}
        </div></div>
      )}
    </section>
  );
}
