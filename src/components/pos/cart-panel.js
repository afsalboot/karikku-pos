import { useState } from "react";
import { CalendarClock, CookingPot, PauseCircle, ShoppingBag, Split, UserRoundPlus, X } from "lucide-react";
import { formatCurrency, formatPrice } from "@/lib/client";
import CartItem from "./cart-item";
import CustomerPicker from "./customer-picker";
import { OrderTypePills } from "./advance-order-modal";
import { btn, control, cx, iconBtn, label } from "@/components/ui/kit";

function DiscountControl({ discount, setDiscount, settings }) {
  return (
    <div className="animate-fade-in">
      <div className="flex items-center gap-2">
        <span className="mr-auto text-[14px] text-fg-2">Discount</span>
        <div
          className="flex rounded-control bg-surface-3 p-0.5"
          role="group"
          aria-label="Discount type"
        >
          {[
            ["fixed", "₹", "Fixed discount"],
            ["percentage", "%", "Percentage discount"],
          ].filter(([value])=>!settings.discounts || settings.discounts.types.includes(value)).map(([value, label, name]) => (
            <button
              type="button"
              key={value}
              aria-label={name}
              aria-pressed={discount.type === value}
              className={`h-11 w-11 rounded-[10px] text-[15px] font-semibold transition-colors ${discount.type === value ? "bg-surface text-fg shadow-[0_0_0_1px_var(--k-line)]" : "text-fg-2 hover:text-fg"}`}
              onClick={() => setDiscount({ ...discount, type: value })}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          className={cx(control, "min-h-11 max-w-24 flex-none py-1 text-right tabular-nums")}
          aria-label="Discount value"
          type="number"
          min="0"
          step="0.01"
          value={discount.value}
          onChange={(e) =>
            setDiscount({
              ...discount,
              value: e.target.value === "" ? "" : Number(e.target.value),
            })
          }
        />
      </div>
      {settings.discounts?.requireReason && <label className={cx(label, "mt-3")}>Discount reason<input className={control} maxLength={200} value={discount.reason || ""} onChange={e=>setDiscount({...discount,reason:e.target.value})}/></label>}
    </div>
  );
}
const initials = (name = "") => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

// Walk-in by default: one row that opens the phone and name fields. A chosen
// customer shows their wallet and stamps so rewards are not forgotten.
function CartCustomer({ customer, setCustomer, required, error, sheet }) {
  const filled = Boolean(customer.name.trim() || customer.phone.trim());
  const [open, setOpen] = useState(false);
  if (!required && !open && !filled && !error)
    return (
      <button
        type="button"
        className="cart-customer-add flex min-h-13 w-full items-center gap-3 rounded-card border border-dashed border-line-strong px-3 text-left transition-colors hover:bg-surface-2"
        aria-label="Add customer"
        onClick={() => setOpen(true)}
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-3 text-[12px] font-bold text-fg-2" aria-hidden="true">W</span>
        <span className="min-w-0 flex-1 text-[14px] text-fg-2">Walk-in customer</span>
        <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-brand-fg">
          <UserRoundPlus size={17} aria-hidden="true" />
          Add customer
        </span>
      </button>
    );
  const loyalty = customer.customerId ? customer.loyalty || {} : null;
  const perks = loyalty
    ? [
        loyalty.walletBalance > 0 && `Wallet ${formatPrice(loyalty.walletBalance)}`,
        loyalty.availableStampRewards > 0 ? "Free drink ready" : loyalty.stampCount > 0 && `${loyalty.stampCount} stamps`,
      ].filter(Boolean)
    : [];
  return (
    <div className="cart-customer-box rounded-card border border-line bg-surface-2 p-2.5">
      <div className="mb-2 flex min-h-8 items-center gap-2 pl-1">
        {customer.customerId ? (
          <>
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand text-[11px] font-bold text-on-brand" aria-hidden="true">{initials(customer.name) || "C"}</span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
              Saved customer
              {perks.length > 0 && <span className="font-medium text-brand-fg"> · {perks.join(" · ")}</span>}
            </span>
          </>
        ) : (
          <span className="min-w-0 flex-1 text-[13px] font-semibold text-fg-2">
            Customer {required ? <span className="text-danger-ink">· required</span> : "· type a phone number or name"}
          </span>
        )}
        {!required && (
          <button
            type="button"
            className="-my-2 -mr-1 grid size-11 shrink-0 place-items-center rounded-control text-fg-2 hover:bg-surface-3 hover:text-fg"
            aria-label="Remove customer"
            onClick={() => {
              setCustomer({ name: "", phone: "" });
              setOpen(false);
            }}
          >
            <X size={18} />
          </button>
        )}
      </div>
      <CustomerPicker compact customer={customer} setCustomer={setCustomer} required={required} error={error} autoFocusField={open && !filled ? "phone" : null} />
    </div>
  );
}

export default function CartPanel({
  cart,
  user,
  settings,
  pending,
  totals,
  calculationError,
  onProceed,
  onClear,
  onHold,
  onLater,
  onSendLater,
  onSplit,
  rest,
  onJoin,
  charge,
  skipCharge,
  setSkipCharge,
  orderTypes = [],
  orderType,
  setOrderType,
  onClose,
  customer,
  setCustomer,
  customerPrompt = "OPTIONAL",
  customerError = "",
}) {
  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  const sheet = Boolean(onClose);
  // The discount sits behind "Add discount" until it is used (TabPOS).
  const [discountOpen, setDiscountOpen] = useState(false);
  const discountUsed = Number(cart.discount?.value) > 0;
  const showDiscount = settings.discountEnabled !== false && (discountOpen || discountUsed);
  const showSubtotal = showDiscount || totals?.discount.amount > 0 || settings.gstEnabled || Boolean(charge);
  return (
    <aside
      id={sheet ? "mobile-current-sale" : "current-sale"}
      tabIndex={-1}
      aria-label="Current Sale"
      className={cx(
        "pos-cart flex min-w-0 flex-col overflow-hidden bg-surface",
        sheet
          ? "min-h-0 w-full flex-1"
          : "max-lg:hidden lg:fixed lg:bottom-[calc(20px+env(safe-area-inset-bottom))] lg:right-6 lg:top-[calc(4rem+env(safe-area-inset-top)+20px)] lg:z-10 lg:w-[370px] lg:rounded-[18px] lg:border lg:border-line xl:right-8",
      )}
    >
      <div
        className={cx(
          "pos-cart-header flex shrink-0 items-center justify-between gap-2",
          sheet ? "border-b border-line-soft px-4 pb-2.5" : "px-4 pb-1 pt-3",
        )}
      >
        <div className="flex flex-1 items-center gap-2">
          <h2 className="whitespace-nowrap font-display text-[19px] font-semibold max-[420px]:text-[17px]">Current sale</h2>
          <p className="whitespace-nowrap rounded-full bg-surface-3 px-2.5 py-1 text-[12px] font-semibold text-neutral-ink" aria-live="polite">
            {count}<span className="max-[420px]:sr-only"> {count === 1 ? "item" : "items"}</span>
          </p>
        </div>
        <button
          type="button"
          aria-label="Hold this sale"
          title="Park this sale and start the next one"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-[14px] font-semibold text-brand-fg hover:enabled:underline disabled:text-disabled"
          disabled={pending || !cart.items.length}
          onClick={onHold}
        >
          <PauseCircle size={17} aria-hidden="true" />
          Hold
        </button>
        <button
          type="button"
          aria-label="Clear cart"
          className="min-h-11 rounded-md px-2 text-[14px] font-semibold text-danger-ink hover:enabled:underline disabled:text-disabled"
          disabled={pending || !cart.items.length}
          onClick={onClear}
        >
          Clear
        </button>
        {sheet && <button type="button" className={cx(iconBtn, "size-11")} aria-label="Close cart" onClick={onClose}><X size={20} /></button>}
      </div>
      <fieldset
        disabled={pending}
        className="flex min-h-0 min-w-0 flex-1 flex-col"
      >
        {customer && customerPrompt !== "NEVER" && (
          <div className={cx("shrink-0 px-4", sheet ? "pt-3" : "pt-1.5", "pb-2.5")}>
            <CartCustomer customer={customer} setCustomer={setCustomer} required={customerPrompt === "REQUIRED"} error={customerError} sheet={sheet} />
          </div>
        )}
        {orderTypes.length > 0 && (
          <div className="shrink-0 px-4 pb-2.5"><OrderTypePills types={orderTypes} value={orderType} onChange={setOrderType} disabled={pending} /></div>
        )}
        <div className={cx("pos-cart-items min-h-0 flex-1 overflow-y-auto overscroll-contain", "px-4")}>
          {cart.items.length ? (
            cart.items.map((item) => (
              <CartItem key={item.key} item={item} cart={cart} settings={settings.checkout} />
            ))
          ) : (
            <div className="flex h-full min-h-[170px] flex-col items-center justify-center gap-1 py-8 text-center">
              <span className="mb-2 grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand-ink" aria-hidden="true"><ShoppingBag size={26} strokeWidth={1.8} /></span>
              <strong className="font-display text-[17px] font-semibold text-fg">
                Nothing on this sale yet
              </strong>
              <p className="max-w-[30ch] text-[13px] text-fg-2">
                Tap an item on the menu to add it. Tap it again for another one.
              </p>
            </div>
          )}
        </div>
        <div className={cx("pos-cart-footer shrink-0 space-y-2.5 border-t border-line-soft px-4 pt-3.5", sheet ? "pb-[calc(12px+env(safe-area-inset-bottom))]" : "pb-4")}>
          {rest && (
            <div className="split-rest flex items-center gap-3 rounded-control bg-info-soft px-3 py-1.5 text-[13px] font-medium text-info">
              <span className="min-w-0 flex-1">One part of a split bill. {rest.total != null ? `${formatCurrency(rest.total)} is` : "The rest is"} left for the others.</span>
              <button type="button" className="min-h-10 shrink-0 font-semibold underline underline-offset-4" onClick={onJoin}>Undo split</button>
            </div>
          )}
          {showSubtotal && (
            <div className="flex justify-between text-[14px]">
              <span className="text-fg-2">Subtotal</span>
              <span className="font-semibold tabular-nums">{formatCurrency(cart.calculateSubtotal())}</span>
            </div>
          )}
          {showDiscount && (
            <DiscountControl
              settings={settings}
              discount={cart.discount}
              setDiscount={cart.setDiscount}
            />
          )}
          {totals?.discount.amount > 0 && (
            <div className="flex justify-between text-[14px] text-fg-2">
              <span>Discount</span>
              <span>−{formatCurrency(totals.discount.amount)}</span>
            </div>
          )}
          {charge && (
            <div className="cart-charge -my-1.5 flex items-center justify-between text-[14px] text-fg-2">
              <span className={cx("min-w-0 truncate", skipCharge && "line-through")}>{charge.label}</span>
              <span className="flex items-center gap-1">
                <span className={cx(skipCharge && "line-through")}>{formatCurrency(charge.amount)}</span>
                <button type="button" className="min-h-11 px-1.5 font-semibold text-brand-fg hover:underline" aria-label={skipCharge ? `Add ${charge.label}` : `Take off ${charge.label}`} onClick={() => setSkipCharge(!skipCharge)}>{skipCharge ? "Add" : "Take off"}</button>
              </span>
            </div>
          )}
          {settings.gstEnabled && (
            <div className="flex justify-between text-[14px] text-fg-2">
              <span>GST ({settings.taxRate}%)</span>
              <span>{formatCurrency(totals?.tax.amount)}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3 pt-1 text-fg">
            <span className="flex items-center text-[14px] text-fg-2">
              Total
              {settings.discountEnabled !== false && !showDiscount && (
                <>
                  <span aria-hidden="true" className="px-1">·</span>
                  <button
                    type="button"
                    className="-my-3 min-h-11 font-semibold text-brand hover:underline"
                    onClick={() => setDiscountOpen(true)}
                  >
                    Add discount
                  </button>
                </>
              )}
            </span>
            <span className="font-display text-[28px] font-bold leading-none tabular-nums">{formatCurrency(totals?.total)}</span>
          </div>
          {calculationError && (
            <p className="text-[13px] text-danger-ink" role="alert">
              {calculationError}
            </p>
          )}
          <button
            type="button"
            className="flex min-h-[54px] w-full items-center justify-center rounded-[14px] bg-brand shadow-cart disabled:shadow-none px-4 text-[16px] font-bold text-on-brand transition-[background-color,transform] duration-[120ms] hover:enabled:bg-brand-strong active:enabled:scale-[.97] disabled:cursor-not-allowed disabled:bg-disabled"
            disabled={pending || !cart.items.length || !totals}
            onClick={onProceed}
          >
            {cart.items.length && totals ? `Charge ${formatCurrency(totals.total)}` : "Charge"}
          </button>
          {onSendLater && cart.items.length > 0 && (
            <button type="button" className={cx(btn("secondary"), "send-later min-h-12 w-full")} disabled={pending || !totals} onClick={onSendLater}>
              <CookingPot size={18} aria-hidden="true" />
              Send to kitchen, pay later
            </button>
          )}
          {cart.items.length > 0 && (
            <div className="-my-1.5 flex gap-1.5">
              {[
                ["Order for later", CalendarClock, onLater],
                ...(count > 1 ? [["Split bill", Split, onSplit]] : []),
              ].map(([text, Icon, run]) => (
                <button key={text} type="button" className="flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-control text-[14px] font-semibold text-brand-fg hover:enabled:bg-surface-2 disabled:text-disabled" disabled={pending || !totals} onClick={run}>
                  <Icon size={16} aria-hidden="true" />
                  {text}
                </button>
              ))}
            </div>
          )}
        </div>
      </fieldset>
    </aside>
  );
}
