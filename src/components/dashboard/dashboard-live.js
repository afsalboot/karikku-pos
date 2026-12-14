"use client";
// The "live" dashboard pieces (TabDashboardLive): insights, daily target,
// cash drawer, busy hours and staff. Figures come from /dashboard and the
// comparison summary; nothing here changes how totals are calculated.
import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Lightbulb } from "lucide-react";
import Modal from "@/components/modal";
import { api, formatCurrency as currency } from "@/lib/client";
import { badge, btn, control, cx, hint, label, modalBody, modalFooter } from "@/components/ui/kit";
import { ChangeChip, DashboardCard, DashboardEmpty, muted } from "./dashboard-cards";
import AnimatedNumber from "@/components/ui/animated-number";

export const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const hourName = (hour) => `${hour % 12 || 12} ${hour % 24 < 12 ? "am" : "pm"}`;
const span = (from, to) => {
  const a = hourName(from), b = hourName(to);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)}–${b}` : `${a} – ${b}`;
};
const timeOf = (minutes) => hourName(Math.floor(minutes / 60)).replace(" ", `:${String(minutes % 60).padStart(2, "0")} `);
const clock = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
const percent = (now, before) => (before ? Math.round(((now - before) / before) * 100) : null);

// Minutes since midnight in India Standard Time.
export function istMinutes(date = new Date()) {
  const [h, m] = clock.format(date).split(":").map(Number);
  return (h % 24) * 60 + m;
}

function Insight({ title, text }) {
  return (
    <div className="flex min-w-[220px] flex-1 basis-[220px] items-start gap-2.5 rounded-[14px] border border-line bg-surface px-3.5 py-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-warning-soft text-warning" aria-hidden="true">
        <Lightbulb size={17} />
      </span>
      <div className="min-w-0">
        <p className="text-[14px] font-bold leading-snug">{title}</p>
        <p className="text-xs leading-snug text-fg-2">{text}</p>
      </div>
    </div>
  );
}

// Up to three plain-language observations about today.
export function Insights({ hourly, products, previousProducts, compareLabel, busyHours, weekday, nowHour }) {
  const items = [];
  const best = [...hourly].sort((a, b) => b.sales - a.sales)[0];
  if (best?.sales > 0)
    items.push({ title: `Best hour so far: ${span(best._id, best._id + 1)}`, text: `${currency(best.sales)} in ${best.orders} bill${best.orders === 1 ? "" : "s"}` });
  if (previousProducts) {
    const up = products
      .map((p) => ({ ...p, change: percent(p.revenue, previousProducts.find((q) => q._id === p._id)?.revenue) }))
      .filter((p) => p.change > 0 && p.quantity >= 2)
      .sort((a, b) => b.change - a.change)[0];
    if (up) items.push({ title: `${up.name} is up ${up.change}%`, text: `${compareLabel} at this time` });
    else if (products[0]) items.push({ title: `${products[0].name} leads today`, text: `${products[0].quantity} sold so far` });
  }
  const day = (busyHours || []).filter((row) => row.day === weekday + 1);
  if (day.length) {
    const by = (hour) => day.find((row) => row.hour === hour)?.sales || 0;
    let peak = null;
    for (let hour = 0; hour < 23; hour++) {
      const value = by(hour) + by(hour + 1);
      if (value > 0 && (!peak || value > peak.value)) peak = { hour, value };
    }
    if (peak && peak.hour > nowHour)
      items.push({ title: "Busy time coming", text: `${weekdays[weekday]}s peak ${span(peak.hour, peak.hour + 2)} · keep change ready` });
    else if (peak)
      items.push({ title: `${weekdays[weekday]} peak was ${span(peak.hour, peak.hour + 2)}`, text: "Based on the last four weeks" });
  }
  if (!items.length) return null;
  return (
    <section aria-label="Insights" className="flex flex-wrap gap-3 max-md:order-3 md:col-span-2">
      {items.map((item) => <Insight key={item.title} {...item} />)}
    </section>
  );
}

function TargetEditor({ value, onClose, onSaved }) {
  const [amount, setAmount] = useState(value ? String(value) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function save(event) {
    event.preventDefault();
    const target = Math.round(Number(amount || 0));
    if (!Number.isFinite(target) || target < 0) return setError("Enter an amount of ₹0 or more");
    setSaving(true);
    try {
      // Settings save as one validated document: send the current settings back
      // with only the target changed.
      const current = await api("/settings");
      await api("/settings", { method: "PATCH", body: { ...current, dailyTarget: target } });
      toast.success(target ? "Daily target saved" : "Daily target removed");
      onSaved();
      onClose();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal title="Daily target" description="The sales figure you aim for each business day." onClose={onClose}>
      <form onSubmit={save}>
        <div className={modalBody}>
          <label className={label}>
            Target amount (₹)
            <input className={control} inputMode="numeric" type="number" min="0" step="1" autoFocus value={amount} onChange={(e) => { setAmount(e.target.value); setError(""); }} aria-invalid={Boolean(error)} />
            <span className={hint}>Leave empty or 0 to hide the target.</span>
          </label>
          {error && <p className="text-[13px] font-medium text-danger" role="alert">{error}</p>}
        </div>
        <div className={modalFooter}>
          <button type="button" className={btn("secondary")} onClick={onClose}>Cancel</button>
          <button className={btn("primary")} disabled={saving}>{saving ? "Saving…" : "Save target"}</button>
        </div>
      </form>
    </Modal>
  );
}

// Ring with the share of the target reached; it sweeps in on load and turns
// mango once the target is reached (DESIGN.md 12).
function TargetRing({ progress, reached }) {
  const r = 58, c = 2 * Math.PI * r;
  return (
    <div
      className="relative size-[112px] shrink-0 sm:size-[132px]"
      role="progressbar"
      aria-label="Daily target progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress)}
    >
      <svg viewBox="0 0 132 132" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="66" cy="66" r={r} fill="none" stroke="var(--k-surface-3)" strokeWidth="14" />
        <circle
          cx="66"
          cy="66"
          r={r}
          fill="none"
          stroke={reached ? "var(--k-accent)" : "var(--k-brand)"}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - progress / 100)}
          className="animate-target-ring"
          style={{ "--ring-from": c }}
        />
      </svg>
      <span className="absolute inset-0 grid place-content-center text-center">
        <strong className="font-display text-[22px] font-bold leading-none tabular-nums sm:text-[26px]"><AnimatedNumber value={`${Math.round(progress)}%`} /></strong>
        <small className="mt-1 text-[11px] text-fg-2">of target</small>
      </span>
    </div>
  );
}

// Progress against the daily target, time left until the usual closing time
// and the projected total at the current pace.
export function DailyTarget({ target, sales, openedAt, usualClose, onSaved }) {
  const [editing, setEditing] = useState(false);
  const now = istMinutes();
  const close = usualClose ?? 22 * 60;
  const open = openedAt ? istMinutes(new Date(openedAt)) : 8 * 60;
  const left = Math.max(0, close - now);
  const elapsed = now - open;
  const projected = elapsed >= 60 && left > 0 ? Math.round(sales * ((close - open) / elapsed)) : null;
  const progress = target ? Math.min(100, (sales / target) * 100) : 0;
  const hoursLeft = left >= 90 ? `about ${Math.round(left / 60)} hours left` : left > 0 ? `${left} min left` : "past usual closing";
  return (
    <DashboardCard
      title="Daily target"
      action={<button type="button" className="-my-2 min-h-11 px-1 text-[13.5px] font-semibold text-brand-fg" onClick={() => setEditing(true)}>{target ? "Edit" : "Set target"}</button>}
    >
      {target ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <TargetRing progress={progress} reached={sales >= target} />
          <div className="grid min-w-[150px] flex-1 gap-1.5">
            <p className="font-display text-[22px] font-bold leading-tight tabular-nums">
              <AnimatedNumber value={currency(sales)} /> <span className="font-sans text-[14px] font-medium text-fg-2">of {currency(target)}</span>
            </p>
            <p className="text-[13px] text-fg-2">
              {sales >= target ? `Target reached · ${currency(sales - target)} over` : `${currency(target - sales)} to go · ${hoursLeft}`}
            </p>
            {projected !== null && sales < target && (
              <span className={cx(badge(projected >= target ? "brand" : "warning"), "mt-1 min-h-7 w-full px-3")}>
                {projected >= target ? "On pace to reach" : "At this pace, about"} {currency(projected)}
              </span>
            )}
            {usualClose !== null && <p className="text-xs text-fg-3">Usual closing time {timeOf(close)}</p>}
          </div>
        </div>
      ) : (
        <div className="grid gap-2">
          <p className="font-display text-[22px] font-bold tabular-nums"><AnimatedNumber value={currency(sales)} /></p>
          <p className={muted}>Set a daily sales target to track progress and pace through the day.</p>
        </div>
      )}
      {editing && <TargetEditor value={target} onClose={() => setEditing(false)} onSaved={onSaved} />}
    </DashboardCard>
  );
}

// The drawer for the open business day, or the last closing.
export function CashDrawer({ day }) {
  const open = day?.status === "OPEN";
  const rows = !day
    ? []
    : open
      ? [
          ["Opening cash", day.openingCash, ""],
          ["+ Cash sales", day.cashSales, "text-success"],
          ...(day.cashIn ? [["+ Cash added", day.cashIn, "text-success"]] : []),
          ["− Cash expenses", day.cashExpenses, "text-danger"],
          ...(day.cashOut ? [["− Cash taken out", day.cashOut, "text-danger"]] : []),
          ...(day.cashRefunds ? [["− Earlier bills reversed", day.cashRefunds, "text-danger"]] : []),
        ]
      : [
          ["Cash sales", day.cashSales, ""],
          ["Expected cash", day.expectedCash, ""],
          ["Counted cash", day.actualCash, ""],
        ];
  const total = open ? ["Expected in drawer", day.expectedCash] : day ? ["Difference", day.difference] : null;
  return (
    <DashboardCard
      title="Cash drawer"
      action={
        <span className={badge(open ? "brand" : "neutral")}>
          {!day ? "Day not opened" : open ? `Open since ${clock.format(new Date(day.openedAt || day.createdAt))}` : `Closed ${day.businessDate}`}
        </span>
      }
    >
      {day ? (
        <div className="grid gap-2 text-[14px]">
          {rows.map(([name, value, tone]) => (
            <div key={name} className={cx("flex justify-between gap-3", tone)}>
              <span>{name}</span>
              <span className="tabular-nums">{currency(value ?? 0)}</span>
            </div>
          ))}
          <div className="flex justify-between gap-3 border-t border-line pt-2 font-bold">
            <span>{total[0]}</span>
            <span className="tabular-nums">{currency(total[1] ?? 0)}</span>
          </div>
        </div>
      ) : (
        <p className={muted}>Open a business day to begin tracking cash.</p>
      )}
      <Link href="/day-closing" className={cx(btn("secondary"), "mt-4 w-full")}>
        {open ? "Count and close day" : day ? "View closing summary" : "Open day"}
      </Link>
    </DashboardCard>
  );
}

// Weekday × hour grid of average sales over the last four weeks.
export function BusyHours({ rows }) {
  if (!rows?.length)
    return (
      <DashboardCard title="Busy hours (last 4 weeks)">
        <DashboardEmpty message="Busy hours appear after a few days of sales." />
      </DashboardCard>
    );
  const hours = rows.map((row) => row.hour);
  const first = Math.min(8, ...hours), last = Math.max(21, ...hours);
  const columns = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const max = Math.max(...rows.map((row) => row.sales)) || 1;
  const value = (day, hour) => rows.find((row) => row.day === day && row.hour === hour)?.sales || 0;
  const level = (v) => (v <= 0 ? 1 : Math.min(5, 2 + Math.floor((v / max) * 3.999)));
  const top = [...rows].sort((a, b) => b.sales - a.sales)[0];
  const summary = `Busiest time is ${weekdays[top.day - 1]} ${span(top.hour, top.hour + 1)}`;
  const heat = ["bg-heat-1", "bg-heat-2", "bg-heat-3", "bg-heat-4", "bg-heat-5"];
  return (
    <DashboardCard title="Busy hours (last 4 weeks)">
      <div className="overflow-x-auto">
        <div className="grid min-w-[480px] gap-[3px]" role="img" aria-label={summary}>
          {weekdays.map((name, index) => (
            <div key={name} className="flex items-center gap-[3px]">
              <span className="w-9 shrink-0 text-[11px] text-fg-2">{name.slice(0, 3)}</span>
              {columns.map((hour) => (
                <span key={hour} className={cx("h-[18px] flex-1 rounded-[4px]", heat[level(value(index + 1, hour)) - 1])} title={`${name} ${hourName(hour)}: ${currency(value(index + 1, hour))} on average`} />
              ))}
            </div>
          ))}
          <div className="flex gap-[3px] pl-9 text-[11px] text-fg-3" aria-hidden="true">
            {columns.map((hour) => (
              <span key={hour} className="flex-1">{(hour - first) % 3 === 0 ? hourName(hour).replace(" ", "").replace("m", "") : ""}</span>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-fg-2">
        <span>{summary}</span>
        <span className="inline-flex items-center gap-1.5" aria-hidden="true">
          Quiet {heat.map((c) => <i key={c} className={cx("size-3 rounded-[3px]", c)} />)} Busy
        </span>
      </div>
    </DashboardCard>
  );
}

// "Administrator" → "AD", "Counter 1" → "C1" (TabDashboardLive).
const initials = (name = "") => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words.slice(0, 2).map((w) => w[0]).join("") : (words[0] || "?").slice(0, 2)).toUpperCase();
};

export function StaffToday({ cashiers, today }) {
  return (
    <DashboardCard title={today ? "Staff today" : "Staff"}>
      <div className="grid gap-3">
        {cashiers.slice(0, 6).map((person) => (
          <div key={person._id} className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-[13px] font-bold text-brand-ink" aria-hidden="true">
              {initials(person.name)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold">{person.name}</p>
              <p className="text-xs text-fg-2">{person.orders} bill{person.orders === 1 ? "" : "s"} · avg {currency(person.averageBill)}</p>
            </div>
            <strong className="tabular-nums">{currency(person.sales)}</strong>
          </div>
        ))}
      </div>
      {!cashiers.length && <DashboardEmpty message="No bills in this period." />}
    </DashboardCard>
  );
}

function MiniStat({ label, value, chip }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-[14px] border border-line px-3.5 py-3">
      <span className="text-[12px] text-fg-2">{label}</span>
      <span className="flex items-end justify-between gap-2">
        <strong className="font-display text-[20px] font-semibold leading-none tabular-nums"><AnimatedNumber value={value} /></strong>
        {chip}
      </span>
    </div>
  );
}

export function CustomersLoyalty({ summary, previous }) {
  const change = (key) => {
    const before = previous?.[key];
    if (!before) return null;
    return <ChangeChip value={((summary[key] || 0) - before) / before * 100} good={(summary[key] || 0) >= before} />;
  };
  const share = summary.orders ? Math.round(((summary.customerBills || 0) / summary.orders) * 100) : 0;
  const stamps = summary.stampCardsCompleted || 0;
  const drinks = summary.freeDrinksRedeemed || 0;
  return (
    <DashboardCard title="Customers and loyalty">
      <div className="grid grid-cols-2 gap-2.5">
        <MiniStat label="New customers" value={(summary.newCustomers || 0).toLocaleString("en-IN")} chip={change("newCustomers")} />
        <MiniStat label="Returning" value={(summary.returningCustomers || 0).toLocaleString("en-IN")} chip={change("returningCustomers")} />
        <MiniStat label="Cashback given" value={currency(summary.cashbackGiven || 0)} />
        <MiniStat label="Wallet used" value={currency(summary.walletUsed || 0)} />
      </div>
      <div className="mt-4 flex items-center justify-between text-[13px]">
        <span className="text-fg-2">Bills with a customer</span>
        <strong className="tabular-nums">{share}%</strong>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-3">
        <span className="block h-full rounded-full bg-brand" style={{ width: `${share}%` }} />
      </div>
      <p className="mt-3 text-[13px] text-fg-2">
        {stamps} stamp card{stamps === 1 ? "" : "s"} completed today · {drinks} free drink{drinks === 1 ? "" : "s"} redeemed
      </p>
    </DashboardCard>
  );
}
