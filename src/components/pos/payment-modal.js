import { ArrowLeft, LoaderCircle, ShieldCheck } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import Modal from "@/components/modal";
import { api, formatCurrency } from "@/lib/client";
import CheckoutPayment, { rememberPaymentMethod, usePaymentDraft } from "./checkout-payment";
import { customerSchema } from "@/lib/validation";
import { useData } from "@/hooks/useData";
import LoyaltyPanel from "./loyalty-panel";
import { alert, btn, cx, modalFooter } from "@/components/ui/kit";
import { applyLoyaltyPreview, walletLimit, walletInputError } from "@/lib/loyalty-checkout";

export default function PaymentModal({
  cart,
  customer,
  setCustomer,
  totals,
  methods,
  loyaltyEnabled,
  checkoutSettings = {},
  pending,
  error,
  onPay,
  onClose,
  onStage,
  title = "Payment",
  backLabel = "Back to cart",
  // Shown here when the customer cannot be chosen in the cart behind it.
  customerField,
}) {
  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  const formId = useId();
  const emptySelection = { walletAmount: 0, walletInput: "", stampReward: false, birthdayReward: false };
  const [loyaltyState, setLoyaltyState] = useState(emptySelection);
  const submitLock = useRef(false);
  const member = useData(loyaltyEnabled && customer.customerId ? `/loyalty/customer?customerId=${customer.customerId}` : null);
  const configResult = useData(loyaltyEnabled ? "/loyalty/settings" : null);
  const config = configResult.data;
  const selection = loyaltyState;
  const loyalty = { walletAmount: selection.walletAmount, stampReward: selection.stampReward, birthdayReward: selection.birthdayReward, ...(selection.birthdayReward && selection.birthdayProof ? { birthdayProof: selection.birthdayProof } : {}) };
  const setLoyalty = (update) => setLoyaltyState((current) => typeof update === "function" ? update(current) : update);
  const subtotal = Math.max(0, (totals?.subtotal || 0) - (totals?.discount.amount || 0));
  const limitRewards = selection.birthdayReward && selection.birthdayProof && member.data?.rewards
    ? { ...member.data.rewards, birthday: config?.birthday }
    : member.data?.rewards;
  const maximum = walletLimit(config, limitRewards, subtotal, selection);
  const walletError = walletInputError(selection.walletInput, maximum, config?.wallet.minimumRedemption);
  const hasLoyaltySelection = loyaltyEnabled && Boolean(customer.customerId) && (loyalty.walletAmount > 0 || loyalty.stampReward || loyalty.birthdayReward);
  const loyaltyReady = Boolean(member.data?.rewards?.enabled && config?.enabled);
  const preview = useLoyaltyPreview({ customerId: customer.customerId, subtotalAfterDiscount: subtotal, loyalty, enabled: hasLoyaltySelection && !walletError && loyaltyReady });
  const loyaltyBlocked = Boolean(walletError || (hasLoyaltySelection && (!loyaltyReady || preview.loading || preview.error)));
  const checkoutTotals = loyaltyEnabled ? applyLoyaltyPreview(totals, preview.data) : totals;
  const clearLoyalty = () => setLoyaltyState(emptySelection);
  // Customer details live at the top of the cart: go back there and focus the phone field.
  const focusCustomer = () => {
    onClose();
    setTimeout(() => {
      const visible = (selector) => [...document.querySelectorAll(selector)].find((el) => el.offsetParent);
      const add = visible(".cart-customer-add");
      if (add) add.click();
      else visible('.cart-customer input[aria-label="Phone number"]')?.focus();
    }, 60);
  };
  const draft = usePaymentDraft(checkoutTotals?.total || 0, methods, checkoutSettings);
  const customerValid =
    (checkoutSettings.customerPrompt !== "REQUIRED" && !customer.name.trim() && !customer.phone.trim()) ||
    customerSchema.safeParse(customer).success;
  const breakdown = [
    totals?.discount.amount > 0 && ["Discount", -totals.discount.amount],
    preview.data?.promotional > 0 && ["Loyalty reward", -preview.data.promotional],
    preview.data?.wallet > 0 && ["Wallet used", -preview.data.wallet],
    totals?.charge && [totals.charge.label, totals.charge.amount],
    totals?.tax.enabled && [`GST (${totals.tax.rate}%)`, checkoutTotals.tax.amount],
  ].filter(Boolean);
  const showCustomer = checkoutSettings.customerPrompt !== "NEVER";
  // For the customer's screen: how they are paying and the total after rewards.
  const stage = JSON.stringify({ method: draft.split ? "Split" : draft.method || "", total: checkoutTotals?.total || 0, lines: breakdown.map(([label, amount]) => ({ label, amount })) });
  useEffect(() => { onStage?.(JSON.parse(stage)); }, [stage, onStage]);
  return <Modal
      closable={!pending}
      title={title}
      onClose={onClose}
      className="bg-bg! md:w-[min(880px,calc(100%-32px))]"
    >
      <form
        id={formId}
        className="checkout-layout checkout-form grid min-w-0 gap-4 p-4 sm:p-5 md:grid-cols-[300px_minmax(0,1fr)] md:items-start md:gap-5"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!draft.payload || !customerValid || pending || loyaltyBlocked || submitLock.current || !cart.items.length || !checkoutTotals) return;
          submitLock.current = true;
          rememberPaymentMethod(draft.payload.paymentMethod);
          try { await onPay({ ...draft.payload, shownTotal: checkoutTotals.total, ...(hasLoyaltySelection ? { loyalty } : {}) }); }
          finally { submitLock.current = false; }
        }}
      >
        <fieldset disabled={pending} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0 max-md:contents">
          <section className="order-1 rounded-card bg-rail px-[18px] py-4 text-white in-data-[theme=dark]:bg-surface-2" aria-label="Amount due">
            <p className="text-[13px] text-rail-muted">Amount due</p>
            <strong key={checkoutTotals?.total} className="block font-display text-[40px] font-bold leading-tight tabular-nums animate-fade-in">
              {formatCurrency(checkoutTotals?.total)}
            </strong>
            <p className="text-[12px] text-rail-muted">
              {count} {count === 1 ? "item" : "items"} · Subtotal {formatCurrency(cart.calculateSubtotal())}
            </p>
            {showCustomer && (customer.name.trim() || customer.phone.trim()) && <p className="mt-0.5 truncate text-[12px] text-white">{[customer.name.trim(), customer.phone.trim()].filter(Boolean).join(" · ")}</p>}
            {breakdown.length > 0 && (
              <dl className="mt-3 space-y-1 border-t border-white/10 pt-2.5 text-[13px] text-rail-muted">
                {breakdown.map(([name, value]) => (
                  <div key={name} className="flex justify-between gap-3">
                    <dt>{name}</dt>
                    <dd className="tabular-nums text-white">{value < 0 ? `−${formatCurrency(-value)}` : formatCurrency(value)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
          {loyaltyEnabled && <div className="order-4 min-w-0"><LoyaltyPanel key={customer.customerId || "walk-in"} customer={customer} member={member} configResult={configResult} selection={selection} setLoyalty={setLoyalty} preview={preview} maximum={maximum} walletError={walletError} totals={totals} checkoutTotals={checkoutTotals} subtotal={subtotal} pending={pending} clearLoyalty={clearLoyalty} onSelectCustomer={showCustomer && !customerField ? focusCustomer : null} /></div>}
        </fieldset>
        <fieldset disabled={pending} className="order-2 m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
          {customerField}
          <CheckoutPayment draft={draft} total={checkoutTotals?.total || 0} />
          <p className="flex items-center gap-2 text-[12px] text-fg-2">
            <ShieldCheck size={16} aria-hidden="true" />
            Confirm payment has been received before completing the sale.
          </p>
          {error && (
            <p className={cx(alert("danger"), "animate-shake")} role="alert">
              {error}
            </p>
          )}
        </fieldset>
      </form>
        <footer className={cx(modalFooter, "flex-nowrap md:justify-between")}>
          <button
            type="button"
            className={cx(btn("secondary"), "min-h-13")}
            disabled={pending}
            onClick={onClose}
          >
            <ArrowLeft size={18} aria-hidden="true" />
            {backLabel}
          </button>
          <button
            type="submit"
            form={formId}
            className={cx(btn("primary", "lg"), "min-w-0 flex-1 shadow-cart disabled:shadow-none md:flex-none md:px-6.5")}
            disabled={
              pending ||
              !cart.items.length ||
              !checkoutTotals ||
              !draft.payload ||
              !customerValid ||
              loyaltyBlocked
            }
          >
            {pending ? (
              <>
                <LoaderCircle
                  size={17}
                  className="animate-spin motion-reduce:animate-none"
                />
                Processing…
              </>
            ) : (
              <>
                Complete sale · {formatCurrency(checkoutTotals?.total)}
              </>
            )}
          </button>
        </footer>
    </Modal>;
}

function useLoyaltyPreview({ customerId, subtotalAfterDiscount, loyalty, enabled }) {
  const key = enabled && customerId ? JSON.stringify({ customerId, subtotalAfterDiscount, loyalty }) : null;
  const [state, setState] = useState({ key: null, data: null, error: "" });
  useEffect(() => {
    const controller = new AbortController();
    if (!key) return () => controller.abort();
    api("/loyalty/preview", { method: "POST", signal: controller.signal, body: JSON.parse(key) })
      .then((data) => setState({ key, data, error: "" }))
      .catch((error) => {
        if (error.name !== "AbortError") setState({ key, data: null, error: error.message });
      });
    return () => controller.abort();
  }, [key]);
  return { data: state.key === key ? state.data : null, error: state.key === key ? state.error : "", loading: Boolean(key) && state.key !== key };
}
