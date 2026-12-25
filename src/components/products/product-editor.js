"use client";
import Select from "@/components/ui/select";
import { useState } from "react";
import { Eye, IndianRupee, Layers, Package, Plus, Tag, Trash2 } from "lucide-react";
import DateInput from "@/components/ui/date-input";
import SegmentedTabs from "@/components/ui/segmented-tabs";
import { productPrice } from "@/lib/calculations";
import { businessDate } from "@/lib/dates";
import { formatCurrency } from "@/lib/client";
import { toast } from "sonner";
import Modal from "../modal";
import ProductImageInput from "../product-image-input";
import ComboEditor from "./combo-editor";
import LabelPicker from "./label-picker";
import { api } from "@/lib/client";
import {
  alert,
  btn,
  cx,
  iconBtn,
  label as fieldLabel,
  modalBody,
  modalFooter,
  switchInput,
  textBtn,
} from "@/components/ui/kit";
import { usePhone } from "@/components/ui/use-media";

// One row of the grouped switch card (PhoneProductForm).
const toggleRow =
  "flex min-h-14 cursor-pointer items-center justify-between gap-4 px-4 py-2.5 [&>span]:flex [&>span]:flex-col [&>span]:gap-0.5 [&>span>strong]:text-[15px] [&>span>strong]:font-semibold [&>span>strong]:text-fg [&>span>small]:text-[13px] [&>span>small]:text-fg-2";
const toggleCard =
  "divide-y divide-line-soft rounded-card border border-line bg-surface";
