"use client";
import Select from "@/components/ui/select";
import DateInput from "@/components/ui/date-input";
import { useState } from "react";
import { subDays, startOfWeek, startOfMonth, format } from "date-fns";
import { businessDate } from "@/lib/dates";
import Modal from "@/components/modal";
import { AlertCircle, AlertTriangle, Inbox, RotateCw } from "lucide-react";
import { useDelayed } from "@/components/ui/use-media";
import { btn, cx, label, control, pageLead, pageTitle } from "@/components/ui/kit";
// Every page opens with: title, what the page is for, its key actions on the
// right, and optionally a row of controls (`below`). `masthead` is a legacy
// hook some screens and tests still look for.
export function PageHeading({ title, description, children, below }) {
  return (
    <header className="masthead">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 max-md:items-start max-md:gap-x-3">
        <div className="min-w-0 flex-[1_1_320px] max-md:flex-[1_1_160px]">
          <h1 className={pageTitle}>{title}</h1>
          {description && <p className={pageLead}>{description}</p>}
        </div>
        {children && <div className="flex flex-wrap items-center gap-2.5">{children}</div>}
      </div>
      {below && <div className="mt-5">{below}</div>}
    </header>
  );
}
export function Field({ label: labelText, children, ...props }) {
  return (
    <label className={label}>
      {labelText}
      {children || <input className={control} {...props} />}
    </label>
  );
}
// Loading, error and content in one place. The spinner only appears after
// 300ms (DESIGN.md 10), and errors are a danger-tint banner with Retry.
export function Notice({ error, loading, children, retry }) {
  const slow = useDelayed(Boolean(loading));
  if (loading)
    return (
      <div className="flex min-h-40 items-center justify-center gap-3 px-6 py-14 text-fg-2" role="status" aria-label="Loading">
        {slow && (
          <>
            <span className="size-4 animate-spin rounded-full border-2 border-line-strong border-t-brand" aria-hidden="true" />
            Loading…
          </>
        )}
      </div>
    );
  if (error) return <ErrorBanner message={error} retry={retry} className="my-5" />;
  return children;
}
export function ErrorBanner({ message, retry, className = "" }) {
  return (
    <div className={cx("flex flex-wrap items-center gap-3 rounded-card border border-danger/25 bg-danger-soft px-4 py-3.5 text-danger-ink", className)} role="alert">
      <AlertCircle size={20} className="shrink-0" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-[14px] font-medium">{message}</p>
      {retry && (
        <button type="button" className={cx(btn("secondary"), "border-danger/30 text-danger-ink")} onClick={retry}>
          <RotateCw size={16} aria-hidden="true" />
          Try again
        </button>
      )}
    </div>
  );
}
// Empty state (DESIGN.md 7): an icon tile, one line explaining it and the
// main action.
export function EmptyState({
  message = "No records found",
  description,
  icon: Icon = Inbox,
  children,
}) {
  return (
    <div
      className="flex min-h-64 flex-col items-center justify-center gap-2 px-5 py-10 text-center"
      role="status"
    >
      <span className="mb-1.5 grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand-ink" aria-hidden="true">
        <Icon size={26} strokeWidth={1.8} />
      </span>
      <h2 className="font-display text-[18px] font-semibold">{message}</h2>
      {description && <p className="max-w-sm text-[14px] text-fg-2">{description}</p>}
      {children && <div className="mt-3 flex flex-wrap justify-center gap-2.5">{children}</div>}
    </div>
  );
}
export function Pagination({ data, page, setPage, className = "" }) {
  return (
    <footer className={cx("flex items-center justify-end gap-2 border-t border-line px-4 py-3 text-[13px] text-fg-2 sm:px-5", className)}>
      <span className="mr-auto whitespace-nowrap">
        Page {page} of {Math.max(1, data?.pages || 1)}
        <span className="text-fg-3 max-sm:hidden"> ({data?.total || 0} records)</span>
      </span>
      <button
        className={btn("secondary", "sm")}
        disabled={page <= 1}
        onClick={() => setPage(page - 1)}
      >
        Previous
      </button>
      <button
        className={btn("secondary", "sm")}
        disabled={page >= (data?.pages || 1)}
        onClick={() => setPage(page + 1)}
      >
        Next
      </button>
    </footer>
  );
}
// Confirm dialog for destructive actions (DESIGN.md 7): icon tile, title,
// one-line consequence, Cancel next to the red action.
export function ConfirmModal({ title, message, onConfirm, onClose, pending, confirmLabel = "Confirm", pendingLabel = "Working…", icon }) {
  return (
    <Modal
      alert
      title={title}
      description={message}
      icon={icon || <AlertTriangle size={22} />}
      closable={!pending}
      onClose={pending ? () => {} : onClose}
    >
      <footer className="flex gap-2.5 px-6 pb-6 pt-4">
        <button className={cx(btn("secondary"), "min-h-12 flex-1 text-[15px]")} disabled={pending} onClick={onClose} autoFocus>
          Cancel
        </button>
        <button className={cx(btn("danger"), "min-h-12 flex-1 text-[15px] font-bold")} disabled={pending} onClick={onConfirm}>
          {pending ? pendingLabel : confirmLabel}
        </button>
      </footer>
    </Modal>
  );
}
export function DateRangePicker({ value, onChange }) {
  const [preset, setPreset] = useState("today");
  function choose(key) {
    setPreset(key);
    const now = new Date(`${businessDate()}T12:00:00`);
    let from = now,
      to = now;
    if (key === "yesterday") from = to = subDays(now, 1);
    if (key === "week") from = startOfWeek(now, { weekStartsOn: 1 });
    if (key === "7days") from = subDays(now, 6);
    if (key === "month") from = startOfMonth(now);
    if (key !== "custom")
      onChange({
        from: format(from, "yyyy-MM-dd"),
        to: format(to, "yyyy-MM-dd"),
      });
  }
  return (
    <div className="flex flex-wrap gap-2.5 [&>*]:min-w-[130px] [&>*]:flex-1">
      <Select
        aria-label="Date range"
        value={preset}
        onChange={(e) => choose(e.target.value)}
      >
        <option value="today">Today</option>
        <option value="yesterday">Yesterday</option>
        <option value="7days">Last 7 days</option>
        <option value="week">This week</option>
        <option value="month">This month</option>
        <option value="custom">Custom range</option>
      </Select>
      <DateInput
        aria-label="From date"
        type="date"
        value={value.from}
        rangeStart={value.from}
        rangeEnd={value.to}
        max={value.to || undefined}
        onChange={(e) => {
          setPreset("custom");
          onChange({ ...value, from: e.target.value });
        }}
      />
      <DateInput
        aria-label="To date"
        type="date"
        value={value.to}
        rangeStart={value.from}
        rangeEnd={value.to}
        min={value.from || undefined}
        onChange={(e) => {
          setPreset("custom");
          onChange({ ...value, to: e.target.value });
        }}
      />
    </div>
  );
}
