"use client";
import { useCallback, useId, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import PickerPanel from "./picker-panel";
import { control, toolbarControl, cx } from "./kit";

export default function Select({ children, className = "", onChange, ...props }) {
  const id = useId();
  const [anchor, setAnchor] = useState(null), [options, setOptions] = useState([]), [query, setQuery] = useState("");
  const [active, setActive] = useState(0), [named, setNamed] = useState("");
  const close = useCallback(() => setAnchor(null), []);
  function open(element) {
    if (element.matches(":disabled")) return;
    setOptions(Array.from(element.options).map(o => ({ value: o.value, label: o.text, disabled: o.disabled || o.parentElement.disabled, selected: o.selected })));
    setActive(Math.max(0, element.selectedIndex)); setQuery("");
    // The words of the label beside or around it, without the options inside.
    setNamed(Array.from(element.labels?.[0]?.childNodes || []).filter(node => node.nodeType === 3).map(node => node.textContent).join("").replace(" *", "").trim());
    setAnchor(element);
  }
  const shown = options.filter(o => o.label.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  function choose(option) {
    if (!option || option.disabled || anchor.matches(":disabled")) return;
    if (Array.from(anchor.options).some(o => o.value === option.value && !o.disabled)) {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(anchor, option.value);
      anchor.dispatchEvent(new Event("change", { bubbles: true }));
    }
    close(); anchor.focus();
  }
  function keys(e) {
    if (!anchor) {
      if (["ArrowDown", "ArrowUp", " ", "Enter"].includes(e.key)) { e.preventDefault(); open(e.currentTarget); }
      return;
    }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      let next = e.key === "Home" ? 0 : e.key === "End" ? shown.length - 1 : active + (e.key === "ArrowDown" ? 1 : -1);
      const direction = e.key === "ArrowUp" || e.key === "End" ? -1 : 1;
      while (next >= 0 && next < shown.length && shown[next].disabled) next += direction;
      next = Math.max(0, Math.min(shown.length - 1, next)); setActive(next);
      document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" || (e.key === " " && e.target.tagName !== "INPUT")) { e.preventDefault(); choose(shown[active]); }
    else if (e.key === "Tab") close();
    else if (e.target.tagName === "SELECT" && e.key.length === 1) {
      e.preventDefault(); const index = options.findIndex(o => !o.disabled && o.label.toLowerCase().startsWith(e.key.toLowerCase())); if (index >= 0) setActive(index);
    }
  }
  return <span className={cx("picker-select relative inline-block min-w-0 max-w-full align-middle has-[select:disabled]:opacity-60", className)}>
    <select {...props} className={cx(control, toolbarControl, "cursor-pointer appearance-none pr-10 aria-expanded:border-brand aria-expanded:shadow-[inset_0_0_0_1px_var(--k-brand),var(--shadow-ring)]")} aria-expanded={Boolean(anchor)} aria-controls={anchor ? id : undefined} aria-activedescendant={anchor ? `${id}-${active}` : undefined} onChange={e => { onChange?.(e); close(); }} onPointerDown={e => { if (e.button !== 0) return; e.preventDefault(); e.currentTarget.focus(); if (anchor) close(); else open(e.currentTarget); }} onMouseDown={e => e.preventDefault()} onClick={e => e.preventDefault()} onKeyDown={keys}>{children}</select>
    <ChevronDown size={16} className={cx("pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 transition-transform duration-150", anchor ? "rotate-180 text-brand" : "text-fg-2")} aria-hidden="true" />
    {anchor && <PickerPanel anchor={anchor} onClose={close} id={`${id}-panel`} className="select-panel" label={props["aria-label"] ? `Choose ${props["aria-label"].toLowerCase()}` : named || "Choose an option"}>
      {options.length > 8 && <div className="mb-1.5 flex min-h-11 items-center gap-2 rounded-[10px] bg-bg px-3 text-fg-2"><Search size={16} aria-hidden="true"/><input className="min-h-11 w-full min-w-0 border-0 bg-transparent text-[16px] text-fg outline-none" aria-label="Search options" placeholder="Search options" value={query} onChange={e => { setQuery(e.target.value); setActive(0); }} onKeyDown={keys}/></div>}
      <div role="listbox" id={id} aria-label={props["aria-label"] || named || "Options"} className="max-md:pb-1 md:max-h-72 md:overflow-y-auto" onKeyDown={keys}>{shown.length ? shown.map((o, i) => <div key={`${o.value}-${i}`} id={`${id}-${i}`} role="option" aria-selected={o.selected} aria-disabled={Boolean(o.disabled)} className={cx("flex min-h-13 cursor-pointer items-center justify-between gap-3 rounded-[10px] px-3 py-1.5 leading-snug text-fg aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-selected:bg-brand-soft aria-selected:font-semibold md:min-h-12", active === i && !o.selected ? "bg-surface-3" : "")} onPointerMove={() => setActive(i)} onPointerDown={e => e.preventDefault()} onClick={() => choose(o)}><span className="min-w-0 break-words">{o.label}</span>{o.selected && <Check size={18} className="shrink-0 text-brand" aria-hidden="true"/>}</div>) : <p className="px-3 py-4 text-fg-2">No matching options</p>}</div>
    </PickerPanel>}
  </span>;
}
