import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import Modal from "@/components/modal";
import { formatCurrency } from "@/lib/client";
import { btn, cx, modalBody, modalFooter } from "@/components/ui/kit";

// How many of each item one person pays for.
// `lines`: [{ key, name, detail, quantity, price }], `price` being for one.
export function SplitPicker({ lines, picked, onChange, by = 1 }) {
  const step = "grid size-11 place-items-center text-fg hover:enabled:bg-surface-3 disabled:text-disabled";
  return (
    <ul className="split-picker m-0 flex list-none flex-col divide-y divide-line-soft overflow-hidden rounded-card border border-line p-0">
      {lines.map(({ key, name, detail, quantity, price }) => {
        const mine = picked[key] || 0, set = (next) => onChange({ ...picked, [key]: Math.max(0, Math.min(quantity, next)) });
        return (
          <li key={key} className={cx("flex items-center gap-3 px-3.5 py-2.5", mine > 0 && "bg-brand-soft/50")}>
            <span className="min-w-0 flex-1 wrap-anywhere">
              <span className="block text-[14.5px] font-semibold">{name}</span>
              <span className="block text-[12.5px] text-fg-2">{[detail, formatCurrency(price)].filter(Boolean).join(" · ")}</span>
            </span>
            <span className="flex shrink-0 items-center overflow-hidden rounded-control border border-line bg-surface">
              <button type="button" className={step} aria-label={`One fewer ${name}`} disabled={!mine} onClick={() => set(mine - by)}><Minus size={16} /></button>
              <output className="min-w-13 text-center text-[14px] font-semibold tabular-nums">{mine} of {quantity}</output>
              <button type="button" className={step} aria-label={`One more ${name}`} disabled={mine >= quantity} onClick={() => set(mine + by)}><Plus size={16} /></button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// New sale: choose what this person pays for; the rest waits for the others.
export default function SplitBillModal({ items, totalOf, by, busy, onSplit, onClose }) {
  const [picked, setPicked] = useState({});
  const quantities = items.map((item) => picked[item.key] || 0);
  const some = quantities.some(Boolean), all = items.every((item, i) => quantities[i] === item.quantity);
  return (
    <Modal title="Split the bill" description="Choose what this person pays for. The rest comes back after they pay." closable={!busy} onClose={onClose}>
      <div className={modalBody}>
        <SplitPicker by={by} picked={picked} onChange={setPicked} lines={items.map((item) => ({ key: item.key, name: `${item.name}${item.variantName ? ` (${item.variantName})` : ""}`, detail: (item.addonNames || []).map((name) => `+ ${name}`).join(", "), quantity: item.quantity, price: item.unitTotal }))} />
        <p className="flex items-baseline justify-between text-[15px]" aria-live="polite"><span className="text-fg-2">This person pays</span><strong className="font-display text-[26px] font-bold tabular-nums">{formatCurrency(some ? totalOf(quantities) : 0)}</strong></p>
      </div>
      <footer className={modalFooter}>
        <button type="button" className={btn("secondary")} disabled={busy} onClick={onClose}>Back</button>
        <button type="button" className={btn("primary")} disabled={busy || !some || all} onClick={() => onSplit(quantities)}>Take this part</button>
      </footer>
    </Modal>
  );
}
