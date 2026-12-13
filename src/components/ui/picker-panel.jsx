"use client";
// The popover behind Select and DateInput. On tablet and desktop it sits next
// to its field; on phone it is a bottom sheet (DESIGN.md 7: Sheets) with a
// scrim, a handle, a title and a close button.
import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cx } from "./kit";
import { usePhone } from "./use-media";

export default function PickerPanel({ anchor, onClose, children, className = "", id, role, label, footer }) {
  const ref = useRef(null);
  const sheetRef = useRef(null);
  const phone = usePhone();
  useLayoutEffect(() => {
    const panel = ref.current;
    const box = sheetRef.current || panel;
    panel.showPopover?.();
    function position() {
      if (!anchor.isConnected || anchor.matches(":disabled")) { onClose(); return; }
      if (phone) return;
      const rect = anchor.getBoundingClientRect();
      const viewport = window.visualViewport;
      const width = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
      const offsetX = viewport?.offsetLeft || 0, offsetY = viewport?.offsetTop || 0;
      panel.style.width = `${Math.min(width - 24, Math.max(className.includes("calendar") ? 296 : 240, rect.width))}px`;
      panel.style.maxHeight = `${Math.max(120, height - 24)}px`;
      const size = panel.getBoundingClientRect();
      panel.style.left = `${Math.max(offsetX + 12, Math.min(rect.left, offsetX + width - size.width - 12))}px`;
      const below = rect.bottom + 7;
      panel.style.top = `${Math.max(offsetY + 12, below + size.height <= offsetY + height - 12 ? below : rect.top - size.height - 7)}px`;
    }
    position();
    function dismiss(e) {
      if (!box.contains(e.target) && e.target !== anchor) onClose();
    }
    function keyboard(e) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); anchor.focus(); }
    }
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", keyboard, true);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    const observer = new ResizeObserver(position); observer.observe(panel);
    return () => {
      observer.disconnect(); panel.hidePopover?.();
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", keyboard, true);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [anchor, onClose, className, phone]);
  const host = anchor.closest("dialog") || document.body;
  if (phone)
    return createPortal(
      <div ref={ref} popover="manual" className="picker-sheet fixed inset-0 z-[10000] m-0 flex h-dvh max-h-none w-full max-w-none items-end border-0 bg-overlay p-0 animate-fade-in">
        <div
          ref={sheetRef}
          id={id}
          role={role}
          aria-label={label}
          className={cx("flex max-h-[85dvh] w-full flex-col rounded-t-sheet bg-surface pb-[max(16px,env(safe-area-inset-bottom))] text-[15px] text-fg shadow-dialog animate-sheet-up", className)}
        >
          <span className="mx-auto mb-1 mt-2.5 h-[5px] w-10 shrink-0 rounded-full bg-line-strong" aria-hidden="true" />
          <div className="flex shrink-0 items-center gap-1.5 pb-1.5 pl-4 pr-3 pt-0.5">
            <h2 className="flex-1 font-display text-[20px] font-semibold">{label}</h2>
            <button type="button" aria-label="Close" className="grid size-11 place-items-center rounded-control text-fg hover:bg-surface-3" onClick={() => { onClose(); anchor.focus(); }}>
              <X size={22} aria-hidden="true" />
            </button>
          </div>
          <div className={cx("min-h-0 flex-1 overflow-y-auto px-4", className.includes("calendar") && "pb-2")}>{children}</div>
          {footer}
        </div>
      </div>,
      host,
    );
  return createPortal(<div ref={ref} popover="manual" id={id} role={role} aria-label={label} className={cx("fixed z-[10000] box-border overflow-auto rounded-[14px] border border-line bg-surface p-1.5 text-[14px] text-fg shadow-pop animate-pop-in", className.includes("calendar") && "p-3", className)}>{children}{footer}</div>, host);
}
