"use client";
// Toasts (DESIGN.md 7): rail background, white text, 4 seconds. Bottom
// centre on phone, above the bottom navigation; bottom right on wider screens.
import { useSyncExternalStore } from "react";
import { Toaster } from "sonner";

const query = "(min-width: 768px)";
const subscribe = (onChange) => {
  const media = window.matchMedia(query);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};

export default function Toasts({ theme }) {
  const wide = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => true,
  );
  return (
    <Toaster
      theme={theme}
      position={wide ? "bottom-right" : "bottom-center"}
      duration={4000}
      offset={wide ? 24 : { bottom: "calc(92px + env(safe-area-inset-bottom))" }}
      mobileOffset={{ top: "calc(12px + env(safe-area-inset-top))", bottom: "calc(92px + env(safe-area-inset-bottom))" }}
      toastOptions={{
        classNames: {
          toast:
            "!rounded-control !border-0 !bg-rail !text-white !shadow-pop !font-sans !text-[14px]",
          description: "!text-rail-fg",
          actionButton: "!bg-accent !text-on-accent !font-semibold",
          success: "[&_[data-icon]]:!text-success-dot",
          error: "[&_[data-icon]]:!text-[#f2827a]",
          warning: "[&_[data-icon]]:!text-accent",
        },
      }}
    />
  );
}