// A titled group of the form: an icon tile, a title and a one-line hint.
function Section({ icon: Icon, title, hint, children, className = "" }) {
  return (
    <section className={cx("flex flex-col gap-3.5", className)}>
      <header className="flex items-center gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand" aria-hidden="true">
          <Icon size={16} />
        </span>
        <span className="flex min-w-0 flex-col">
          <h3 className="text-[15px] font-semibold leading-tight text-fg">{title}</h3>
          {hint && <small className="text-[12.5px] leading-snug text-fg-2">{hint}</small>}
        </span>
      </header>
      {children}
    </section>
  );
}
// A money input with ₹ inside it on the left.
function Rupees({ className = "", ...props }) {
  return (
    <span className={cx("relative block", className)}>
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[15px] font-semibold text-fg-3" aria-hidden="true">₹</span>
      <input type="number" inputMode="decimal" min="0" max="1000000" step="0.01" placeholder="0.00" {...props} className="w-full pl-8 tabular-nums" />
    </span>
  );
}
// An empty cost means "not known", which is not the same as free.
const costValue = (value) => (value === "" || value == null ? null : Number(value));
function CostHint({ price, cost }) {
  if (cost === "" || cost == null || !(Number(price) > 0)) return null;
  const left = Number(price) - Number(cost);
  return (
    <small className={cx("text-[12.5px] font-normal", left < 0 ? "text-danger-ink" : "text-fg-2")}>
      {left < 0 ? `Costs ${formatCurrency(-left)} more than the price` : `Leaves ${formatCurrency(left)} · ${Math.round((left / Number(price)) * 100)}% margin`}
    </small>
  );
}
export default function ProductEditor({
  initial,
  categories,
  categoryError,
  reloadCategories,
  onClose,
  onSaved,
}) {
  const [form, setForm] = useState(initial);
  const phone = usePhone();
  const [imageFile, setImageFile] = useState(null);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [newCategories, setNewCategories] = useState([]);
  const [pending, setPending] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [categoryErrorMessage, setCategoryErrorMessage] = useState("");
  const set = (key, value) =>
    setForm((current) => ({ ...current, [key]: value }));
  const options = [
    ...categories,
    ...newCategories.filter(
      (c) => !categories.some((item) => item._id === c._id),
    ),
  ];
  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    const clean = (key) =>
      form[key].map((item) => ({
        ...(item._id ? { _id: item._id } : {}),
        name: item.name,
        price: Number(item.price),
        cost: costValue(item.cost),
      }));
    const payload = {
      name: form.name,
      imageUrl: form.imageUrl || "",
      categoryId: form.categoryId,
      basePrice: Number(form.basePrice),
      costPrice: costValue(form.costPrice),
      active: form.active,
      available: form.available !== false,
      special: form.special === true,
      labels: form.labels || [],
      combo: form.combo?.map(({ productId, variantId, quantity }) => ({ productId, variantId: variantId || null, quantity: Number(quantity) })) || null,
      variantsEnabled: form.variantsEnabled,
      addonsEnabled: form.addonsEnabled,
      variants: form.variantsEnabled ? clean("variants") : [],
      addons: form.addonsEnabled ? clean("addons") : [],
      discount: form.discount
        ? {
            type: form.discount.type,
            value: Number(form.discount.value),
            endsOn: form.discount.endsOn || null,
          }
        : null,
    };
    try {
      if (imageFile) {
        const data = new FormData();
        data.set("file", imageFile);
        const response = await fetch("/api/uploads/product-image", {
          method: "POST",
          body: data,
        });
        const result = await response.json();
        if (!response.ok)
          throw new Error(
            result.message || "Image upload failed. Please try again.",
          );
        payload.imageUrl = result.data.url;
        set("imageUrl", result.data.url);
        setImageFile(null);
      }
      await api(initial._id ? `/products/${initial._id}` : "/products", {
        method: initial._id ? "PATCH" : "POST",
        body: payload,
      });
      toast.success(initial._id ? "Product updated" : "Product created");
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }
  async function createCategory(event) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setCategoryErrorMessage("");
    try {
      const category = await api("/categories", {
        method: "POST",
        body: { name: categoryName, active: true },
      });
      setNewCategories((items) => [...items, category]);
      set("categoryId", category._id);
      reloadCategories();
      setCategoryOpen(false);
      toast.success("Category created");
    } catch (e) {
      setCategoryErrorMessage(e.message);
    } finally {
      setCreating(false);
    }
  }
  return (
    <>
      <Modal
        title={initial._id ? "Edit product" : "New product"}
        fullscreen={phone}
        onClose={pending ? () => {} : onClose}
      >
        <form onSubmit={submit}>
          <fieldset
            disabled={pending}
            className={cx(modalBody, "m-0 border-0")}
          >
            <Section icon={Package} title="Basics" hint="What the cashier sees on the New sale screen">
              <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start">
                <ProductImageInput
                  imageUrl={form.imageUrl || ""}
                  file={imageFile}
                  disabled={pending}
                  onChange={(file) => {
                    setImageFile(file);
                    if (!file) set("imageUrl", "");
                  }}
                />
                <div className="flex min-w-0 flex-col gap-4">
                  <label className={fieldLabel}>
                    Product name
                    <input
                      autoFocus
                      required
                      maxLength={100}
                      placeholder="e.g. Mango Juice"
                      value={form.name}
                      onChange={(e) => set("name", e.target.value)}
                    />
                  </label>
                  <div className={fieldLabel}>
                    <span className="flex items-center justify-between gap-2">
                      <label htmlFor="product-category">Category</label>
                      <button
                        type="button"
                        className={cx(textBtn, "-my-2")}
                        onClick={() => {
                          setCategoryName("");
                          setCategoryErrorMessage("");
                          setCategoryOpen(true);
                        }}
                      >
                        <Plus size={15} />
                        Add category
                      </button>
                    </span>
                    <Select
                      id="product-category"
                      required
                      value={form.categoryId}
                      onChange={(e) => set("categoryId", e.target.value)}
                    >
                      <option value="" disabled>
                        Select category
                      </option>
                      {options.map((category) => (
                        <option
                          key={category._id}
                          value={category._id}
                          disabled={!category.active}
                        >
                          {category.name}
                          {!category.active ? " (inactive)" : ""}
                        </option>
                      ))}
                    </Select>
                    {categoryError && (
                      <p role="alert" className="text-xs font-normal text-danger">
                        {categoryError}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </Section>
            <Section
              icon={IndianRupee}
              title="Price"
              hint={form.variantsEnabled ? "Used when sizes are off; each size has its own price below" : "The price of one item before add-ons"}
            >
              <div className="grid items-start gap-4 sm:grid-cols-2">
                <label className={fieldLabel}>
                  Base price
                  <Rupees
                    required
                    value={form.basePrice}
                    onChange={(e) => set("basePrice", e.target.value)}
                  />
                </label>
                {!form.variantsEnabled && (
                  <label className={fieldLabel}>
                    <span>
                      Cost to make <small className="font-normal text-fg-3">· optional</small>
                    </span>
                    <Rupees
                      aria-label="Cost to make"
                      placeholder="Not set"
                      value={form.costPrice ?? ""}
                      onChange={(e) => set("costPrice", e.target.value)}
                    />
                    <CostHint price={form.basePrice} cost={form.costPrice} />
                  </label>
                )}
              </div>
              <small className="-mt-1 text-[12.5px] text-fg-3">
                {form.combo ? "Leave the cost empty to add up what is inside." : form.variantsEnabled ? "Set the cost of each size below." : "Fruit, milk, cup and straw for one item."} Costs show profit in Reports; cashiers don’t see them.
              </small>
            </Section>
            <ComboEditor
              productId={initial._id}
              combo={form.combo}
              price={form.basePrice}
              onChange={(combo) => setForm((current) => ({ ...current, combo, ...(combo ? { variantsEnabled: false, addonsEnabled: false } : {}) }))}
            />
            <DiscountEditor form={form} onChange={(value) => set("discount", value)} />
            <Section icon={Eye} title="On the menu">
              <div className={toggleCard}>
                <label className={toggleRow}>
                  <span>
                    <strong>Available now</strong>
                    <small>
                      {form.available !== false
                        ? "Shows on the POS menu"
                        : "Sold out, hidden from New sale"}
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className={switchInput}
                    aria-label="Product availability"
                    checked={form.available !== false}
                    onChange={(e) => set("available", e.target.checked)}
                  />
                </label>
                <label className={toggleRow}>
                  <span>
                    <strong>Special item</strong>
                    <small>Appears in the Special tab</small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className={switchInput}
                    aria-label="Special product"
                    checked={form.special === true}
                    onChange={(e) => set("special", e.target.checked)}
                  />
                </label>
                <label className={toggleRow}>
                  <span>
                    <strong>Active</strong>
                    <small>
                      {form.active
                        ? "Listed in products and reports"
                        : "Inactive, kept for old bills only"}
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    className={switchInput}
                    aria-label="Product active"
                    checked={form.active}
                    onChange={(e) => set("active", e.target.checked)}
                  />
                </label>
              </div>
              <LabelPicker labels={form.labels || []} onChange={(value) => set("labels", value)} />
            </Section>
            {!form.combo && <Section icon={Layers} title="Sizes and add-ons" hint="Optional choices the cashier picks when adding the item">
              {["variants", "addons"].map((key) => (
                <OptionEditor
                  key={key}
                  title={key === "variants" ? "Variants" : "Add-ons"}
                  enabled={form[`${key}Enabled`]}
                  items={form[key]}
                  onToggle={(value) => set(`${key}Enabled`, value)}
                  onChange={(value) => set(key, value)}
                />
              ))}
            </Section>}
            {error && (
              <p className={alert("danger")} role="alert">
                {error}
              </p>
            )}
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
              {pending
                ? "Saving…"
                : initial._id
                  ? "Save changes"
                  : "Save product"}
            </button>
          </footer>
        </form>
      </Modal>
      {categoryOpen && (
        <Modal
          title="New category"
          onClose={creating ? () => {} : () => setCategoryOpen(false)}
        >
          <form onSubmit={createCategory}>
            <fieldset
              disabled={creating}
              className={cx(modalBody, "m-0 border-0")}
            >
              <label className={fieldLabel}>
                Category name
                <input
                  autoFocus
                  required
                  maxLength={60}
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                />
              </label>
              {categoryErrorMessage && (
                <p className={alert("danger")} role="alert">
                  {categoryErrorMessage}
                </p>
              )}
            </fieldset>
            <footer className={modalFooter}>
              <button
                type="button"
                className={btn("secondary")}
                disabled={creating}
                onClick={() => setCategoryOpen(false)}
              >
                Cancel
              </button>
              <button className={btn("primary")} disabled={creating}>
                {creating ? "Creating…" : "Create category"}
              </button>
            </footer>
          </form>
        </Modal>
      )}
    </>
  );
}
function OptionEditor({ title, enabled, items, onToggle, onChange }) {
  const singular = title === "Variants" ? "variant" : "add-on";
  return (
    <section className={cx(toggleCard, "flex flex-col")}>
      <label className={toggleRow}>
        <span>
          <strong>{title === "Variants" ? "Sizes" : "Add-ons"}</strong>
          <small>
            {title === "Variants"
              ? "Sizes such as Small and Large, each with its own price"
              : "Optional extras such as nuts or ice cream"}
          </small>
        </span>
        <input
          type="checkbox"
          role="switch"
          className={switchInput}
          aria-label={`Enable ${title.toLowerCase()}`}
          checked={enabled}
          onChange={(e) => onToggle(e.target.checked)}
        />
      </label>
      {enabled && (
        <div className="flex flex-col gap-2.5 p-3 pt-3.5">
          {items.length > 0 && <small className="text-[12.5px] text-fg-2">Name, price and cost to make. Leave the cost empty if you don’t know it.</small>}
          {items.map((item, index) => (
            <div
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_112px_112px_auto]"
              key={item._id || item.id}
            >
              <input
                className="max-sm:col-span-3"
                aria-label={`${singular} ${index + 1} name`}
                required
                maxLength={60}
                placeholder={
                  title === "Variants" ? "e.g. Small" : "e.g. Extra ice cream"
                }
                value={item.name}
                onChange={(e) =>
                  onChange(
                    items.map((entry, i) =>
                      i === index ? { ...entry, name: e.target.value } : entry,
                    ),
                  )
                }
              />
              <Rupees
                aria-label={`${singular} ${index + 1} price in rupees`}
                required
                value={item.price}
                onChange={(e) =>
                  onChange(
                    items.map((entry, i) =>
                      i === index ? { ...entry, price: e.target.value } : entry,
                    ),
                  )
                }
              />
              <Rupees
                aria-label={`${singular} ${index + 1} cost in rupees`}
                placeholder="Cost"
                value={item.cost ?? ""}
                onChange={(e) =>
                  onChange(
                    items.map((entry, i) =>
                      i === index ? { ...entry, cost: e.target.value } : entry,
                    ),
                  )
                }
              />
              <button
                type="button"
                className={iconBtn}
                aria-label={`Remove ${singular} ${index + 1}`}
                onClick={() => onChange(items.filter((_, i) => i !== index))}
              >
                <Trash2 size={17} />
              </button>
            </div>
          ))}
          <button
            type="button"
            className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-control border border-dashed border-line-strong text-[14px] font-semibold text-brand-fg hover:bg-surface-2"
            onClick={() =>
              onChange([
                ...items,
                { id: crypto.randomUUID(), name: "", price: "" },
              ])
            }
          >
            <Plus size={15} /> Add {singular}
          </button>
        </div>
      )}
    </section>
  );
}

