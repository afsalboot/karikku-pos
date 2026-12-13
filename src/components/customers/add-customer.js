"use client";
// Add a customer outside checkout: name, phone and an optional birthday for
// the birthday reward. The server rejects a phone number already on file.
import { useState } from "react";
import { toast } from "sonner";
import Modal from "@/components/modal";
import DateInput from "@/components/ui/date-input";
import { api } from "@/lib/client";
import { businessDate } from "@/lib/dates";
import { btn, control, hint, label, modalBody, modalFooter } from "@/components/ui/kit";

export default function AddCustomer({ onClose, onSaved }) {
  const [form, setForm] = useState({ name: "", phone: "", dateOfBirth: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setError("");
  };
  async function save(event) {
    event.preventDefault();
    if (!form.name.trim()) return setError("Enter the customer name");
    if (!/^\d{10,15}$/.test(form.phone.replace(/\D/g, ""))) return setError("Enter a valid phone number (10–15 digits)");
    setSaving(true);
    try {
      const customer = await api("/customers", { method: "POST", body: form });
      toast.success("Customer added");
      onClose();
      onSaved(customer);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal title="Add customer" description="Save a regular so their rewards build from the first bill." onClose={onClose}>
      <form onSubmit={save} noValidate>
        <div className={modalBody}>
          <label className={label}>
            Name
            <input className={control} autoComplete="off" autoFocus maxLength={100} value={form.name} onChange={set("name")} />
          </label>
          <label className={label}>
            Phone number
            <input className={control} type="tel" inputMode="tel" autoComplete="off" maxLength={30} value={form.phone} onChange={set("phone")} />
          </label>
          <label className={label}>
            <span>Birthday <span className="font-normal text-fg-3">(optional)</span></span>
            <DateInput className="w-full" max={businessDate()} min="1900-01-01" value={form.dateOfBirth} onChange={set("dateOfBirth")} />
            <span className={hint}>Used for the birthday reward. Check proof before giving it.</span>
          </label>
          {error && <p className="text-[13px] font-medium text-danger" role="alert">{error}</p>}
        </div>
        <div className={modalFooter}>
          <button type="button" className={btn("secondary")} onClick={onClose}>Cancel</button>
          <button className={btn("primary")} disabled={saving}>{saving ? "Saving…" : "Add customer"}</button>
        </div>
      </form>
    </Modal>
  );
}
