import { useEffect, useMemo, useRef, useState } from "react";
import { qrMatrix, qrPath, upiLink } from "@/lib/qr";
import { Banknote, Smartphone, CreditCard, Split, X, Maximize2 } from "lucide-react";
import { cents, money } from "@/lib/calculations";
import { normalizePayment, saleMethods, paymentLabel } from "@/lib/payments";
import { formatCurrency as currency } from "@/lib/client";
import { alert, btn, control, cx, iconBtn, label as fieldLabel, textBtn } from "@/components/ui/kit";

const panel = "flex flex-col gap-3 rounded-card border border-line bg-surface p-4";
const summaryRows = "flex flex-col gap-1.5 text-[13px] text-fg-2 [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&_strong]:text-fg";
const quick = "flex flex-wrap gap-2";
const icons = { Cash: Banknote, UPI: Smartphone, Card: CreditCard };
const displayNumber = (value) =>
  Number.isFinite(Number(value)) ? Number(value) : 0;
const lastMethodKey = "karikku:last-payment-method";
// Most sales are paid the same way, so start with the method this device used
// last (or Cash). Split always starts fresh.
function startingMethod(methods) {
  const enabled = saleMethods.filter((m) => methods.includes(m));
  let last = "";
  try {
    last = localStorage.getItem(lastMethodKey) || "";
  } catch {}
  return enabled.includes(last) ? last : enabled.includes("Cash") ? "Cash" : enabled[0] || "";
}
export function rememberPaymentMethod(method) {
  try {
    if (method && method !== "Split") localStorage.setItem(lastMethodKey, method);
  } catch {}
}
export function usePaymentDraft(total, methods, settings = {}) {
  const [method, setMethod] = useState(() => startingMethod(methods));
  const [split, setSplit] = useState(false);
  const [rows, setRows] = useState([]);
  const [received, setReceived] = useState(null);
  const enabled = saleMethods.filter((m) => methods.includes(m));
  const cash = split
    ? displayNumber(rows.find((r) => r.method === "Cash")?.value || 0)
    : method === "Cash"
      ? total
      : 0;
  const hasCash = split
    ? rows.some((r) => r.method === "Cash")
    : method === "Cash";
  const cashValue = received ?? String(Number.isFinite(cash) ? cash : 0);
  const paid = split
    ? rows.reduce((sum, r) => sum + cents(displayNumber(r.value || 0)), 0)
    : method
      ? cents(total)
      : 0;
  const remaining = cents(total) - paid;
  const input = {
    paymentMethod: split ? "Split" : method,
    ...(split
      ? {
          payments: rows.map((r) => ({
            method: r.method,
            amount: r.value === "" ? NaN : Number(r.value),
          })),
        }
      : {}),
    ...(hasCash && settings.cashAmountEntry !== false
      ? { cashReceived: cashValue === "" ? NaN : Number(cashValue) }
      : {}),
  };
  let payload = null,
    validation = "";
  try {
    normalizePayment(input, total, enabled);
    payload = input;
  } catch (e) {
    validation = e.message;
  }
  function choose(m) {
    setMethod(m);
    setReceived(null);
  }
  function toggleSplit(value) {
    setSplit(value);
    setRows([]);
    setMethod("");
    setReceived(null);
  }
  function amount(m, value) {
    setRows((current) =>
      current.map((r) => (r.method === m ? { ...r, value } : r)),
    );
  }
  function add(m) {
    setRows((current) => [...current, { method: m, value: "" }]);
    if (m === "Cash") setReceived(null);
  }
  function remove(m) {
    setRows((current) => current.filter((r) => r.method !== m));
    if (m === "Cash") setReceived(null);
  }
  return {
    settings,
    enabled,
    method,
    split,
    rows,
    cash,
    hasCash,
    cashValue,
    paid,
    remaining,
    payload,
    validation,
    choose,
    toggleSplit,
    amount,
    add,
    remove,
    setReceived,
  };
}
function MoneyInput({ label, value, onChange, large = false }) {
  return (
    <label className={fieldLabel}>
      {label}
      <div className="relative">
        <span aria-hidden="true" className={cx("pointer-events-none absolute top-1/2 -translate-y-1/2 text-fg-2", large ? "left-[18px] font-display text-[26px] font-semibold" : "left-3.5")}>₹</span>
        <input
          className={cx(control, "tabular-nums", large ? "min-h-16 rounded-[14px] pl-11 font-display text-[32px] font-semibold" : "pl-8 text-[16px] font-semibold")}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label={label}
          value={value}
          maxLength={12}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            if (/^\d*(\.\d{0,2})?$/.test(e.target.value))
              onChange(e.target.value);
          }}
          onBlur={() => {
            if (value !== "" && Number.isFinite(Number(value)))
              onChange(Number(value).toFixed(2));
          }}
        />
      </div>
    </label>
  );
}
// Quick cash amounts (TabletPayCash): Exact, the next round 50 and 100, then
// common notes, without repeats.
function quickAmounts(due) {
  const up = (step) => Math.ceil((due + 0.001) / step) * step;
  return [...new Set([up(50), up(100), up(500), 2000])]
    .filter((value) => value > due)
    .slice(0, 4);
}
const tile =
  "flex min-h-15 flex-col items-center justify-center gap-1 rounded-[14px] border border-line bg-surface px-1 text-center text-[13px] font-bold leading-tight sm:text-[14px] text-fg transition-colors duration-150 hover:border-fg-3 aria-pressed:border-2 aria-pressed:border-brand aria-pressed:bg-brand-soft aria-pressed:text-brand-ink aria-checked:border-2 aria-checked:border-brand aria-checked:bg-brand-soft aria-checked:text-brand-ink disabled:opacity-40";