// The product's own discount: % or ₹ off each item's price (base or size,
// not add-ons), optionally until an end date, with what the customer pays.
const quickPercents = [5, 10, 15, 20, 25];
function DiscountEditor({ form, onChange }) {
  const discount = form.discount;
  const today = businessDate();
  const percent = discount?.type === "percentage";
  const value = Number(discount?.value) || 0;
  const live = { discount: discount && { ...discount, value } };
  const prices = form.variantsEnabled
    ? form.variants.filter((v) => v.name && Number(v.price) > 0).map((v) => [v.name, Number(v.price)])
    : Number(form.basePrice) > 0
      ? [["", Number(form.basePrice)]]
      : [];
  const ended = discount?.endsOn && discount.endsOn < today;
  return (
    <section className="flex flex-col overflow-hidden rounded-card border border-line bg-surface">
      <label className={toggleRow}>
        <span className="!flex-row items-center !gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-accent/20 text-fg" aria-hidden="true">
            <Tag size={16} />
          </span>
          <span className="flex flex-col gap-0.5">
            <strong className="text-[15px] font-semibold text-fg">Product discount</strong>
            <small className="text-[13px] text-fg-2">
              {discount && value > 0
                ? `${percent ? `${value}%` : formatCurrency(value)} off${discount.endsOn ? ` until ${new Date(`${discount.endsOn}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}`
                : "Take money off this product on every bill"}
            </small>
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          className={switchInput}
          aria-label="Product discount"
          checked={Boolean(discount)}
          onChange={(e) => onChange(e.target.checked ? { type: "percentage", value: "", endsOn: "" } : null)}
        />
      </label>
      {discount && (
        <div className="flex flex-col gap-4 border-t border-line-soft p-4 animate-fade-in">
          <SegmentedTabs
            id="product-discount-type"
            label="Discount type"
            className="w-full [&>button]:flex-1"
            options={[
              ["percentage", "% off"],
              ["fixed", "₹ off"],
            ]}
            value={discount.type}
            onChange={(type) => onChange({ ...discount, type, value: "" })}
          />
          <label className={fieldLabel}>
            {percent ? "Percent off" : "Amount off each item"}
            {percent ? (
              <span className="relative block">
                <input
                  type="number"
                  inputMode="decimal"
                  required
                  min="0.01"
                  max="100"
                  step="0.01"
                  placeholder="10"
                  value={discount.value}
                  onChange={(e) => onChange({ ...discount, value: e.target.value })}
                  className="w-full pr-9 tabular-nums"
                />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[15px] font-semibold text-fg-3" aria-hidden="true">%</span>
              </span>
            ) : (
              <Rupees
                required
                min="0.01"
                value={discount.value}
                onChange={(e) => onChange({ ...discount, value: e.target.value })}
              />
            )}
          </label>
          {percent && (
            <div className="-mt-1 grid grid-cols-5 gap-2" role="group" aria-label="Quick percent">
              {quickPercents.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={value === n}
                  onClick={() => onChange({ ...discount, value: String(n) })}
                  className="min-h-11 min-w-0 rounded-full border border-line px-1 text-[13px] font-semibold text-fg-2 transition-colors hover:border-line-strong hover:text-fg aria-pressed:border-transparent aria-pressed:bg-brand-soft aria-pressed:text-brand-ink"
                >
                  {n}%
                </button>
              ))}
            </div>
          )}
          <label className={fieldLabel}>
            <span>
              Ends on <small className="font-normal text-fg-3">· optional</small>
            </span>
            <DateInput
              className="w-full"
              placeholder="No end date"
              min={today}
              value={discount.endsOn || ""}
              onChange={(e) => onChange({ ...discount, endsOn: e.target.value })}
            />
            <small className="text-[12px] font-normal text-fg-3">The discount stops after this day. Leave it empty to keep it running.</small>
          </label>
          {ended && (
            <p className={alert("warning")}>This discount ended on {discount.endsOn}. Choose a new end date or clear it.</p>
          )}
          {value > 0 && prices.length > 0 && (
            <div className="flex flex-col gap-1.5 rounded-control bg-brand-soft/60 px-3.5 py-3" aria-live="polite">
              <small className="text-[12px] font-semibold text-brand-ink">Customer pays</small>
              {prices.map(([name, price]) => {
                const now = productPrice(live, price, today);
                return (
                  <span key={name || "base"} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[14px]">
                    <span className="min-w-0 text-fg-2">{name || form.name || "Each item"}</span>
                    <span className="flex shrink-0 items-baseline gap-2 tabular-nums">
                      <s className="text-[12.5px] text-fg-3">{formatCurrency(price)}</s>
                      <strong className="font-semibold text-fg">{formatCurrency(now)}</strong>
                      <small className="text-[12px] font-semibold text-brand-ink">save {formatCurrency(price - now)}</small>
                    </span>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
