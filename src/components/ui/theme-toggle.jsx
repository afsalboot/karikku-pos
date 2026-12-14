"use client";
import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { THEME_KEY } from "@/lib/theme";

function subscribe(onChange) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => observer.disconnect();
}
const current = () =>
  document.documentElement.getAttribute("data-theme") === "dark"
    ? "dark"
    : "light";

export function useTheme() {
  return useSyncExternalStore(subscribe, current, () => "light");
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage can be unavailable (private mode); the choice still applies to this tab.
  }
}

// Switches the theme with a circle of the new theme spreading out from the
// control that was tapped (pass its click event), or a short colour fade
// where view transitions are unsupported. Instant with reduced motion.
export function setTheme(theme, event) {
  const root = document.documentElement;
  if (root.getAttribute("data-theme") === theme || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    applyTheme(theme);
    return;
  }
  if (!document.startViewTransition) {
    root.dataset.themeFade = "";
    applyTheme(theme);
    setTimeout(() => delete root.dataset.themeFade, 400);
    return;
  }
  const rect = event?.currentTarget?.getBoundingClientRect?.();
  const x = rect ? rect.left + rect.width / 2 : innerWidth / 2;
  const y = rect ? rect.top + rect.height / 2 : innerHeight / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.dataset.themeSwitch = "";
  const transition = document.startViewTransition(() => applyTheme(theme));
  transition.ready
    .then(() =>
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 520, easing: "cubic-bezier(0.4, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" },
      ),
    )
    .catch(() => {});
  transition.finished.finally(() => delete root.dataset.themeSwitch);
}

export default function ThemeToggle({ className = "" }) {
  const theme = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className={`theme-toggle inline-grid size-11 shrink-0 place-items-center rounded-control transition-colors hover:bg-surface-3 ${className}`.trim()}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      onClick={(event) => setTheme(next, event)}
    >
      {theme === "dark" ? (
        <Sun size={18} aria-hidden="true" />
      ) : (
        <Moon size={18} aria-hidden="true" />
      )}
    </button>
  );
}
