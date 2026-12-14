"use client";
import { useRef, useState } from "react";
import { toast } from "sonner";
import Modal from "@/components/modal";
import SegmentedTabs from "@/components/ui/segmented-tabs";
import { api, formatCurrency as currency } from "@/lib/client";
import { movementCategories, validCash } from "@/lib/day-closing";
import { categoryText } from "./day-session-summary";
import { alert, btn, control, cx, label as fieldLabel, modalBody, modalFooter, pill, textarea } from "@/components/ui/kit";

// Add cash to the drawer or take some out during the day.
export default function MovementModal({ day, initialType = "IN", onClose, onSaved }) {
  const [type, setType] = useState(initialType),
    [category, setCategory] = useState(movementCategories[initialType][0]),
    [amount, setAmount] = useState(""),
    [note, setNote] = useState("");
  const [pending, setPending] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false),
    request = useRef(null);
  const inbound = type === "IN";
  const tooMuch = !inbound && validCash(amount) && Number(amount) > day.expectedCash;
  async function save(e) {
    e.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError("");
    const payload = { action: "movement", sessionId: day._id, type, category, amount: Number(amount), note };
    const fingerprint = JSON.stringify(payload);
    if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, id: crypto.randomUUID() };
    try {
      await api("/day-sessions", { method: "POST", body: { ...payload, requestId: request.current.id } });
      toast.success(inbound ? "Cash added to the drawer" : "Cash taken out of the drawer");
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  return (
    <Modal
      title={inbound ? "Add cash to drawer" : "Take cash out"}
      description={`Drawer now ${currency(day.expectedCash)}`}
      closable={!pending}
      onClose={onClose}
    >
      <form onSubmit={save}>
        <div className={modalBody}>
          <fieldset disabled={pending} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
            <SegmentedTabs
              id="movement-type"
              label="Add or take out"
              fill
              className="w-full [&>button]:flex-1"
              options={[
                ["IN", "Add cash"],
                ["OUT", "Take cash out"],
              ]}
              value={type}
              onChange={(next) => {
                setType(next);
                setCategory(movementCategories[next][0]);
              }}
            />
            <label className={fieldLabel}>
              Amount (₹)
              <span className="relative block">
                <span className="pointer-events-none absolute inset-y-0 left-4 grid place-items-center font-display text-[22px] font-semibold text-fg-3 before:content-['₹']" aria-hidden="true" />
                <input
                  type="number"
                  required
                  min="0.01"
                  max="1000000"
                  step="0.01"
                  inputMode="decimal"
                  className={cx(control, "figure h-14 pl-10 text-[24px] font-semibold")}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </span>
            </label>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Quick amounts">
              {[100, 500, 1000, 2000].map((v) => (
                <button key={v} type="button" className={pill} aria-pressed={Number(amount) === v} onClick={() => setAmount(String(v))}>
                  {currency(v).replace(/\.00$/, "")}
                </button>
              ))}
            </div>
            {tooMuch && <p className={alert("warning")}>That is more than the {currency(day.expectedCash)} that should be in the drawer.</p>}
            <div className={fieldLabel}>
              <span id="movement-reason">{inbound ? "Why are you adding it?" : "Why are you taking it out?"}</span>
              <div className="flex flex-wrap gap-2" role="group" aria-labelledby="movement-reason">
                {movementCategories[type].map((c) => (
                  <button key={c} type="button" className={pill} aria-pressed={category === c} onClick={() => setCategory(c)}>
                    {categoryText[c] || c}
                  </button>
                ))}
              </div>
            </div>
            <label className={fieldLabel}>
              Note (optional)
              <textarea className={textarea} maxLength={500} placeholder="Who, what for…" value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </fieldset>
          {error && (
            <p role="alert" className={alert("danger")}>
              {error}
            </p>
          )}
        </div>
        <footer className={modalFooter}>
          <button type="button" className={btn("secondary")} disabled={pending} onClick={onClose}>
            Cancel
          </button>
          <button className={btn("primary")} disabled={pending || !validCash(amount) || Number(amount) <= 0}>
            {pending ? "Saving…" : inbound ? "Add cash" : "Take out"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
