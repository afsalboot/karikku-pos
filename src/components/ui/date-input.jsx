"use client";
import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import PickerPanel from "./picker-panel";
import { control, cx, toolbarControl } from "./kit";
const iso = date => `${String(date.getFullYear()).padStart(4,"0")}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
// The field shows the date as "Tuesday" over "15 Dec 2026"; the native date
// input underneath keeps the value, form events and labels, with its own
// text hidden.
const dayName = (value, style = "long") => new Date(`${value}T12:00:00`).toLocaleDateString("en-IN", { weekday: style });
const dayText = value => new Date(`${value}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const parse = value => /^\d{4}-\d{2}-\d{2}$/.test(value || "") ? new Date(`${value}T12:00:00`) : new Date();
export default function DateInput({ className = "", rangeStart, rangeEnd, onChange, placeholder, ...props }) {
  const id = useId(), [anchor, setAnchor] = useState(null), [month, setMonth] = useState(() => new Date()), [focusDay, setFocusDay] = useState("");
  // "days" is the calendar; "months" is the month grid opened from the title.
  const [view, setView] = useState("days");
  const close = useCallback(() => setAnchor(null), []);
  const keyboardFocus = useRef(false);
  useLayoutEffect(() => {
    if (anchor && keyboardFocus.current) {
      document.getElementById(`${id}-${focusDay}`)?.focus();
      keyboardFocus.current = false;
    }
  }, [anchor, focusDay, id]);
  function open(input, keyboard = false) {
    if (input.matches(":disabled") || input.readOnly) return;
    const selected = input.value || rangeStart || iso(new Date());
    const bounded = props.min && selected < props.min ? props.min : props.max && selected > props.max ? props.max : selected;
    setMonth(parse(bounded)); setFocusDay(bounded); setAnchor(input); setView("days");
    keyboardFocus.current = keyboard;
  }
  function select(value) {
    if (anchor.matches(":disabled")) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(anchor, value);
    anchor.dispatchEvent(new Event("input", { bubbles: true }));
    anchor.dispatchEvent(new Event("change", { bubbles: true }));
    close(); anchor.focus();
  }
  const year = month.getFullYear(), index = month.getMonth();
  const first = new Date(year, index, 1, 12), offset = (first.getDay() + 6) % 7;
  const length = new Date(year, index + 1, 0).getDate();
  const days = Array.from({ length: Math.ceil((offset + length) / 7) * 7 }, (_, i) => new Date(year, index, i - offset + 1, 12));
  const allowed = value => (!props.min || value >= props.min) && (!props.max || value <= props.max);
  function moveMonth(delta) { setMonth(new Date(year, index + delta, 1, 12)); }
  function dayKeys(e, date) {
    const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (delta === undefined && !["Home", "End", "PageUp", "PageDown"].includes(e.key)) return;
    e.preventDefault();
    const next = new Date(date);
    if (delta !== undefined) next.setDate(next.getDate() + delta);
    else if (e.key === "Home") next.setDate(next.getDate() - (next.getDay() + 6) % 7);
    else if (e.key === "End") next.setDate(next.getDate() + 6 - (next.getDay() + 6) % 7);
    else { next.setDate(1); next.setMonth(next.getMonth() + (e.key === "PageUp" ? -1 : 1)); }
    const value = iso(next); if (!allowed(value)) return;
    keyboardFocus.current = true;
    setFocusDay(value); setMonth(next);
  }
  const today = iso(new Date());
  // Filters without a visible label name the field in the small line.
  const tag = placeholder || props["aria-label"];
  const filled = /^\d{4}-\d{2}-\d{2}$/.test(props.value || "");
  return <span className={cx("picker-date relative inline-block min-w-0 max-w-full align-middle has-disabled:opacity-60", className)}>
    <input {...props} data-open={anchor ? "" : undefined} className={cx(control, toolbarControl, "cursor-pointer pl-[44px] pr-8 text-transparent caret-transparent [&::-webkit-datetime-edit]:opacity-0 data-open:border-brand data-open:shadow-[inset_0_0_0_1px_var(--k-brand),var(--shadow-ring)]")} type="date" aria-haspopup="dialog" aria-controls={anchor ? id : undefined} onChange={onChange} onClick={e => { e.preventDefault(); if (!anchor) open(e.currentTarget); }} onKeyDown={e => { if (["Enter", " "].includes(e.key) || (e.altKey && e.key === "ArrowDown")) { e.preventDefault(); open(e.currentTarget, true); } }} />
    <span className="pointer-events-none absolute inset-y-0 left-2 flex items-center" aria-hidden="true">
      <span className="grid size-7 place-items-center rounded-[9px] bg-brand-soft text-brand"><CalendarDays size={15} /></span>
    </span>
    {/* Drawn with ::before/::after so the date is not part of a wrapping
        <label>'s text (the input keeps its label as its name). */}
    <span
      className={cx(
        "pointer-events-none absolute inset-y-0 left-[44px] right-8 flex min-w-0 flex-col justify-center leading-tight",
        "before:min-w-0 before:truncate before:text-[11px] before:font-medium before:text-fg-3 before:content-[attr(data-top)]",
        "after:min-w-0 after:truncate after:text-[14px] after:content-[attr(data-main)]",
        filled ? "after:font-semibold after:tabular-nums after:text-fg" : "after:text-fg-3",
      )}
      data-top={filled ? (tag ? `${tag} · ${dayName(props.value, "short")}` : dayName(props.value)) : ""}
      data-main={filled ? dayText(props.value) : placeholder || "Select date"}
      aria-hidden="true"
    />
    <ChevronDown size={16} className={cx("pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-fg-3 transition-transform duration-200", anchor && "rotate-180 text-brand")} aria-hidden="true"/>
    {anchor && <PickerPanel anchor={anchor} onClose={close} className="calendar-panel" id={id} role="dialog" label="Choose date">
      <div className="mb-3 flex gap-2 [&>span]:flex-1 [&>span]:rounded-lg [&>span]:border [&>span]:border-line [&>span]:px-1 [&>span]:py-1.5 [&>span]:text-center [&>span]:text-xs [&>.selected]:border-brand [&>.selected]:ring-2 [&>.selected]:ring-brand/20">{rangeStart || rangeEnd ? <><span className={rangeStart === anchor.value ? "selected" : ""}>{rangeStart || "Start date"}</span><span className={rangeEnd === anchor.value ? "selected" : ""}>{rangeEnd || "End date"}</span></> : <span className="selected">{anchor.value || "Choose a date"}</span>}</div>
      <header className="mb-3 flex items-center justify-between gap-1.5 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center [&>button]:rounded-lg [&>button]:border [&>button]:border-line [&>button]:bg-surface [&>button:hover:enabled]:bg-surface-3 [&>button:disabled]:opacity-30"><button type="button" aria-label={view === "months" ? "Previous year" : "Previous month"} disabled={view === "months" ? props.min && `${year - 1}-12-31` < props.min : props.min && iso(new Date(year,index,0,12)) < props.min} onClick={() => moveMonth(view === "months" ? -12 : -1)}><ChevronLeft size={16}/></button><button type="button" className="!size-auto min-h-11 flex-1 !border-0 !bg-transparent px-2 font-semibold text-fg hover:!bg-surface-3" aria-expanded={view === "months"} aria-label={view === "months" ? "Back to days" : "Choose month and year"} onClick={() => setView(view === "months" ? "days" : "months")}><span className="inline-flex items-center gap-1.5">{view === "months" ? year : month.toLocaleDateString("en-IN",{month:"long",year:"numeric"})}<ChevronDown size={15} className={cx("text-fg-3 transition-transform duration-200", view === "months" && "rotate-180")} /></span></button><button type="button" aria-label={view === "months" ? "Next year" : "Next month"} disabled={view === "months" ? props.max && `${year + 1}-01-01` > props.max : props.max && iso(new Date(year,index+1,1,12)) > props.max} onClick={() => moveMonth(view === "months" ? 12 : 1)}><ChevronRight size={16}/></button></header>
      {view === "months" ? <div className="grid grid-cols-3 gap-2 py-1" role="group" aria-label={`Months of ${year}`}>{Array.from({length:12},(_,i)=>{const first=iso(new Date(year,i,1,12)), last=iso(new Date(year,i+1,0,12)), off=(props.min&&last<props.min)||(props.max&&first>props.max), current=i===index, now=today.slice(0,7)===first.slice(0,7);return <button type="button" key={i} disabled={off} aria-pressed={current} onClick={()=>{setMonth(new Date(year,i,1,12));setView("days");}} className={cx("min-h-12 rounded-[10px] text-[14px] font-semibold transition-colors hover:enabled:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-30", current ? "bg-brand text-on-brand hover:enabled:bg-brand" : "text-fg", !current && now && "ring-1 ring-inset ring-fg-3")}>{new Date(2024,i,1).toLocaleDateString("en-IN",{month:"short"})}</button>;})}</div> : <>
      <div className="grid grid-cols-7" aria-hidden="true">{["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(d=><span key={d} className="pb-2 pt-1 text-center text-[10px] font-semibold uppercase text-fg-3">{d}</span>)}</div>
      <div className="calendar-grid grid grid-cols-7" role="group" aria-label={month.toLocaleDateString("en-IN",{month:"long",year:"numeric"})}>{days.map(date=>{const value=iso(date), selected=value===anchor.value, inRange=rangeStart&&rangeEnd&&value>=rangeStart&&value<=rangeEnd, endpoint=inRange&&(value===rangeStart||value===rangeEnd);return <button type="button" id={`${id}-${value}`} key={value} disabled={!allowed(value)} tabIndex={value===focusDay?0:-1} aria-label={date.toLocaleDateString("en-IN",{day:"numeric",month:"long",year:"numeric"})} aria-pressed={selected} aria-current={value===today?"date":undefined} className={cx("min-h-11 min-w-0 rounded-[10px] p-0 tabular-nums max-md:min-h-[50px] max-md:text-[16px] transition-colors hover:enabled:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-30", date.getMonth()!==index ? "outside-month text-fg-3" : "text-fg", inRange && "in-range rounded-none bg-brand-soft", selected||endpoint ? "selected rounded-md! bg-brand! font-bold text-on-brand!" : value===today && "ring-1 ring-inset ring-fg-3")} onKeyDown={e=>dayKeys(e,date)} onClick={()=>select(value)}>{date.getDate()}</button>;})}</div>
      </>}
      <footer className="mt-2.5 flex justify-between border-t border-line pt-2 [&>button]:min-h-11 [&>button]:rounded-md [&>button]:px-3 [&>button]:font-semibold [&>button]:text-brand-fg [&>button:hover:enabled]:bg-surface-3 [&>button:disabled]:opacity-30"><button type="button" disabled={props.required} onClick={()=>select("")}>Clear</button><button type="button" disabled={!allowed(today)} onClick={()=>select(today)}>Today</button></footer>
    </PickerPanel>}
  </span>;
}
