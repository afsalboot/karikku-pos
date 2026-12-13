"use client";
// One dialog for the whole app (DESIGN.md 7: Sheets, panels and dialogs).
// - default: a centred dialog on tablet and desktop, a bottom sheet on phone.
// - drawer: a 460px side panel from the right; full screen on phone.
// - fullscreen: covers the screen (the receipt after a sale).
// - alert: the confirm dialog: 420px, icon tile, title, one-line consequence,
//   and the actions passed as children. No close button.
import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { cx, iconBtn } from "@/components/ui/kit";

export default function Modal({
  title,
  description,
  kicker,
  onClose,
  children,
  drawer = false,
  fullscreen = false,
  alert = false,
  icon = null,
  closable = true,
  hideHeader = false,
  className = "",
}) {
  const dialog = useRef(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const element = dialog.current;
    const previousFocus = document.activeElement;
    const overflow = document.body.style.overflow;
    element.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      if (element.open) element.close();
      document.body.style.overflow = overflow;
      previousFocus?.focus();
    };
  }, []);
  const sheet = !drawer && !fullscreen && !alert;
  return (
    <dialog
      ref={dialog}
      role={alert ? "alertdialog" : undefined}
      className={cx(
        "modal overflow-y-auto border-0 bg-surface p-0 text-fg",
        fullscreen &&
          "modal-edge inset-0 m-0 h-dvh max-h-none w-full max-w-none rounded-none bg-surface-3 open:flex open:flex-col",
        drawer &&
          "modal-edge sale-details-drawer my-0 ml-auto mr-0 h-dvh max-h-dvh w-[min(460px,100%)] max-w-none rounded-none shadow-panel animate-drawer-in",
        alert &&
          "m-auto max-h-[calc(100dvh-32px)] w-[min(420px,calc(100%-32px))] rounded-[20px] shadow-dialog animate-pop-in",
        sheet &&
          "modal-sheet m-auto max-h-[calc(100dvh-40px)] w-[min(580px,calc(100%-32px))] rounded-[20px] shadow-dialog animate-pop-in max-md:mx-0 max-md:mb-0 max-md:max-h-[92dvh] max-md:w-full max-md:max-w-none max-md:rounded-b-none max-md:rounded-t-sheet max-md:animate-sheet-up",
        className,
      )}
      aria-labelledby={titleId}
      aria-describedby={alert && description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (closable) onClose();
      }}
    >
      {hideHeader ? (
        <h2 id={titleId} className="sr-only">{title}</h2>
      ) : alert ? (
        <header className="flex flex-col items-start gap-3.5 px-6 pb-2 pt-6">
          {icon && (
            <span className="grid size-12 place-items-center rounded-[14px] bg-danger-soft text-danger-ink" aria-hidden="true">
              {icon}
            </span>
          )}
          <h2 id={titleId} className="font-display text-[21px] font-semibold leading-tight">
            {title}
          </h2>
          {description && (
            <p id={descriptionId} className="text-[15px] leading-normal text-fg-2">
              {description}
            </p>
          )}
        </header>
      ) : (
        <header
          className={cx(
            "sticky top-0 z-10 flex shrink-0 items-start justify-between gap-3 border-b border-line-soft bg-surface px-5 pb-4 pt-4 sm:px-6",
            fullscreen && "bg-surface-3 text-center",
          )}
        >
          {sheet && (
            <span className="absolute left-1/2 top-2 h-[5px] w-10 -translate-x-1/2 rounded-full bg-line-strong md:hidden" aria-hidden="true" />
          )}
          <div className={cx("min-w-0", sheet && "max-md:pt-2")}>
            {kicker && <p className="text-[12px] text-fg-2">{kicker}</p>}
            <h2 id={titleId} className="m-0 font-display text-[21px] font-semibold leading-tight">
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-[14px] text-fg-2">{description}</p>
            )}
          </div>
          {closable && (
            <button
              type="button"
              className={cx(iconBtn, "border border-line bg-surface text-fg", sheet && "max-md:mt-1")}
              aria-label={`Close ${title}`}
              onClick={onClose}
            >
              <X size={20} />
            </button>
          )}
        </header>
      )}
      {children}
    </dialog>
  );
}
