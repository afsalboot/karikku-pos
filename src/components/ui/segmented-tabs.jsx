"use client";
import { motion } from "framer-motion";
import { cx } from "@/components/ui/kit";

// A row of mutually exclusive choices whose highlight slides to the chosen
// one. "track": white thumb on the grey track (the main switch). "soft":
// no track, a soft green pill (a secondary switch beside it). `id` keeps
// each group's highlight separate; `fill` makes the choices share the full
// width on a phone.
export default function SegmentedTabs({ id, label, options, value, onChange, variant = "track", fill = false, className = "" }) {
  const soft = variant === "soft";
  return (
    <div
      role="group"
      aria-label={label}
      className={cx(
        "inline-flex items-center",
        soft ? "gap-1" : "gap-0.5 rounded-control bg-track p-1",
        fill && "max-md:w-full",
        className,
      )}
    >
      {options.map(([key, text, short]) => {
        const on = value === key;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(key)}
            className={cx(
              "relative isolate min-h-11 whitespace-nowrap text-[13px] font-semibold transition-colors",
              soft ? cx("rounded-full border px-3.5", on ? "border-transparent" : "border-line") : "rounded-[10px] px-3.5",
              fill && "max-md:flex-1 max-md:px-2",
              on ? (soft ? "text-brand-ink" : "text-fg") : "text-fg-2 hover:text-fg",
            )}
          >
            {on && (
              <motion.span
                layoutId={`${id}-thumb`}
                aria-hidden="true"
                className={cx("absolute inset-0 -z-10", soft ? "rounded-full bg-brand-soft" : "rounded-[10px] bg-surface shadow-thumb")}
                transition={{ type: "spring", stiffness: 500, damping: 38 }}
              />
            )}
            {short ? (
              <>
                <span className="sm:hidden">{short}</span>
                <span className="max-sm:hidden">{text}</span>
              </>
            ) : (
              text
            )}
          </button>
        );
      })}
    </div>
  );
}
