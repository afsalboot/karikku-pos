"use client";
// Add a customer outside checkout, or edit one: name, phone and an optional
// birthday for the birthday reward. The server rejects a phone number that
// another customer already has.
import { useState } from "react";
import { toast } from "sonner";
import Modal from "@/components/modal";
import DateInput from "@/components/ui/date-input";
import { api } from "@/lib/client";
import { businessDate } from "@/lib/dates";
import { btn, control, hint, label, modalBody, modalFooter } from "@/components/ui/kit";

const birthdayValue = (value) => (value ? new Date(value).toISOString().slice(0, 10) : "");

export default function AddCustomer({ customer, onClose, onSaved }) {
  const editing = Boolean(customer);
  const [form, setForm] = useState({
    name: customer?.name || "",
    phone: customer?.phone || "",
    dateOfBirth: birthdayValue(customer?.dateOfBirth),
  });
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
      const saved = await api(editing ? `/customers/${customer._id}` : "/customers", { method: editing ? "PATCH" : "POST", body: form });
      toast.success(editing ? "Customer updated" : "Customer added");
      onClose();
      onSaved(saved);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal
      title={editing ? "Edit customer" : "Add customer"}
      description={editing ? "Fix their name, number or birthday. Past bills keep the details they were printed with." : "Save a regular so their rewards build from the first bill."}
      onClose={onClose}
    >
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
          <button className={btn("primary")} disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Add customer"}</button>
        </div>
      </form>
    </Modal>
  );
}
