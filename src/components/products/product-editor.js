"use client";
import Select from "@/components/ui/select";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import Modal from "../modal";
import ProductImageInput from "../product-image-input";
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
      }));
    const payload = {
      name: form.name,
      imageUrl: form.imageUrl || "",
      categoryId: form.categoryId,
      basePrice: Number(form.basePrice),
      active: form.active,
      available: form.available !== false,
      special: form.special === true,
      variantsEnabled: form.variantsEnabled,
      addonsEnabled: form.addonsEnabled,
      variants: form.variantsEnabled ? clean("variants") : [],
      addons: form.addonsEnabled ? clean("addons") : [],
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
            <ProductImageInput
              imageUrl={form.imageUrl || ""}
              file={imageFile}
              disabled={pending}
              onChange={(file) => {
                setImageFile(file);
                if (!file) set("imageUrl", "");
              }}
            />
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
              <label htmlFor="product-category">Category</label>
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
              <button
                type="button"
                className={textBtn}
                onClick={() => {
                  setCategoryName("");
                  setCategoryErrorMessage("");
                  setCategoryOpen(true);
                }}
              >
                <Plus size={15} />
                Add category
              </button>
            </div>
            <label className={fieldLabel}>
              Base price (₹)
              <input
                type="number"
                inputMode="decimal"
                required
                min="0"
                max="1000000"
                step="0.01"
                placeholder="0.00"
                value={form.basePrice}
                onChange={(e) => set("basePrice", e.target.value)}
              />
            </label>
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
          {items.map((item, index) => (
            <div
              className="grid grid-cols-[minmax(0,1fr)_104px_auto] items-center gap-2"
              key={item._id || item.id}
            >
              <input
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
              <input
                aria-label={`${singular} ${index + 1} price in rupees`}
                type="number"
                inputMode="decimal"
                required
                min="0"
                max="1000000"
                step="0.01"
                placeholder="₹"
                value={item.price}
                onChange={(e) =>
                  onChange(
                    items.map((entry, i) =>
                      i === index ? { ...entry, price: e.target.value } : entry,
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
