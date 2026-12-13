import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { formatCurrency, formatPrice } from "@/lib/client";

// One line of the sale (TabPOS): name and price each, the quantity keys and
// the line total; Note and Remove underneath. Remove offers Undo.
export default function CartItem({ item, cart, settings = {} }) {
  const [noteOpen, setNoteOpen] = useState(false);
  const details = [item.variantName, ...item.addonNames.map((name) => `+ ${name}`)]
    .filter(Boolean)
    .join(", ");
  const step =
    "grid size-11 place-items-center text-fg transition-colors hover:enabled:bg-surface-3 active:enabled:bg-line-soft disabled:text-disabled";
  function remove() {
    const removed = { ...item };
    cart.removeItem(item.key);
    toast(`Removed ${item.name}`, {
      action: { label: "Undo", onClick: () => cart.addItem(removed) },
    });
  }
  return (
    <article className="pos-cart-item border-b border-line-soft py-2 last:border-b-0">
      <div className="flex items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <strong className="block text-[14px] font-semibold leading-snug wrap-break-word" title={item.name}>
            {item.name}
          </strong>
          <small className="block text-[12px] leading-snug text-fg-2 tabular-nums">
            {formatPrice(item.unitTotal)} each{details && ` · ${details}`}
          </small>
        </div>
        <div className="pos-quantity flex shrink-0 items-center overflow-hidden rounded-control border border-line">
          <button
            type="button"
            className={step}
            aria-label={`Decrease ${item.name}`}
            disabled={settings.allowCustomQuantity === false || item.quantity <= 1}
            onClick={() => cart.decreaseQuantity(item.key)}
          >
            <Minus size={16} />
          </button>
          <span key={item.quantity} className="w-6 text-center text-[15px] font-semibold tabular-nums animate-badge-pop">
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
        <strong className="w-16 shrink-0 text-right text-[14px] font-semibold tabular-nums">
          {formatPrice(item.unitTotal * item.quantity)}
        </strong>
      </div>
      <div className="-mb-1 flex items-center justify-between">
        {settings.allowItemNotes !== false && !noteOpen && !item.note ? (
          <button
            type="button"
            className="-ml-1 min-h-11 rounded-md px-1 text-[13px] font-semibold text-brand-fg hover:underline"
            onClick={() => setNoteOpen(true)}
            aria-label={`Add note for ${item.name}`}
            title={`Add note for ${item.name}`}
          >
            Add note
          </button>
        ) : <span />}
        <button
          type="button"
          className="-mr-1 min-h-11 rounded-md px-1 text-[13px] font-semibold text-danger-ink hover:underline"
          aria-label={`Remove ${item.name}`}
          onClick={remove}
        >
          Remove
        </button>
      </div>
      {settings.allowItemNotes !== false && (noteOpen || item.note) && (
        <input
          className="mb-1 min-h-11 w-full rounded-control border border-line bg-surface px-3 text-[16px] text-fg placeholder:text-fg-4 focus:border-brand focus:shadow-[inset_0_0_0_1px_var(--k-brand),var(--shadow-ring)] focus:outline-none md:text-[14px]"
          aria-label={`Note for ${item.name}`}
          maxLength={200}
          placeholder="Note for the kitchen, like less ice"
          value={item.note}
          onChange={(e) => cart.setNote(item.key, e.target.value)}
          autoFocus={noteOpen}
        />
      )}
    </article>
  );
}