export default function CheckoutPayment({ draft: d, total }) {
  const difference = Number.isFinite(Number(d.cashValue))
    ? cents(Number(d.cashValue)) - cents(d.cash)
    : -cents(d.cash);
  const splitAllowed = d.settings.splitPayment !== false;
  const received = Number(d.cashValue);
  return (
    <section className="checkout-payment flex flex-col gap-4" aria-label="Payment">
      {d.enabled.length > 0 && (
        <div
          className="checkout-methods grid gap-2"
          style={{ gridTemplateColumns: `repeat(${d.enabled.length + (splitAllowed ? 1 : 0)}, minmax(0, 1fr))` }}
          role="group"
          aria-label="Payment method"
        >
          {d.enabled.map((m) => {
            const Icon = icons[m];
            return (
              <button
                type="button"
                key={m}
                aria-pressed={!d.split && d.method === m}
                className={tile}
                onClick={() => {
                  if (d.split) d.toggleSplit(false);
                  d.choose(m);
                }}
              >
                <Icon size={20} aria-hidden="true" />
                {paymentLabel(m)}
              </button>
            );
          })}
          {splitAllowed && (
            <button
              type="button"
              role="switch"
              aria-checked={d.split}
              aria-label="Split payment"
              disabled={d.enabled.length < 2}
              className={tile}
              onClick={() => d.toggleSplit(!d.split)}
            >
              <Split size={20} aria-hidden="true" />
              Split
            </button>
          )}
        </div>
      )}
      {!d.enabled.length && (
        <p role="alert" className={alert("warning")}>
          Enable Cash, GPay / UPI or Card in Settings to take payment.
        </p>
      )}
      {!d.method && !d.split && d.enabled.length > 0 && (
        <p className="rounded-card border border-dashed border-line-strong px-4 py-6 text-center text-[14px] text-fg-2">
          Choose how the customer is paying.
        </p>
      )}
      {d.split && (
        <div className="flex flex-col gap-3">
          {d.rows.map((r) => (
            <section className={cx("checkout-split-row", panel)} key={r.method}>
              <div className="flex items-center justify-between gap-2">
                <strong className="text-[14px]">{paymentLabel(r.method)}</strong>
                <button
                  type="button"
                  className={cx(iconBtn, "border border-line bg-surface")}
                  aria-label={`Remove ${paymentLabel(r.method)} payment`}
                  onClick={() => d.remove(r.method)}
                >
                  <X size={16} />
                </button>
              </div>
              <MoneyInput
                label={`${paymentLabel(r.method)} amount applied`}
                value={r.value}
                onChange={(v) => d.amount(r.method, v)}
              />
              {d.remaining > 0 && (
                <button
                  type="button"
                  className={textBtn}
                  onClick={() =>
                    d.amount(
                      r.method,
                      money(
                        cents(displayNumber(r.value || 0)) + d.remaining,
                      ).toFixed(2),
                    )
                  }
                >
                  Pay remaining {currency(money(d.remaining))}
                </button>
              )}
            </section>
          ))}
          <div className={quick}>
            {d.enabled
              .filter((m) => !d.rows.some((r) => r.method === m))
              .map((m) => (
                <button
                  className={btn("secondary")}
                  type="button"
                  key={m}
                  onClick={() => d.add(m)}
                >
                  + Add {paymentLabel(m)}
                </button>
              ))}
          </div>
          <div className={cx(summaryRows, "rounded-card border border-line bg-surface px-4 py-3")} aria-live="polite">
            <div>
              <span>Paid</span>
              <strong>{currency(money(d.paid))}</strong>
            </div>
            <div>
              <span>{d.remaining < 0 ? "Overallocated" : "Remaining"}</span>
              <strong className={d.remaining > 0 ? "text-warning!" : ""}>{currency(money(Math.abs(d.remaining)))}</strong>
            </div>
          </div>
          {d.remaining < 0 && (
            <p className={alert("danger")} role="alert">
              Split payment exceeds the amount due.
            </p>
          )}
        </div>
      )}
      {d.hasCash && d.settings.cashAmountEntry !== false && (
        <section className="flex flex-col gap-3" aria-label="Cash">
          <MoneyInput
            large
            label="Cash received"
            value={d.cashValue}
            onChange={d.setReceived}
          />
          {d.split && (
            <p className="-mt-1 text-[13px] text-fg-2">Cash amount applied {currency(d.cash)}</p>
          )}
          <div className="grid grid-cols-3 gap-2 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none">
            {[
              ["Exact", d.cash, `Exact ${currency(d.cash).replace(/\.00$/, "")}`],
              ...quickAmounts(d.cash).map((v) => [currency(v), v, currency(v).replace(/\.00$/, "")]),
            ].map(([name, value, text]) => {
              const active = Number.isFinite(received) && cents(received) === cents(value) && d.cashValue !== "";
              return (
                <button
                  type="button"
                  key={name}
                  aria-label={name}
                  className={cx(
                    "min-h-12 rounded-control border px-2 text-[15px] font-semibold tabular-nums transition-colors",
                    active ? "border-fg bg-fg text-surface" : "border-line bg-surface text-fg hover:border-fg-3",
                    name === "Exact" && "max-sm:col-span-3",
                  )}
                  onClick={() => d.setReceived(Number(value).toFixed(2))}
                >
                  {text}
                </button>
              );
            })}
          </div>
          <div
            className={cx("checkout-change flex items-center justify-between gap-3 rounded-card px-5 py-4", difference < 0 ? "bg-warning-soft text-warning" : "bg-brand-soft text-brand-ink")}
            aria-live="polite"
          >
            <span className="text-[15px] font-semibold">
              {difference < 0 ? "Remaining cash" : "Change to return"}
            </span>
            <strong key={difference} className="font-display text-[34px] font-bold leading-none tabular-nums animate-fade-in">{currency(money(Math.abs(difference)))}</strong>
          </div>
        </section>
      )}
      {!d.split && d.method === "UPI" && (
        <UpiPayment upiId={d.settings.upiId} name={d.settings.businessName} amount={total} />
      )}
      {!d.split && d.method && d.method !== "Cash" && d.method !== "UPI" && (
        <div className={cx("checkout-digital", panel, "items-center py-6 text-center")}>
          <span className="grid size-14 place-items-center rounded-2xl bg-info-soft text-info" aria-hidden="true">
            {(() => { const Icon = icons[d.method] || CreditCard; return <Icon size={26} />; })()}
          </span>
          <strong className="text-[15px]">{paymentLabel(d.method)} payment</strong>
          {d.method === "UPI" && d.settings.upiId && <span className="text-[13px] text-fg-2">Pay to: {d.settings.upiId}</span>}
          <span className="text-[12px] text-fg-2">Amount to collect</span>
          <b className="font-display text-[34px] font-bold leading-none text-fg tabular-nums">{currency(total)}</b>
        </div>
      )}
      {(d.method || d.split) && d.validation && d.remaining >= 0 && (
        <p className="text-[13px] text-warning">{d.validation}</p>
      )}
    </section>
  );
}

