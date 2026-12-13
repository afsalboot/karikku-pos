import { Printer, RotateCcw, Ban } from "lucide-react";
import { paymentLabel } from "@/lib/payments";
import PaymentBreakdown from "./payment-breakdown";
import { formatCurrency, formatPhone } from "@/lib/client";
import { saleDate, statusLabel } from "./history-utils";
import { badge, btn, cx, statusTone } from "@/components/ui/kit";

const box = "rounded-card border border-line bg-surface";

export default function SaleDrawerContent({
  sale: s,
  onPrint,
  onAction,
  admin,
  onClose,
}) {
  return (
    <div className="sale-drawer-content flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display text-[20px] font-semibold leading-tight text-fg">
            {s.invoiceNumber}
          </h3>
          <p className="mt-1 text-[13px] text-fg-2">
            {saleDate(s.createdAt)} · {saleDate(s.createdAt, true)} IST
          </p>
        </div>
        <span className={badge(statusTone[s.status] || "neutral")}>
          {s.status === "COMPLETED" ? "Paid" : statusLabel(s.status)}
        </span>
      </div>
      <dl className="grid grid-cols-2 gap-3 rounded-card bg-surface-2 p-3.5 text-[14px]">
        <div className="min-w-0">
          <dt className="text-[12px] text-fg-2">Customer</dt>
          <dd className="truncate font-semibold">
            {s.customer?.name || "Walk-in"}
            {s.customer?.phone && (
              <small className="block text-[12px] font-normal text-fg-2">
                {formatPhone(s.customer.phone)}
              </small>
            )}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[12px] text-fg-2">Cashier</dt>
          <dd className="truncate font-semibold">{s.cashier.name}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[12px] text-fg-2">Payment method</dt>
          <dd className="font-semibold">{paymentLabel(s.paymentMethod)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[12px] text-fg-2">Payment status</dt>
          <dd className="font-semibold">{statusLabel(s.status)}</dd>
        </div>
      </dl>
      <section className={box}>
        <h4 className="border-b border-line-soft px-4 py-3 text-[13px] font-semibold text-fg-2">
          Items
        </h4>
        <ul className="divide-y divide-line-soft">
          {s.items.map((item, i) => (
            <li className="flex gap-3 px-4 py-3 text-[14px]" key={i}>
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-[13px] font-bold tabular-nums">
                {item.quantity}
              </span>
              <div className="min-w-0 flex-1">
                <strong className="block font-semibold">{item.productName}</strong>
                <p className="text-[12px] text-fg-2">
                  {formatCurrency(item.unitPrice + item.addonTotal)} each
                  {item.variant && ` · ${item.variant.name}`}
                </p>
                {item.addons.map((addon, j) => (
                  <p className="text-[12px] text-fg-2" key={j}>
                    + {addon.name} ({formatCurrency(addon.price)} each)
                  </p>
                ))}
                {item.note && (
                  <p className="mt-0.5 text-[12px] italic text-fg-2">
                    Note: {item.note}
                  </p>
                )}
              </div>
              <strong className="tabular-nums">{formatCurrency(item.lineTotal)}</strong>
            </li>
          ))}
        </ul>
        <div className="space-y-2 border-t border-line-soft px-4 py-3 text-[14px] text-fg-2">
          {[
            ["Subtotal", s.subtotal],
            ...(s.discount?.amount ? [["Discount", -s.discount.amount]] : []),
            ...(s.tax?.enabled ? [[`GST (${s.tax.rate}%)`, s.tax.amount]] : []),
          ].map(([label, value]) => (
            <div className="flex justify-between" key={label}>
              <span>{label}</span>
              <span className="tabular-nums text-fg">{formatCurrency(value)}</span>
            </div>
          ))}
          <div className="flex items-baseline justify-between border-t border-line-soft pt-2.5 text-fg">
            <span className="font-semibold">Total</span>
            <span className="font-display text-[24px] font-semibold tabular-nums">
              {formatCurrency(s.total)}
            </span>
          </div>
        </div>
      </section>
      <PaymentBreakdown sale={s} />
      {s.statusReason && (
        <p className="rounded-control bg-warning-soft px-3.5 py-2.5 text-[13px] text-fg">
          Reason: {s.statusReason}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2.5 [&>button]:min-h-12">
        <button className={cx(btn("primary"), "col-span-2")} onClick={onPrint}>
          <Printer size={17} />
          Reprint Receipt
        </button>
        <button className={btn("secondary")} onClick={onPrint}>
          Print Invoice
        </button>
        <button className={btn("secondary")} onClick={onClose}>
          Close
        </button>
      </div>
      {admin && s.status === "COMPLETED" && (
        <div className="flex flex-wrap gap-2 border-t border-line-soft pt-3">
          <button className={btn("dangerText")} onClick={() => onAction("CANCELLED")}>
            <Ban size={16} />
            Cancel / Void Sale
          </button>
          <button className={btn("dangerText")} onClick={() => onAction("REFUNDED")}>
            <RotateCcw size={16} />
            Refund
          </button>
        </div>
      )}
    </div>
  );
}
