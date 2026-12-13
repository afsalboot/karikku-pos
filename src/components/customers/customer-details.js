import { useState } from "react";
import { useData } from "@/hooks/useData";
import { formatCurrency, formatDate, formatPhone } from "@/lib/client";
import { paymentLabel } from "@/lib/payments";
import { statusLabel } from "../sales/history-utils";
import RecordPagination from "../ui/record-pagination";
import { CalendarCheck, Cake, Check } from "lucide-react";
import { ErrorBanner } from "../ui/shared";
import { badge, btn, cx, skeleton } from "@/components/ui/kit";

const stats =
  "grid grid-cols-2 gap-x-3 gap-y-3 rounded-card bg-surface-2 p-3.5 [&>div]:flex [&>div]:flex-col [&>div]:gap-0.5 [&_span]:text-[12px] [&_span]:text-fg-2 [&_strong]:text-[15px] [&_strong]:font-semibold [&_strong]:tabular-nums";
export function CustomerSkeleton() {
  return (
    <div
      className="flex flex-col gap-3 p-5 sm:p-6"
      aria-label="Loading customer details"
      role="status"
    >
      {Array.from({ length: 5 }, (_, i) => (
        <span className={cx(skeleton, i === 0 ? "h-28" : "h-14")} key={i} />
      ))}
    </div>
  );
}
export default function CustomerDetails({
  id,
  full,
  onFull,
  onSale,
  version = 0,
}) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const result = useData(
    `/customers/${id}?page=${full ? page : 1}&limit=${full ? limit : 5}&v=${version}`,
  );
  const d = result.data;
  if (result.loading) return <CustomerSkeleton />;
  if (result.error)
    return (
      <div className="p-4">
        <ErrorBanner message={result.error} retry={result.refresh} />
      </div>
    );
  const loyalty = d?.customer.loyalty || {};
  const program = d?.program || {};
  const required = program.stamp?.required || 5;
  const stamps = Math.min(required, loyalty.stampCount || 0);
  const rewards = loyalty.availableStampRewards || 0;
  const visit = program.visit;
  const birthday = program.birthday;
  const reward = (type, value) => (type === "PERCENTAGE_DISCOUNT" ? `${value}% off` : type === "WALLET" ? `${formatCurrency(value)} wallet credit` : `${formatCurrency(value)} off`);
  const birthDate = d?.customer.dateOfBirth
    ? new Date(d.customer.dateOfBirth).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" })
    : null;
  return (
    d && (
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-center gap-3.5">
          <span
            className="inline-grid size-14 shrink-0 place-items-center rounded-full bg-brand text-[18px] font-bold text-on-brand"
            aria-hidden="true"
          >
            {(d.customer.name || "Customer")
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((w) => w[0].toUpperCase())
              .join("")}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-display text-[20px] font-semibold leading-tight">
              {d.customer.name || "Customer"}
            </h2>
            <p className="text-[14px] tabular-nums text-fg-2">
              {formatPhone(d.customer.phone)}
            </p>
          </div>
          <span className={badge(d.summary.orders > 1 ? "brand" : "neutral")}>
            {d.summary.orders > 1 ? "Returning" : "New"}
          </span>
        </div>
        <section
          className="flex flex-col gap-2 rounded-[20px] bg-rail p-[18px] text-white"
          aria-label="Wallet"
        >
          <span className="text-[13px] text-rail-fg">Wallet balance</span>
          <strong className="font-display text-[40px] font-bold leading-none tabular-nums">
            {formatCurrency(loyalty.walletBalance || 0)}
          </strong>
          <span className="text-[13px] text-rail-fg">
            {d.summary.orders} {d.summary.orders === 1 ? "visit" : "visits"} ·{" "}
            {formatCurrency(d.summary.totalSpent)} spent
          </span>
        </section>
        {program.stamp !== null && (
        <section className="flex flex-col gap-2.5 rounded-card border border-line bg-surface px-4 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[15px] font-bold">Stamp card</h3>
            {rewards > 0 ? (
              <span className={badge("warning")}>
                {rewards === 1 ? "Reward ready" : `${rewards} rewards ready`}
              </span>
            ) : (
              <span className="text-[13px] font-semibold text-fg-2">
                {stamps} of {required}
              </span>
            )}
          </div>
          <div
            className="flex flex-wrap gap-2"
            role="img"
            aria-label={`${stamps} of ${required} stamps`}
          >
            {Array.from({ length: required }, (_, i) => i).map((i) => (
              <span
                key={i}
                className={cx(
                  "grid size-11 shrink-0 place-items-center rounded-full",
                  i < stamps
                    ? "bg-brand text-on-brand"
                    : "border-2 border-dashed border-line-strong text-fg-3",
                )}
              >
                {i < stamps ? (
                  <Check size={20} strokeWidth={2.6} />
                ) : (
                  <span className="text-[13px] font-semibold">{i + 1}</span>
                )}
              </span>
            ))}
          </div>
        </section>
        )}
        {visit && (
          <section className="flex items-start gap-3 rounded-card border border-line bg-surface px-4 py-3.5" aria-label="Visit streak">
            <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand" aria-hidden="true">
              <CalendarCheck size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-[15px] font-bold">Visit streak</h3>
                <span className="text-[13px] font-semibold tabular-nums text-fg-2">
                  {visit.count} of {visit.required}
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden="true">
                <span className="block h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (visit.count / visit.required) * 100)}%` }} />
              </div>
              <p className="mt-1.5 text-[12px] text-fg-2">
                {visit.deadline
                  ? `${Math.max(0, visit.required - visit.count)} more by ${new Date(visit.deadline).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })} for ${reward(visit.rewardType, visit.rewardValue)}`
                  : `${visit.required} visits within ${visit.periodDays} days earn ${reward(visit.rewardType, visit.rewardValue)}`}
              </p>
            </div>
          </section>
        )}
        {birthday && (
          <section className="flex items-start gap-3 rounded-card border border-line bg-surface px-4 py-3.5" aria-label="Birthday reward">
            <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-warning-soft text-warning" aria-hidden="true">
              <Cake size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-[15px] font-bold">Birthday reward</h3>
                {birthday.available ? (
                  <span className={badge("warning")}>Reward ready</span>
                ) : birthday.usedThisYear ? (
                  <span className={badge("neutral")}>Used this year</span>
                ) : null}
              </div>
              <p className="mt-1 text-[12px] text-fg-2">
                {birthDate
                  ? birthday.available
                    ? `Birthday ${birthDate} · ${reward(birthday.rewardType, birthday.rewardValue)} at checkout after checking proof`
                    : `Birthday ${birthDate} · ${reward(birthday.rewardType, birthday.rewardValue)} in their birthday ${birthday.availability === "DAY" ? "day" : birthday.availability === "MONTH" ? "month" : "week"}`
                  : "No birthday saved. The reward can still be given at checkout after checking proof."}
              </p>
            </div>
          </section>
        )}
        <div className={stats}>
          {[
            ["Average bill", formatCurrency(d.summary.averageOrder)],
            [
              "Last purchase",
              d.summary.lastPurchase
                ? formatDate(d.summary.lastPurchase)
                : "No purchases",
            ],
            ["Rewards earned", formatCurrency(loyalty.lifetimeEarned || 0)],
            ["Rewards used", formatCurrency(loyalty.lifetimeRedeemed || 0)],
          ].map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
        <p className="-mt-2 text-[12px] text-fg-2">
          Totals count paid sales only. Cancelled and refunded sales stay in the
          history.
        </p>
        <section className="overflow-hidden rounded-card border border-line bg-surface">
          <h3 className="border-b border-line-soft px-4 py-3 text-[15px] font-bold">
            {full ? "Purchase history" : "Recent purchases"}
          </h3>
          <div className="flex flex-col divide-y divide-line-soft">
            {d.items.map((s) => (
              <button
                type="button"
                className="flex min-h-15 items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-2"
                key={s._id}
                onClick={() => onSale(s._id)}
              >
                <div className="flex min-w-0 flex-col">
                  <strong className="text-[14px] font-semibold">
                    {s.invoiceNumber}
                  </strong>
                  <small className="text-[12px] text-fg-2">
                    {formatDate(s.createdAt)} ·{" "}
                    {s.items.reduce((n, i) => n + i.quantity, 0)} items ·{" "}
                    {paymentLabel(s.paymentMethod)}
                  </small>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <strong className="text-[14px] tabular-nums">
                    {formatCurrency(s.total)}
                  </strong>
                  {s.status !== "COMPLETED" && (
                    <span
                      className={badge(
                        s.status === "REFUNDED" ? "warning" : "danger",
                      )}
                    >
                      {statusLabel(s.status)}
                    </span>
                  )}
                </div>
              </button>
            ))}
            {!d.items.length && (
              <p className="px-4 py-3 text-[13px] text-fg-2">
                No purchases found.
              </p>
            )}
          </div>
          {full && (
            <RecordPagination
              data={d}
              page={page}
              setPage={setPage}
              limit={limit}
              setLimit={setLimit}
              label="purchases"
            />
          )}
        </section>
        {!full && (
          <button
            className={cx(btn("secondary"), "customer-full-history min-h-12")}
            onClick={onFull}
          >
            View Full Purchase History
          </button>
        )}
      </div>
    )
  );
}
