import { CloudOff, Printer, RotateCcw, Ban, Repeat2, Phone, UserRound, ReceiptText, Wallet, AlertTriangle, PackageMinus, CalendarClock } from "lucide-react";
import { tokenOf } from "@/lib/offline-sale";
import { paymentLabel, salePayments } from "@/lib/payments";
import { refundedTotal } from "@/lib/partial-refund";
import { formatCurrency, formatPhone } from "@/lib/client";
import { Initials } from "@/components/ui/action-menu";
import { saleDate, saleDay } from "./history-utils";
import { PartRefundChip, PayTile, StatusChip, payBar } from "./sale-bits";
import { comboLine } from "@/lib/combos";
import { btn, cx } from "@/components/ui/kit";

const box = "rounded-card border border-line bg-surface";
function Heading({ icon: Icon, children, aside }) {
  return (
    <h4 className="flex items-center gap-2 border-b border-line-soft px-4 py-3 text-[13px] font-semibold text-fg-2">
      <Icon size={15} aria-hidden="true" />
      <span className="flex-1">{children}</span>
      {aside}
    </h4>
  );
}

// The bill, as the drawer shows it: amount and status first, who bought and
// who sold, the items, the money, then print / sell again / refund.
export default function SaleDrawerContent({ sale: s, onPrint, onAction, onDuplicate, admin }) {
  const payments = salePayments(s);
  const count = s.items.reduce((sum, item) => sum + item.quantity, 0);
  const paid = s.status === "COMPLETED";
  const token = tokenOf(s);
  return (
    <div className="sale-drawer-content flex min-h-full flex-col">
      <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
        <section className={cx("relative overflow-hidden rounded-card p-4", paid ? "bg-brand-soft" : s.status === "REFUNDED" ? "bg-warning-soft" : "bg-danger-soft")}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[12px] font-medium text-fg-2">{s.invoiceNumber}{token && ` · Token ${token}`}</p>
              <strong className={cx("figure block text-[32px] font-bold leading-tight tabular-nums text-fg", !paid && "line-through decoration-2 opacity-70")}>{formatCurrency(s.total)}</strong>
              <p className="text-[13px] text-fg-2">
                {saleDay(s.createdAt)}, {saleDate(s.createdAt, true)} · {count} {count === 1 ? "item" : "items"}{s.tableName && ` · ${s.tableName}`}{s.orderType && ` · ${s.orderType}`}
              </p>
            </div>
            {paid && s.refunds?.length ? <PartRefundChip /> : <StatusChip status={s.status} />}
          </div>
          {s.offline && (
            <div className="mt-3 flex items-start gap-2 rounded-control bg-surface/70 px-3 py-2 text-[13px] text-fg">
              <CloudOff size={15} className="mt-0.5 shrink-0 text-fg-2" aria-hidden="true" />
              <div className="min-w-0">
                <p>Taken offline as {s.offline.number}, sent {saleDay(s.offline.sentAt)}, {saleDate(s.offline.sentAt, true)}</p>
                {s.offline.warnings?.length > 0 && (
                  <ul className="mt-1 list-disc pl-4 text-warning">
                    {s.offline.warnings.map((warning) => <li key={warning}>{warning}</li>)}
                  </ul>
                )}
              </div>
            </div>
          )}
          {s.statusReason && (
            <p className="mt-3 flex items-start gap-2 rounded-control bg-surface/70 px-3 py-2 text-[13px] text-fg">
              <AlertTriangle size={15} className="mt-0.5 shrink-0 text-warning" aria-hidden="true" />
              <span>
                <b className="font-semibold">Reason:</b> {s.statusReason}
              </span>
            </p>
          )}
        </section>

        <section className="grid grid-cols-2 gap-2.5">
          <div className={cx(box, "flex min-w-0 items-center gap-3 p-3")}>
            {s.customer ? <Initials name={s.customer.name} size="sm" /> : <span className="inline-grid size-9 shrink-0 place-items-center rounded-full bg-surface-2 text-fg-3" aria-hidden="true"><UserRound size={17} /></span>}
            <span className="min-w-0">
              <small className="block text-[11px] text-fg-3">Customer</small>
              <b className="block truncate text-[14px] font-semibold">{s.customer?.name || "Walk-in"}</b>
              {s.customer?.phone && (
                <a href={`tel:${s.customer.phone}`} className="flex items-center gap-1 truncate text-[12px] text-brand-fg">
                  <Phone size={11} aria-hidden="true" />
                  {formatPhone(s.customer.phone)}
                </a>
              )}
            </span>
          </div>
          <div className={cx(box, "flex min-w-0 items-center gap-3 p-3")}>
            <Initials name={s.cashier?.name} size="sm" className="bg-surface-2 text-fg-2" />
            <span className="min-w-0">
              <small className="block text-[11px] text-fg-3">Billed by</small>
              <b className="block truncate text-[14px] font-semibold">{s.cashier?.name || "Unknown"}</b>
              <small className="block text-[12px] text-fg-2">{saleDate(s.createdAt)}</small>
            </span>
          </div>
        </section>

        <section className={box}>
          <Heading icon={ReceiptText} aside={<span className="font-normal text-fg-3">{s.items.length} {s.items.length === 1 ? "line" : "lines"}</span>}>
            Items
          </Heading>
          <ul className="divide-y divide-line-soft">
            {s.items.map((item, i) => (
              <li className="flex gap-3 px-4 py-3 text-[14px]" key={i}>
                <span className="grid h-7 min-w-7 shrink-0 place-items-center rounded-lg bg-brand-soft px-1.5 text-[13px] font-bold tabular-nums text-brand-ink">{item.quantity}×</span>
                <div className="min-w-0 flex-1">
                  <strong className="block font-semibold">
                    {item.productName}
                    {item.variant && <span className="font-normal text-fg-2"> · {item.variant.name}</span>}
                  </strong>
                  <p className="text-[12px] text-fg-2">
                    {formatCurrency(item.unitPrice + item.addonTotal)} each
                    {item.productDiscount?.amount > 0 && item.listPrice ? <s className="ml-1 text-fg-3">{formatCurrency(item.listPrice + item.addonTotal)}</s> : null}
                  </p>
                  {item.combo?.length > 0 && <p className="text-[12px] text-fg-2">{item.combo.map(comboLine).join(", ")}</p>}
                  {item.addons.map((addon, j) => (
                    <p className="text-[12px] text-fg-2" key={j}>
                      + {addon.name} ({formatCurrency(addon.price)})
                    </p>
                  ))}
                  {item.note && <p className="mt-1 rounded-md bg-surface-2 px-2 py-1 text-[12px] italic text-fg-2">“{item.note}”</p>}
                </div>
                <strong className="tabular-nums">{formatCurrency(item.lineTotal)}</strong>
              </li>
            ))}
          </ul>
          <div className="space-y-1.5 border-t border-line-soft bg-surface-2/60 px-4 py-3 text-[14px] text-fg-2">
            {[
              ["Subtotal", s.subtotal],
              ...(s.discount?.amount ? [["Discount", -s.discount.amount]] : []),
              ...(s.loyaltyDiscount ? [["Rewards discount", -s.loyaltyDiscount]] : []),
              ...(s.charge ? [[s.charge.label, s.charge.amount]] : []),
              ...(s.tax?.enabled ? [[`GST (${s.tax.rate}%)`, s.tax.amount]] : []),
            ].map(([label, value]) => (
              <div className="flex justify-between" key={label}>
                <span>{label}</span>
                <span className={cx("tabular-nums", value < 0 ? "text-brand-ink" : "text-fg")}>{value < 0 ? `−${formatCurrency(-value)}` : formatCurrency(value)}</span>
              </div>
            ))}
            <div className="flex items-baseline justify-between border-t border-line pt-2 text-fg">
              <span className="font-semibold">Total</span>
              <span className="figure text-[22px] font-bold tabular-nums">{formatCurrency(s.total)}</span>
            </div>
          </div>
        </section>

        <section className={box}>
          <Heading icon={Wallet}>Payment</Heading>
          <div className="flex flex-col gap-3 px-4 py-3">
            {payments.length > 1 && (
              <div className="flex h-2.5 overflow-hidden rounded-full bg-track" aria-hidden="true">
                {payments.map((p) => (
                  <span key={p.method} className={payBar[p.method] || "bg-fg-4"} style={{ width: `${(p.amount / s.total) * 100}%` }} />
                ))}
              </div>
            )}
            {payments.map((p) => (
              <div key={p.method} className="flex items-center gap-3 text-[14px]">
                <PayTile method={p.method} size="sm" />
                <span className="flex-1 font-medium">{paymentLabel(p.method)}</span>
                <b className="tabular-nums">{formatCurrency(p.amount)}</b>
              </div>
            ))}
            {s.advance && (
              <p className="flex items-center gap-2 text-[13px] text-fg-2">
                <CalendarClock size={15} aria-hidden="true" />
                Includes {formatCurrency(s.advance.amount)} paid ahead for order #{s.advance.number}
              </p>
            )}
            {s.cashReceived !== undefined && s.cashReceived !== null && (
              <dl className="grid grid-cols-2 gap-2 border-t border-line-soft pt-3 text-[13px] [&_dd]:m-0 [&_dd]:font-semibold [&_dd]:tabular-nums [&_dd]:text-fg [&_dt]:text-fg-2">
                <div>
                  <dt>Cash received</dt>
                  <dd>{formatCurrency(s.cashReceived)}</dd>
                </div>
                <div>
                  <dt>Change given</dt>
                  <dd>{formatCurrency(s.changeGiven)}</dd>
                </div>
              </dl>
            )}
          </div>
        </section>

        {s.refunds?.length > 0 && (
          <section className={cx(box, "sale-refunds")}>
            <Heading icon={PackageMinus} aside={<b className="tabular-nums text-fg">{formatCurrency(refundedTotal(s))}</b>}>Returned</Heading>
            <ul className="divide-y divide-line-soft">
              {s.refunds.map((refund) => (
                <li key={refund._id} className="flex gap-3 px-4 py-3 text-[14px]">
                  <div className="min-w-0 flex-1">
                    <strong className="block font-semibold">{refund.items.map((item) => `${item.quantity} × ${item.productName}${item.variant ? ` (${item.variant.name})` : ""}`).join(", ")}</strong>
                    <p className="text-[12.5px] text-fg-2">{refund.reason}</p>
                    <p className="text-[12.5px] text-fg-2">{saleDay(refund.at)}, {saleDate(refund.at, true)} · {refund.by.name}{refund.payments.length > 0 && ` · ${refund.payments.map((row) => paymentLabel(row.method)).join(", ")}`}</p>
                  </div>
                  <b className="tabular-nums">{formatCurrency(refund.amount)}</b>
                </li>
              ))}
            </ul>
          </section>
        )}

        {admin && paid && (
          <section className="flex flex-col gap-1 rounded-card border border-dashed border-line p-2">
            <button className={cx(btn("dangerText"), "justify-start")} onClick={() => onAction("ITEMS")}>
              <PackageMinus size={16} aria-hidden="true" />
              Return some items
            </button>
            <button className={cx(btn("dangerText"), "justify-start")} onClick={() => onAction("REFUNDED")}>
              <RotateCcw size={16} aria-hidden="true" />
              Refund this sale
            </button>
            <button className={cx(btn("dangerText"), "justify-start")} onClick={() => onAction("CANCELLED")}>
              <Ban size={16} aria-hidden="true" />
              Cancel this sale
            </button>
          </section>
        )}
      </div>
      <footer className="sticky bottom-0 grid grid-cols-[1fr_auto] gap-2.5 border-t border-line bg-surface px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:px-5 [&>button]:min-h-12">
        <button className={btn("primary")} onClick={onPrint}>
          <Printer size={17} aria-hidden="true" />
          Print receipt
        </button>
        {onDuplicate && (
          <button className={btn("secondary")} onClick={onDuplicate}>
            <Repeat2 size={17} aria-hidden="true" />
            Sell again
          </button>
        )}
      </footer>
    </div>
  );
}
