"use client";
// The "live" dashboard pieces (TabDashboardLive): insights, daily target,
// cash drawer, busy hours and staff. Figures come from /dashboard and the
// comparison summary; nothing here changes how totals are calculated.
import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Clock, Flame, Sparkles, TrendingUp } from "lucide-react";
import Modal from "@/components/modal";
import { api, formatCurrency as currency } from "@/lib/client";
import { badge, btn, control, cx, hint, label, modalBody, modalFooter } from "@/components/ui/kit";
import { DashboardCard, DashboardEmpty, muted } from "./dashboard-cards";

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

function Insight({ icon: Icon, title, text }) {
  return (
    <div className="flex min-w-[220px] flex-1 basis-[220px] items-start gap-2.5 rounded-[14px] border border-line bg-surface px-3.5 py-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-warning-soft text-warning" aria-hidden="true">
        <Icon size={17} />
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
    items.push({ icon: Flame, title: `Best hour so far: ${span(best._id, best._id + 1)}`, text: `${currency(best.sales)} in ${best.orders} bill${best.orders === 1 ? "" : "s"}` });
  if (previousProducts) {
    const up = products
      .map((p) => ({ ...p, change: percent(p.revenue, previousProducts.find((q) => q._id === p._id)?.revenue) }))
      .filter((p) => p.change > 0 && p.quantity >= 2)
      .sort((a, b) => b.change - a.change)[0];
    if (up) items.push({ icon: TrendingUp, title: `${up.name} is up ${up.change}%`, text: `${compareLabel} at this time` });
    else if (products[0]) items.push({ icon: TrendingUp, title: `${products[0].name} leads today`, text: `${products[0].quantity} sold so far` });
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
      items.push({ icon: Clock, title: "Busy time coming", text: `${weekdays[weekday]}s peak ${span(peak.hour, peak.hour + 2)} · keep change ready` });
    else if (peak)
      items.push({ icon: Sparkles, title: `${weekdays[weekday]} peak was ${span(peak.hour, peak.hour + 2)}`, text: "Based on the last four weeks" });
  }
  if (!items.length) return null;
  return (
    <section aria-label="Insights" className="mb-4 flex flex-wrap gap-3">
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
        <div className="grid gap-2">
          <p className="font-display text-[22px] font-bold leading-tight tabular-nums">
            {currency(sales)} <span className="text-[15px] font-medium text-fg-2">of {currency(target)}</span>
          </p>
          <div className="h-2.5 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label="Daily target progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
            <span className="block h-full rounded-full bg-brand" style={{ width: `${progress}%` }} />
          </div>
          <p className={muted}>
            {sales >= target ? `Target reached · ${currency(sales - target)} over` : `${currency(target - sales)} to go · ${hoursLeft}`}
          </p>
          {projected !== null && sales < target && (
            <span className={cx(badge(projected >= target ? "brand" : "warning"), "justify-self-start")}>
              {projected >= target ? "On pace to reach" : "At this pace, about"} {currency(projected)}
            </span>
          )}
          {usualClose !== null && <p className="text-xs text-fg-3">Usual closing time {timeOf(close)}</p>}
        </div>
      ) : (
        <div className="grid gap-2">
          <p className="font-display text-[22px] font-bold tabular-nums">{currency(sales)}</p>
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

export function StaffToday({ cashiers, today }) {
  return (
    <DashboardCard title={today ? "Staff today" : "Staff"}>
      <div className="grid gap-3">
        {cashiers.slice(0, 6).map((person) => (
          <div key={person._id} className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-[13px] font-bold text-brand-ink" aria-hidden="true">
              {(person.name || "?").split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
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
