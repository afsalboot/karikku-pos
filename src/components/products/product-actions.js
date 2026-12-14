import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Eye, Pencil, Copy, EyeOff, Ban, CircleCheck, Trash2, Store } from "lucide-react";
import Modal from "../modal";
import ProductImage from "../pos/product-image";
import { formatPrice } from "@/lib/client";
import { cx } from "@/components/ui/kit";

// The ⋯ menu for one product. Grouped: look and change, then what the
// cashier sees, then delete. A floating menu on tablet and desktop, a bottom
// sheet with big rows on phone.
function groups(p, { onView, onEdit, onDuplicate, onToggle, onDelete }) {
  const soldOut = p.available === false;
  return [
    [
      ["View product", "See prices, sizes and add-ons", Eye, () => onView(p)],
      ["Edit product", "Change name, price or photo", Pencil, () => onEdit(p)],
      ["Duplicate product", "Start a new item from this one", Copy, () => onDuplicate(p)],
    ],
    [
      soldOut
        ? ["Mark available", "Cashiers can sell it again", CircleCheck, () => onToggle(p, "available")]
        : ["Mark sold out", "Greyed out on New sale for now", Ban, () => onToggle(p, "available")],
      p.active
        ? ["Hide from menu", "Removed from New sale until shown", EyeOff, () => onToggle(p, "active")]
        : ["Show on menu", "Put it back on New sale", Store, () => onToggle(p, "active")],
    ],
    [["Delete product", "Remove it for good", Trash2, () => onDelete(p), true]],
  ];
}

export default function ProductActions({ menu, phone, onClose, ...handlers }) {
  const p = menu.product;
  const sections = groups(p, handlers);
  const run = (action) => {
    onClose();
    action();
  };
  if (phone)
    return (
      <Modal title={p.name} description={formatPrice(p.basePrice)} onClose={onClose}>
        <div role="menu" aria-label="Product actions" className="flex flex-col gap-3 px-4 pb-4 pt-1">
          {sections.map((items, i) => (
            <div key={i} className="overflow-hidden rounded-card border border-line">
              {items.map(([label, note, Icon, action, danger]) => (
                <button
                  key={label}
                  type="button"
                  role="menuitem"
                  className={cx("flex min-h-14 w-full items-center gap-3 border-b border-line-soft px-4 py-2.5 text-left last:border-b-0 active:bg-surface-2", danger ? "text-danger-ink" : "text-fg")}
                  onClick={() => run(action)}
                >
                  <span className={cx("inline-grid size-9 shrink-0 place-items-center rounded-control", danger ? "bg-danger-soft" : "bg-surface-2")} aria-hidden="true">
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0">
                    <b className="block text-[15px] font-semibold">{label}</b>
                    <small className="block text-[12px] text-fg-2">{note}</small>
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
      </Modal>
    );
  return <FloatingMenu menu={menu} sections={sections} onClose={onClose} run={run} />;
}

function FloatingMenu({ menu, sections, onClose, run }) {
  const ref = useRef(null);
  const p = menu.product;
  useEffect(() => {
    ref.current?.querySelector("[role=menuitem]")?.focus();
    const close = (event) => {
      if (!ref.current?.contains(event.target)) onClose();
    };
    const keydown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        menu.trigger.focus();
      }
      if (event.key === "Tab") onClose();
      if (["ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault();
        const buttons = [...ref.current.querySelectorAll("[role=menuitem]")];
        const current = buttons.indexOf(document.activeElement);
        buttons[(current + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length]?.focus();
      }
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", keydown);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", keydown);
      window.removeEventListener("resize", onClose);
    };
  }, [menu, onClose]);
  const height = 360,
    width = 264;
  const below = menu.rect.bottom + 6 + height < window.innerHeight;
  return createPortal(
    <div
      role="menu"
      aria-label="Product actions"
      ref={ref}
      className="sales-action-menu fixed z-[100] flex flex-col overflow-hidden rounded-card border border-line bg-surface shadow-pop animate-fade-in"
      style={{
        width,
        top: Math.max(8, below ? menu.rect.bottom + 6 : menu.rect.top - height - 6),
        left: Math.max(8, Math.min(menu.rect.right - width, window.innerWidth - width - 8)),
      }}
    >
      <div className="flex items-center gap-3 border-b border-line-soft bg-surface-2 px-3 py-2.5">
        <span className="relative size-9 shrink-0 overflow-hidden rounded-[9px] bg-surface">
          <ProductImage src={p.imageUrl} size={16} tint={p.name} fit="cover" />
        </span>
        <span className="min-w-0">
          <b className="block truncate text-[13px] font-semibold text-fg">{p.name}</b>
          <small className="block text-[12px] tabular-nums text-fg-2">{formatPrice(p.basePrice)}</small>
        </span>
      </div>
      {sections.map((items, i) => (
        <div key={i} className="flex flex-col border-b border-line-soft p-1 last:border-b-0">
          {items.map(([label, , Icon, action, danger]) => (
            <button
              type="button"
              role="menuitem"
              key={label}
              className={cx(
                "flex min-h-11 items-center gap-2.5 rounded-[10px] px-3 text-left text-[14px] font-medium outline-none transition-colors",
                danger ? "text-danger-ink hover:bg-danger-soft focus-visible:bg-danger-soft" : "text-fg hover:bg-surface-2 focus-visible:bg-surface-2",
              )}
              onClick={() => run(action)}
            >
              <Icon size={17} className={danger ? "" : "text-fg-2"} aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
      ))}
    </div>,
    document.body,
  );
}
