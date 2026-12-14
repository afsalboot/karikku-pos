"use client";
import { useState } from "react";
import Modal from "../modal";
import ProductImage from "../pos/product-image";
import { api, formatCurrency } from "@/lib/client";
import { toast } from "sonner";
import { ArrowRight, Trash2 } from "lucide-react";
import {
  alert,
  btn,
  control,
  cx,
  hint,
  modalBody,
  modalFooter,
  overline,
  pill,
  segment,
} from "@/components/ui/kit";

// Yes/no fields: each is a row of three tap targets, Keep | yes | no.
const toggles = [
  ["active", "Status", "Active", "Inactive"],
  ["available", "Availability", "Available", "Sold out"],
  ["special", "Special", "Special", "Regular"],
];
const isAvailable = (p) => p.available !== false;
const current = {
  active: (p) => p.active !== false,
  available: isAvailable,
  special: (p) => !!p.special,
};

// `selected` maps product id to the product as the list showed it, so the
// dialog can show each product's picture and its values before and after.
export default function ProductBulkDialog({
  action,
  selected,
  categories,
  onClose,
  onSaved,
}) {
  const [changes, setChanges] = useState({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const deleting = action === "delete";
  const products = Object.values(selected);
  const count = products.length;
  const activeCategories = categories.filter((c) => c.active);
  const categoryName = (id) =>
    categories.find((c) => c._id === id)?.name || "Unavailable";
  const set = (key, value) =>
    setChanges((now) => {
      const next = { ...now };
      if (value === undefined || value === "") delete next[key];
      else next[key] = key === "basePrice" ? Number(value) : value;
      return next;
    });
  const changed = Object.keys(changes).length;

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const result = await api("/products/bulk", {
        method: "PATCH",
        body: {
          action,
          ids: Object.keys(selected),
          ...(!deleting ? { changes } : {}),
        },
      });
      toast.success(
        `${result.count} products ${deleting ? "deleted" : "updated"}`,
      );
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }

  // One line per field that this update changes: "before → after".
  const diffs = (p) => {
    const lines = [];
    if (changes.categoryId && changes.categoryId !== (p.categoryId?._id || p.categoryId))
      lines.push([p.categoryId?.name || "No category", categoryName(changes.categoryId)]);
    if (changes.basePrice !== undefined && changes.basePrice !== p.basePrice)
      lines.push([formatCurrency(p.basePrice), formatCurrency(changes.basePrice)]);
    for (const [key, , yes, no] of toggles)
      if (changes[key] !== undefined && changes[key] !== current[key](p))
        lines.push([current[key](p) ? yes : no, changes[key] ? yes : no]);
    return lines;
  };

  const preview = (
    <section className="flex min-w-0 flex-col gap-2" aria-label="Selected products">
      <p className={overline}>
        {deleting ? "Products to delete" : changed ? "Before → after" : "Selected products"}
      </p>
      <ul className="flex max-h-[min(52dvh,420px)] flex-col divide-y divide-line-soft overflow-y-auto rounded-control border border-line bg-surface">
        {products.map((p) => {
          const lines = deleting ? [] : diffs(p);
          return (
            <li key={p._id} className="flex items-center gap-3 px-3 py-2.5">
              <span className="relative block size-10 shrink-0 overflow-hidden rounded-[10px] bg-surface-2">
                <ProductImage src={p.imageUrl} size={18} tint={p.name} />
              </span>
              <span className="min-w-0 flex-1">
                <strong className={cx("block truncate text-[14px] font-semibold", deleting && "line-through decoration-danger/60")}>
                  {p.name}
                </strong>
                {lines.length ? (
                  lines.map(([before, after]) => (
                    <span key={before + after} className="flex flex-wrap items-center gap-1 text-[12.5px]">
                      <span className="text-fg-3 line-through">{before}</span>
                      <ArrowRight size={12} className="text-fg-3" aria-label="to" />
                      <span className="font-semibold text-brand-fg">{after}</span>
                    </span>
                  ))
                ) : (
                  <span className="block truncate text-[12.5px] text-fg-2">
                    {[
                      formatCurrency(p.basePrice),
                      p.categoryId?.name,
                      isAvailable(p) ? "Available" : "Sold out",
                      changed && !deleting ? "No change" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <Modal
      title={`${deleting ? "Delete" : "Update"} ${count} ${count === 1 ? "product" : "products"}${deleting ? "?" : ""}`}
      alert={deleting}
      icon={deleting ? <Trash2 size={22} /> : undefined}
      className={deleting ? "" : "md:w-[min(900px,calc(100%-48px))]"}
      onClose={pending ? () => {} : onClose}
    >
      <form onSubmit={submit}>
        <fieldset className={cx(modalBody, "m-0 border-0")} disabled={pending}>
          <p className="text-[14px] text-fg-2">
            {deleting
              ? "Permanently remove these products from the catalog? Existing invoices keep their saved product details. This cannot be undone."
              : "Tap what to change. Anything left on Keep stays as it is."}
          </p>
          {deleting ? (
            preview
          ) : (
            <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,330px)] md:items-start">
              <div className="flex min-w-0 flex-col gap-5">
                <div role="group" aria-labelledby="bulk-category" className="flex flex-col gap-2">
                  <span id="bulk-category" className="text-[13px] font-semibold">Category</span>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={pill} aria-pressed={!changes.categoryId} onClick={() => set("categoryId")}>
                      Keep
                    </button>
                    {activeCategories.map((c) => (
                      <button
                        type="button"
                        key={c._id}
                        className={pill}
                        aria-pressed={changes.categoryId === c._id}
                        onClick={() => set("categoryId", c._id)}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex flex-col gap-2 text-[13px] font-semibold">
                  Base price (INR)
                  <input
                    className={control}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="1000000"
                    step="0.01"
                    placeholder="Keep current price"
                    value={changes.basePrice ?? ""}
                    onChange={(e) => set("basePrice", e.target.value)}
                  />
                  <small className={hint}>
                    Leave empty to keep each price. Sizes and add-ons keep their prices.
                  </small>
                </label>
                {toggles.map(([key, label, yes, no]) => (
                  <div key={key} role="group" aria-labelledby={`bulk-${key}`} className="flex flex-col gap-2">
                    <span id={`bulk-${key}`} className="text-[13px] font-semibold">{label}</span>
                    <div className="grid w-full grid-cols-3 gap-0.5 rounded-control bg-track p-0.5">
                      {[
                        [undefined, "Keep"],
                        [true, yes],
                        [false, no],
                      ].map(([value, text]) => (
                        <button
                          type="button"
                          key={text}
                          className={segment}
                          aria-pressed={changes[key] === value}
                          onClick={() => set(key, value)}
                        >
                          {text}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {preview}
            </div>
          )}
          {error && (
            <p className={alert("danger")} role="alert">
              {error}
            </p>
          )}
        </fieldset>
        <footer className={modalFooter}>
          {!deleting && (
            <span className="mr-auto text-[13px] text-fg-2 max-md:w-full" aria-live="polite">
              {changed
                ? `${changed} ${changed === 1 ? "change" : "changes"} to ${count} ${count === 1 ? "product" : "products"}`
                : "Nothing chosen yet"}
            </span>
          )}
          <button
            type="button"
            className={`${btn("secondary")} max-md:flex-1`}
            disabled={pending}
            onClick={onClose}
            autoFocus={deleting}
          >
            Cancel
          </button>
          <button
            className={`${btn(deleting ? "danger" : "primary")} max-md:flex-1`}
            disabled={pending || (!deleting && !changed)}
          >
            {pending ? "Saving..." : deleting ? "Delete" : "Apply changes"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
