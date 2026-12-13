"use client";
import Select from "@/components/ui/select";
import { useState } from "react";
import Modal from "../modal";
import { api } from "@/lib/client";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import {
  alert,
  btn,
  cx,
  hint,
  label as fieldLabel,
  modalBody,
  modalFooter,
} from "@/components/ui/kit";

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
  const set = (key, value) =>
    setChanges((current) => {
      const next = { ...current };
      if (value === "") delete next[key];
      else
        next[key] =
          key === "basePrice"
            ? Number(value)
            : key === "categoryId"
              ? value
              : value === "true";
      return next;
    });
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
  const count = Object.keys(selected).length;
  return (
    <Modal
      title={`${deleting ? "Delete" : "Update"} ${count} ${count === 1 ? "product" : "products"}${deleting ? "?" : ""}`}
      alert={deleting}
      icon={deleting ? <Trash2 size={22} /> : undefined}
      onClose={pending ? () => {} : onClose}
    >
      <form onSubmit={submit}>
        <fieldset className={cx(modalBody, "m-0 border-0")} disabled={pending}>
          <p className="text-[14px] text-fg-2">
            {deleting
              ? "Permanently remove these products from the catalog? Existing invoices keep their saved product details. This cannot be undone."
              : "Choose the fields to apply to every selected product. Other fields keep their current values."}
          </p>
          <details className="rounded-control bg-surface-2 px-4 py-3 text-[13px]">
            <summary className="cursor-pointer font-semibold">
              Review selected products ({Object.keys(selected).length})
            </summary>
            <ul className="mt-2 max-h-40 list-disc overflow-y-auto pl-5 text-fg-2">
              {Object.entries(selected).map(([id, name]) => (
                <li key={id}>{name}</li>
              ))}
            </ul>
          </details>
          {!deleting && (
            <>
              <label className={fieldLabel}>
                Category
                <Select
                  value={changes.categoryId || ""}
                  onChange={(e) => set("categoryId", e.target.value)}
                >
                  <option value="">Keep current category</option>
                  {categories
                    .filter((c) => c.active)
                    .map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name}
                      </option>
                    ))}
                </Select>
              </label>
              <label className={fieldLabel}>
                Base price (INR)
                <input
                  type="number"
                  min="0"
                  max="1000000"
                  step="0.01"
                  placeholder="Keep current price"
                  value={changes.basePrice ?? ""}
                  onChange={(e) => set("basePrice", e.target.value)}
                />
                <small className={hint}>
                  Variant and add-on prices keep their current values.
                </small>
              </label>
              {[
                ["active", "Status", "Active", "Inactive"],
                ["available", "Availability", "Available", "Sold out"],
                ["special", "Special", "Special", "Regular"],
              ].map(([key, label, yes, no]) => (
                <label className={fieldLabel} key={key}>
                  {label}
                  <Select
                    value={
                      changes[key] === undefined ? "" : String(changes[key])
                    }
                    onChange={(e) => set(key, e.target.value)}
                  >
                    <option value="">Keep current value</option>
                    <option value="true">{yes}</option>
                    <option value="false">{no}</option>
                  </Select>
                </label>
              ))}
            </>
          )}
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
            autoFocus={deleting}
          >
            Cancel
          </button>
          <button
            className={btn(deleting ? "danger" : "primary")}
            disabled={pending || (!deleting && !Object.keys(changes).length)}
          >
            {pending ? "Saving..." : deleting ? "Delete" : "Apply changes"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
