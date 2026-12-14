"use client";
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Modal from "@/components/modal";
import { cx } from "@/components/ui/kit";

// One ⋯ menu for every list (products, sales, customers, expenses).
// `menu` is { rect, trigger } from the button that opened it. `groups` is a
// list of item lists; an item is { label, note, icon, onSelect, danger }.
// `header` is { title, subtitle, visual } shown above the items.
// Tablet and desktop: a floating card by the button. Phone: a bottom sheet
// with big rows and a one-line note under each action.
export default function ActionMenu({ menu, phone, label, header, groups, onClose }) {
  const sections = groups.map((items) => items.filter(Boolean)).filter((items) => items.length);
  const run = (item) => {
    onClose();
    item.onSelect();
  };
  if (phone)
    return (
      <Modal title={header.title} description={header.subtitle} onClose={onClose}>
        <div role="menu" aria-label={label} className="flex flex-col gap-3 px-4 pb-4 pt-1">
          {sections.map((items, i) => (
            <div key={i} className="overflow-hidden rounded-card border border-line">
              {items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    aria-label={item.label}
                    className={cx("flex min-h-14 w-full items-center gap-3 border-b border-line-soft px-4 py-2.5 text-left last:border-b-0 active:bg-surface-2", item.danger ? "text-danger-ink" : "text-fg")}
                    onClick={() => run(item)}
                  >
                    <span className={cx("inline-grid size-9 shrink-0 place-items-center rounded-control", item.danger ? "bg-danger-soft" : "bg-surface-2")} aria-hidden="true">
                      <Icon size={18} />
                    </span>
                    <span className="min-w-0">
                      <b className="block text-[15px] font-semibold">{item.label}</b>
                      {item.note && <small className="block text-[12px] text-fg-2">{item.note}</small>}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </Modal>
    );
  return <Floating menu={menu} label={label} header={header} sections={sections} onClose={onClose} run={run} />;
}

function Floating({ menu, label, header, sections, onClose, run }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelector("[role=menuitem]")?.focus();
    const close = (event) => {
      if (!ref.current?.contains(event.target)) onClose();
    };
    const keydown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        menu.trigger?.focus();
      }
      if (event.key === "Tab") onClose();
      if (["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
        event.preventDefault();
        const buttons = [...ref.current.querySelectorAll("[role=menuitem]")];
        const i = buttons.indexOf(document.activeElement);
        const next =
          event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (i + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length;
        buttons[next]?.focus();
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
  const width = 264;
  const height = 64 + sections.reduce((h, items) => h + 9 + items.length * 44, 0);
  const below = menu.rect.bottom + 6 + height < window.innerHeight;
  return createPortal(
    <div
      role="menu"
      aria-label={label}
      ref={ref}
      className="sales-action-menu fixed z-[100] flex flex-col overflow-hidden rounded-card border border-line bg-surface shadow-pop animate-fade-in"
      style={{
        width,
        top: Math.max(8, below ? menu.rect.bottom + 6 : menu.rect.top - height - 6),
        left: Math.max(8, Math.min(menu.rect.right - width, window.innerWidth - width - 8)),
      }}
    >
      <div className="flex items-center gap-3 border-b border-line-soft bg-surface-2 px-3 py-2.5">
        {header.visual}
        <span className="min-w-0">
          <b className="block truncate text-[13px] font-semibold text-fg">{header.title}</b>
          {header.subtitle && <small className="block truncate text-[12px] tabular-nums text-fg-2">{header.subtitle}</small>}
        </span>
      </div>
      {sections.map((items, i) => (
        <div key={i} className="flex flex-col border-b border-line-soft p-1 last:border-b-0">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                type="button"
                role="menuitem"
                key={item.label}
                className={cx(
                  "flex min-h-11 items-center gap-2.5 rounded-[10px] px-3 text-left text-[14px] font-medium outline-none transition-colors",
                  item.danger ? "text-danger-ink hover:bg-danger-soft focus-visible:bg-danger-soft" : "text-fg hover:bg-surface-2 focus-visible:bg-surface-2",
                )}
                onClick={() => run(item)}
              >
                <Icon size={17} className={item.danger ? "" : "text-fg-2"} aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      ))}
    </div>,
    document.body,
  );
}

// A round tile with initials, for people (customers, cashiers).
export function Initials({ name, size = "md", className = "" }) {
  const text =
    String(name || "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "?";
  return (
    <span
      className={cx(
        "inline-grid shrink-0 place-items-center rounded-full bg-brand-soft font-semibold text-brand-ink",
        size === "lg" ? "size-14 text-[18px]" : size === "sm" ? "size-9 text-[12px]" : "size-11 text-[14px]",
        className,
      )}
      aria-hidden="true"
    >
      {text}
    </span>
  );
}
