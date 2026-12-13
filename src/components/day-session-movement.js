"use client";
import Select from "@/components/ui/select";
import { useRef, useState } from "react";
import { toast } from "sonner";
import Modal from "@/components/modal";
import { api } from "@/lib/client";
import { movementCategories, validCash } from "@/lib/day-closing";
import { alert, btn, control, cx, label as fieldLabel, modalBody, modalFooter, textarea } from "@/components/ui/kit";
export default function MovementModal({ day, onClose, onSaved }) {
  const [type, setType] = useState("IN"),
    [category, setCategory] = useState("Float Added"),
    [amount, setAmount] = useState(""),
    [note, setNote] = useState("");
  const [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false),
    request = useRef(null);
  async function save(e) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError("");
    const payload = {
      action: "movement",
      sessionId: day._id,
      type,
      category,
      amount: Number(amount),
      note,
    };
    const fingerprint = JSON.stringify(payload);
    if (request.current?.fingerprint !== fingerprint)
      request.current = { fingerprint, id: crypto.randomUUID() };
    try {
      await api("/day-sessions", {
        method: "POST",
        body: { ...payload, requestId: request.current.id },
      });
      toast.success("Cash movement recorded");
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  return (
    <Modal title="Add cash movement" description="Cash put in or taken out of the drawer" closable={!pending} onClose={onClose}>
      <form onSubmit={save}>
        <div className={modalBody}>
          <fieldset disabled={pending} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
            <label className={fieldLabel}>
              Movement type
              <Select
                value={type}
                onChange={(e) => {
                  setType(e.target.value);
                  setCategory(movementCategories[e.target.value][0]);
                }}
              >
                <option value="IN">Cash in</option>
                <option value="OUT">Cash out</option>
              </Select>
            </label>
            <label className={fieldLabel}>
              Category
              <Select
                aria-label="Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {movementCategories[type].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </label>
            <label className={fieldLabel}>
              Amount (₹)
              <input
                type="number"
                required
                min="0.01"
                max="1000000"
                step="0.01"
                inputMode="decimal"
                className={cx(control, "figure h-14 text-[22px] font-semibold")}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <label className={fieldLabel}>
              Note
              <textarea
                className={textarea}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
          </fieldset>
          {error && (
            <p role="alert" className={alert("danger")}>
              {error}
            </p>
          )}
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
          <button
            className={btn("primary")}
            disabled={pending || !validCash(amount) || Number(amount) <= 0}
          >
            {pending ? "Recording…" : "Record movement"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