// UPI: a scannable QR for the exact amount, a gentle waiting ring and a
// reminder to check the shop's UPI app. Payment is never detected
// automatically; the cashier confirms it with the Complete button.
function QrImage({ qr, amount, className }) {
  return (
    <svg viewBox={`0 0 ${qr.size} ${qr.size}`} className={cx("block bg-white", className)} role="img" aria-label={`UPI QR code for ${currency(amount)}`} shapeRendering="crispEdges">
      <path d={qr.d} fill="#000" />
    </svg>
  );
}

// The enlarged QR: a white card over the dimmed checkout, sized to the
// screen so a customer can scan it from across the counter. White in both
// themes, because scanners need dark modules on a light background.
function QrZoom({ qr, upiId, name, amount, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element.showModal();
    return () => {
      if (element.open) element.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label="Scan to pay"
      className="checkout-upi-zoom m-auto overflow-visible bg-transparent p-0 animate-pop-in"
      // React passes cancel and click up its component tree; stop them here
      // so Escape or a backdrop tap does not also close the checkout dialog.
      onCancel={(event) => { event.preventDefault(); event.stopPropagation(); onClose(); }}
      onClick={(event) => { event.stopPropagation(); if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="relative flex w-[min(92vw,440px,calc(100dvh-180px))] min-w-[280px] flex-col items-center gap-2 rounded-[26px] bg-white px-6 pb-6 pt-7 text-center text-[#14211A]">
        <strong className="font-display text-[40px] font-bold leading-none tabular-nums">{currency(amount)}</strong>
        {name && <span className="text-[16px] text-[#55655C]">{name}</span>}
        <QrImage qr={qr} amount={amount} className="mt-2 aspect-square w-full" />
        <span className="mt-1 break-all text-[17px] font-semibold">{upiId}</span>
        <span className="text-[14px] text-[#55655C]">Scan with GPay, PhonePe, Paytm or any UPI app</span>
      </div>
      <button
        type="button"
        autoFocus
        className="absolute -top-16 right-0 grid size-14 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm hover:bg-black/75 max-sm:-top-[68px]"
        aria-label="Close enlarged QR"
        onClick={onClose}
      >
        <X size={26} />
      </button>
    </dialog>
  );
}

function UpiPayment({ upiId, name, amount }) {
  const qr = useMemo(() => (upiId && amount > 0 ? qrPath(qrMatrix(upiLink({ upiId, name, amount })).grid) : null), [upiId, name, amount]);
  const [zoom, setZoom] = useState(false);
  return (
    <div className={cx("checkout-upi", panel, "items-center gap-2.5 py-5 text-center")}>
      {qr ? (
        <>
          <button
            type="button"
            className="group flex flex-col items-center gap-1.5 rounded-[20px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            aria-label={`Show larger QR code for ${currency(amount)}`}
            aria-haspopup="dialog"
            onClick={() => setZoom(true)}
          >
            <span className="relative block p-1.5">
              <span className="pointer-events-none absolute inset-0 rounded-[18px] border-[3px] border-accent animate-qr-wait motion-reduce:animate-none" aria-hidden="true" />
              <QrImage qr={qr} amount={amount} className="size-[200px] rounded-[14px] transition-transform group-active:scale-[.98] max-sm:size-[184px]" />
            </span>
            <span className="inline-flex min-h-8 items-center gap-1.5 text-[13px] font-semibold text-brand-fg" aria-hidden="true">
              <Maximize2 size={15} />
              Tap to enlarge
            </span>
          </button>
          {zoom && <QrZoom qr={qr} upiId={upiId} name={name} amount={amount} onClose={() => setZoom(false)} />}
          <strong className="text-[15px]">Scan with any UPI app</strong>
          <span className="break-all text-[13px] text-fg-2">Pay to {upiId}</span>
          <b className="font-display text-[28px] font-bold leading-none tabular-nums text-fg">{currency(amount)}</b>
          <span className="inline-flex items-center gap-2 rounded-full bg-warning-soft px-3 py-2 text-[13px] font-semibold text-warning" role="status">
            <span className="size-2 rounded-full bg-accent animate-qr-wait motion-reduce:animate-none" aria-hidden="true" />
            Waiting for payment
          </span>
          <p className="text-[13px] text-fg-2">Check the payment shows in your UPI app before you confirm.</p>
        </>
      ) : (
        <>
          <span className="grid size-14 place-items-center rounded-2xl bg-info-soft text-info" aria-hidden="true">
            <Smartphone size={26} />
          </span>
          <strong className="text-[15px]">{paymentLabel("UPI")} payment</strong>
          <span className="text-[12px] text-fg-2">Amount to collect</span>
          <b className="font-display text-[34px] font-bold leading-none tabular-nums text-fg">{currency(amount)}</b>
          <p className="text-[13px] text-fg-2">Add the shop’s UPI ID in Settings › Payments to show a QR code here.</p>
        </>
      )}
    </div>
  );
}
