"use client";
// Small layout hooks shared by the UI kit.
import { useEffect, useState, useSyncExternalStore } from "react";

function useMedia(query, serverValue) {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

// Phone layout (DESIGN.md 4.1): under 768px. Pickers become bottom sheets.
export const usePhone = () => useMedia("(max-width: 767px)", false);

// DESIGN.md 10: show skeletons only when loading takes more than 300ms, so a
// fast load does not flash grey bars.
export function useDelayed(active, delay = 300) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setShown(true), delay);
    return () => {
      clearTimeout(timer);
      setShown(false);
    };
  }, [active, delay]);
  return active && shown;
}
