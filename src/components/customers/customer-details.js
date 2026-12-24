import { useState } from "react";
import { toast } from "sonner";
import { useData } from "@/hooks/useData";
import { formatCurrency, formatPhone } from "@/lib/client";
import { shortDate } from "@/lib/dates";
import { statusLabel, saleDay, saleDate, ago } from "../sales/history-utils";
import { PayTile } from "../sales/sale-bits";
import RecordPagination from "../ui/record-pagination";
import { Initials } from "../ui/action-menu";
import { Award, CalendarCheck, Cake, Check, Copy, Pencil, Phone, Stamp, ReceiptText, ChevronRight } from "lucide-react";
import { ErrorBanner } from "../ui/shared";
import { badge, btn, cx, iconBtn, skeleton } from "@/components/ui/kit";

export function CustomerSkeleton() {
  return (
    <div className="flex flex-col gap-3 p-5 sm:p-6" aria-label="Loading customer details" role="status">
      {Array.from({ length: 5 }, (_, i) => (
        <span className={cx(skeleton, i === 0 ? "h-28" : "h-14")} key={i} />
      ))}
    </div>
  );
}
function Card({ icon: Icon, tone = "brand", title, aside, children, label }) {
  return (
    <section className="flex flex-col gap-2.5 rounded-card border border-line bg-surface px-4 py-3.5" aria-label={label}>
      <div className="flex items-center gap-2.5">
        <span className={cx("grid size-8 shrink-0 place-items-center rounded-[10px]", tone === "warning" ? "bg-warning-soft text-warning" : "bg-brand-soft text-brand")} aria-hidden="true">
          <Icon size={16} />
        </span>
        <h3 className="flex-1 text-[15px] font-bold">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

// A customer's card: who they are, wallet, rewards progress, the numbers,
// then their bills. `full` shows every bill with paging.
export default function CustomerDetails({ id, full, onFull, onSale, onEdit, version = 0 }) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const result = useData(`/customers/${id}?page=${full ? page : 1}&limit=${full ? limit : 5}&v=${version}`);
  const d = result.data;
  if (result.loading) return <CustomerSkeleton />;
  if (result.error)
    return (
      <div className="p-4">
        <ErrorBanner message={result.error} retry={result.refresh} />
      </div>
    );
  if (!d) return null;
  const c = d.customer;
  const loyalty = c.loyalty || {};
  const program = d.program || {};
  const required = program.stamp?.required || 5;
  const stamps = Math.min(required, loyalty.stampCount || 0);
  const rewards = loyalty.availableStampRewards || 0;
  const visit = program.visit;
  const birthday = program.birthday;
  const { tier, expiring } = program;
  const digits = String(c.phone || "").replace(/\D/g, "");
  const reward = (type, value) => (type === "PERCENTAGE_DISCOUNT" ? `${value}% off` : type === "WALLET" ? `${formatCurrency(value)} wallet credit` : `${formatCurrency(value)} off`);
  const birthDate = c.dateOfBirth ? new Date(c.dateOfBirth).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" }) : null;
  const returning = d.summary.orders > 1;
  return (
    <div className="flex min-h-full flex-col">
      <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
        {!full && (
          <>
            <header className="flex items-center gap-3.5">
              <Initials name={c.name} size="lg" className="bg-brand text-on-brand" />
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-display text-[21px] font-semibold leading-tight">{c.name || "Customer"}</h2>
                <p className="text-[14px] tabular-nums text-fg-2">{formatPhone(c.phone)}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <span className={badge(returning ? "brand" : "neutral")}>{returning ? "Returning" : "New"}</span>
                  {tier && <span className={badge(tier.name === "Bronze" ? "neutral" : "info")}>{tier.name} member</span>}
                  {(rewards > 0 || birthday?.available) && <span className={badge("warning")}>Reward ready</span>}
                </div>
              </div>
              {onEdit && (
                <button type="button" className={cx(iconBtn, "border border-line")} aria-label="Edit customer" onClick={() => onEdit(c)}>
                  <Pencil size={18} aria-hidden="true" />
                </button>
              )}
            </header>
            {digits && (
              <div className="grid grid-cols-2 gap-2.5">
                <a href={`tel:${digits}`} className={btn("secondary")}>
                  <Phone size={16} aria-hidden="true" />
                  Call
                </a>
                <button
                  type="button"
                  className={btn("secondary")}
                  onClick={() =>
                    navigator.clipboard?.writeText(digits).then(
                      () => toast.success("Phone number copied"),
                      () => toast.error("Could not copy"),
                    )
                  }
                >
                  <Copy size={16} aria-hidden="true" />
                  Copy number
                </button>
              </div>
            )}
            <section className="relative flex flex-col gap-1.5 overflow-hidden rounded-[20px] bg-rail p-[18px] text-white" aria-label="Wallet">
              <span className="pointer-events-none absolute -right-8 -top-10 size-36 rounded-full bg-white/5" aria-hidden="true" />
              <span className="text-[13px] text-rail-fg">Wallet balance</span>
              <strong className="font-display text-[38px] font-bold leading-none tabular-nums">{formatCurrency(loyalty.walletBalance || 0)}</strong>
              <span className="text-[13px] text-rail-fg">
                Earned {formatCurrency(loyalty.lifetimeEarned || 0)} · used {formatCurrency(loyalty.lifetimeRedeemed || 0)}{loyalty.lifetimeExpired > 0 && ` · expired ${formatCurrency(loyalty.lifetimeExpired)}`}
              </span>
              {expiring?.wallet && <span className="text-[13px] font-semibold text-white">{formatCurrency(expiring.wallet.amount)} expires soon: use it by {shortDate(expiring.wallet.by)}</span>}
            </section>
            <dl className="grid grid-cols-2 gap-2 [&>div]:rounded-card [&>div]:border [&>div]:border-line [&>div]:px-3.5 [&>div]:py-3 [&_dt]:text-[12px] [&_dt]:text-fg-2 [&_dd]:m-0 [&_dd]:text-[17px] [&_dd]:font-semibold [&_dd]:tabular-nums">
              <div>
                <dt>Visits</dt>
                <dd>{d.summary.orders}</dd>
              </div>
              <div>
                <dt>Total spent</dt>
                <dd>{formatCurrency(d.summary.totalSpent)}</dd>
              </div>
              <div>
                <dt>Average bill</dt>
                <dd>{formatCurrency(d.summary.averageOrder)}</dd>
              </div>
              <div>
                <dt>Last visit</dt>
                <dd>{d.summary.lastPurchase ? ago(d.summary.lastPurchase) : "Never"}</dd>
              </div>
            </dl>
            {tier && (
              <Card icon={Award} title="Member tier" label="Member tier" aside={<span className="text-[13px] font-semibold text-fg-2">{tier.name}</span>}>
                <p className="text-[12px] text-fg-2">
                  {formatCurrency(tier.spent)} spent in the last 12 months. {tier.next ? `${formatCurrency(tier.remaining)} more for ${tier.next}.` : "This is the top tier."}
                  {tier.extraCashback > 0 && ` Gets ${tier.extraCashback}% extra cashback.`}
                </p>
              </Card>
            )}
            {program.stamp != null && program.enabled !== false && (
              <Card
                icon={Stamp}
                title="Stamp card"
                aside={
                  rewards > 0 ? (
                    <span className={badge("warning")}>{rewards === 1 ? "Reward ready" : `${rewards} rewards ready`}</span>
                  ) : (
                    <span className="text-[13px] font-semibold text-fg-2">
                      {stamps} of {required}
                    </span>
                  )
                }
              >
                <div className="flex flex-wrap gap-2" role="img" aria-label={`${stamps} of ${required} stamps`}>
                  {Array.from({ length: required }, (_, i) => i).map((i) => (
                    <span key={i} className={cx("grid size-11 shrink-0 place-items-center rounded-full", i < stamps ? "bg-brand text-on-brand" : "border-2 border-dashed border-line-strong text-fg-3")}>
                      {i < stamps ? <Check size={20} strokeWidth={2.6} /> : <span className="text-[13px] font-semibold">{i + 1}</span>}
                    </span>
                  ))}
                </div>
                {rewards > 0 && expiring?.stamp && <p className="text-[12px] text-fg-2">Free drink: use by {shortDate(expiring.stamp.by)}</p>}
              </Card>
            )}
            {visit && (
              <Card icon={CalendarCheck} title="Visit streak" label="Visit streak" aside={<span className="text-[13px] font-semibold tabular-nums text-fg-2">{visit.count} of {visit.required}</span>}>
                <div className="h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
                  <span className="bar-grow block h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (visit.count / visit.required) * 100)}%` }} />
                </div>
                <p className="text-[12px] text-fg-2">
                  {visit.deadline
                    ? `${Math.max(0, visit.required - visit.count)} more by ${new Date(visit.deadline).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })} for ${reward(visit.rewardType, visit.rewardValue)}`
                    : `${visit.required} visits within ${visit.periodDays} days earn ${reward(visit.rewardType, visit.rewardValue)}`}
                </p>
              </Card>
            )}
            {birthday && (
              <Card
                icon={Cake}
                tone="warning"
                title="Birthday reward"
                label="Birthday reward"
                aside={birthday.available ? <span className={badge("warning")}>Reward ready</span> : birthday.usedThisYear ? <span className={badge("neutral")}>Used this year</span> : null}
              >
                <p className="text-[12px] text-fg-2">
                  {birthDate
                    ? birthday.available
                      ? `Birthday ${birthDate} · ${reward(birthday.rewardType, birthday.rewardValue)} at checkout after checking proof`
                      : `Birthday ${birthDate} · ${reward(birthday.rewardType, birthday.rewardValue)} in their birthday ${birthday.availability === "DAY" ? "day" : birthday.availability === "MONTH" ? "month" : "week"}`
                    : "No birthday saved. The reward can still be given at checkout after checking proof."}
                </p>
              </Card>
            )}
          </>
        )}
        {full && (
          <header className="flex items-center gap-3">
            <Initials name={c.name} />
            <div className="min-w-0 flex-1">
              <h2 className="truncate font-display text-[18px] font-semibold">{c.name || "Customer"}</h2>
              <p className="text-[13px] text-fg-2">
                {d.summary.orders} paid {d.summary.orders === 1 ? "bill" : "bills"} · {formatCurrency(d.summary.totalSpent)}
              </p>
            </div>
          </header>
        )}
        <section className="overflow-hidden rounded-card border border-line bg-surface">
          <h3 className="flex items-center gap-2 border-b border-line-soft px-4 py-3 text-[15px] font-bold">
            <ReceiptText size={16} className="text-fg-2" aria-hidden="true" />
            {full ? "All purchases" : "Recent purchases"}
          </h3>
          <div className="flex flex-col divide-y divide-line-soft">
            {d.items.map((s) => {
              const count = s.items.reduce((n, i) => n + i.quantity, 0);
              return (
                <button type="button" className="flex min-h-15 items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-2" key={s._id} onClick={() => onSale(s._id)}>
                  <PayTile method={s.paymentMethod} size="sm" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <strong className="text-[14px] font-semibold">{s.invoiceNumber}</strong>
                    <small className="truncate text-[12px] text-fg-2">
                      {saleDay(s.createdAt)}, {saleDate(s.createdAt, true)} · {count} {count === 1 ? "item" : "items"}
                    </small>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <strong className={cx("text-[14px] tabular-nums", s.status !== "COMPLETED" && "text-fg-3 line-through")}>{formatCurrency(s.total)}</strong>
                    {s.status !== "COMPLETED" && <span className={badge(s.status === "REFUNDED" ? "warning" : "danger")}>{statusLabel(s.status)}</span>}
                  </div>
                  <ChevronRight size={16} className="shrink-0 text-fg-3" aria-hidden="true" />
                </button>
              );
            })}
            {!d.items.length && <p className="px-4 py-4 text-[13px] text-fg-2">No purchases yet.</p>}
          </div>
          {full && <RecordPagination data={d} page={page} setPage={setPage} limit={limit} setLimit={setLimit} label="purchases" />}
        </section>
        <p className="-mt-1 text-[12px] text-fg-3">Totals count paid bills only. Cancelled and refunded bills stay in the list.</p>
      </div>
      {!full && (
        <footer className="sticky bottom-0 border-t border-line bg-surface px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:px-5">
          <button className={cx(btn("primary"), "customer-full-history min-h-12 w-full")} onClick={onFull}>
            <ReceiptText size={17} aria-hidden="true" />
            See all purchases
          </button>
        </footer>
      )}
    </div>
  );
}
