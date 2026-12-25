import { useState } from "react";
import { MessageSquarePlus, Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { formatPrice } from "@/lib/client";
import { cx } from "@/components/ui/kit";

// One line of the sale: name, size and add-ons with the line total, then the
// quantity keys with note and remove as icon buttons. Remove offers Undo.
export default function CartItem({ item, cart, settings = {} }) {
  const [noteOpen, setNoteOpen] = useState(false);
  const details = [item.variantName, ...(item.comboNames || []), ...item.addonNames.map((name) => `+ ${name}`)].filter(Boolean).join(" · ");
  const notes = settings.allowItemNotes !== false;
  const step =
    "grid size-11 place-items-center text-fg transition-colors hover:enabled:bg-surface-3 active:enabled:bg-line-soft disabled:text-disabled";
  const tool =
    "grid size-11 place-items-center rounded-control text-fg-2 transition-colors hover:bg-surface-3 hover:text-fg active:bg-line-soft";
  function remove() {
    const removed = { ...item };
    cart.removeItem(item.key);
    toast(`Removed ${item.name}`, {
      action: { label: "Undo", onClick: () => cart.addItem(removed) },
    });
  }
  return (
    <article className="pos-cart-item border-b border-line-soft py-2.5 last:border-b-0">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <strong className="block text-[15px] font-semibold leading-snug wrap-break-word" title={item.name}>
            {item.name}
          </strong>
          <small className="block text-[12.5px] leading-snug text-fg-2 tabular-nums">
            {details ? `${details} · ` : ""}
            {formatPrice(item.unitTotal)} each
          </small>
        </div>
        <strong key={item.quantity} className="shrink-0 pt-px font-display text-[16px] font-semibold tabular-nums animate-fade-in">
          {formatPrice(item.unitTotal * item.quantity)}
        </strong>
      </div>
      <div className="mt-1.5 flex items-center gap-1">
        <div className="pos-quantity flex shrink-0 items-center overflow-hidden rounded-control border border-line bg-surface">
          <button
            type="button"
            className={step}
            aria-label={`Decrease ${item.name}`}
            disabled={settings.allowCustomQuantity === false || item.quantity <= 1}
            onClick={() => cart.decreaseQuantity(item.key)}
          >
            <Minus size={16} />
          </button>
          <span key={item.quantity} className="w-7 text-center text-[16px] font-semibold tabular-nums animate-badge-pop">
            {item.quantity}
          </span>
          <button
            type="button"
            className={step}
            aria-label={`Increase ${item.name}`}
            disabled={settings.allowCustomQuantity === false || item.quantity >= 999}
            onClick={() => cart.increaseQuantity(item.key)}
          >
            <Plus size={16} />
          </button>
        </div>
        <span className="flex-1" />
        {notes && !noteOpen && !item.note && (
          <button
            type="button"
            className={tool}
            onClick={() => setNoteOpen(true)}
            aria-label={`Add note for ${item.name}`}
            title="Add a note"
          >
            <MessageSquarePlus size={19} />
          </button>
        )}
        <button
          type="button"
          className={cx(tool, "hover:bg-danger-soft hover:text-danger-ink")}
          aria-label={`Remove ${item.name}`}
          title="Remove"
          onClick={remove}
        >
          <Trash2 size={18} />
        </button>
      </div>
      {notes && (noteOpen || item.note) && (
        <input
          className="mt-2 min-h-11 w-full rounded-control border border-line bg-warning-soft/40 px-3 text-[16px] text-fg placeholder:text-fg-3 focus:border-brand focus:bg-surface focus:shadow-[inset_0_0_0_1px_var(--k-brand),var(--shadow-ring)] focus:outline-none md:text-[14px]"
          aria-label={`Note for ${item.name}`}
          maxLength={200}
          placeholder="Note, like less ice or no sugar"
          value={item.note}
          onChange={(e) => cart.setNote(item.key, e.target.value)}
          onBlur={() => !item.note && setNoteOpen(false)}
          autoFocus={noteOpen}
        />
      )}
    </article>
  );
}
