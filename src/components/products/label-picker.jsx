import { useState } from "react";
import { Plus, X } from "lucide-react";
import { btn, control, cx, pill } from "@/components/ui/kit";

const usual = ["New", "Bestseller", "No sugar", "Contains milk"];
const MOST = 4;

// Short words customers see next to the product on the QR menu.
export default function LabelPicker({ labels, onChange }) {
  const [text, setText] = useState("");
  const own = labels.filter((label) => !usual.includes(label)), full = labels.length >= MOST;
  const flip = (label) => onChange(labels.includes(label) ? labels.filter((one) => one !== label) : [...labels, label]);
  const typed = text.trim(), taken = labels.some((label) => label.toLowerCase() === typed.toLowerCase());
  function add() {
    if (!typed || taken || full) return;
    onChange([...labels, usual.find((label) => label.toLowerCase() === typed.toLowerCase()) || typed]);
    setText("");
  }
  return (
    <div className="label-picker flex flex-col gap-2.5">
      <div>
        <strong className="block text-[14px] font-semibold">Labels for customers</strong>
        <small className="text-[12.5px] text-fg-2">Shown on the QR menu. Up to {MOST}.</small>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Labels">
        {usual.map((label) => <button key={label} type="button" className={pill} aria-pressed={labels.includes(label)} disabled={full && !labels.includes(label)} onClick={() => flip(label)}>{label}</button>)}
        {own.map((label) => <button key={label} type="button" className={cx(pill, "gap-1.5")} aria-pressed="true" aria-label={`Remove ${label}`} onClick={() => flip(label)}>{label}<X size={14} aria-hidden="true" /></button>)}
      </div>
      {!full && (
        <div className="flex gap-2">
          <input className={control} aria-label="Your own label" maxLength={20} placeholder="Type your own, like Spicy" value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(); } }} />
          <button type="button" className={btn("secondary")} disabled={!typed || taken} onClick={add}><Plus size={16} aria-hidden="true" />Add</button>
        </div>
      )}
    </div>
  );
}
