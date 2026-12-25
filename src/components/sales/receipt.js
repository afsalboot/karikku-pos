"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useEffectEvent, useRef } from "react";
import { toast } from "sonner";
import { receiptDefaults, kitchenDefaults } from "@/lib/settings-config";
import { chosenPrinter, printJobs } from "@/lib/bluetooth-printer";
import { balanceOf, paidOn } from "@/lib/advance-orders";
import { comboLine } from "@/lib/combos";
import { refundedTotal } from "@/lib/partial-refund";
import { tokenOf } from "@/lib/offline-sale";
import { useAuth } from "@/components/layout/app-shell";
import { useReactToPrint } from "react-to-print";
import { Award, CalendarCheck, Check, CloudOff, CookingPot, Gift, Printer, Stamp, WalletCards } from "lucide-react";
import { formatCurrency } from "@/lib/client";
import { shortDate } from "@/lib/dates";
import Modal from "@/components/modal";
import { salePayments, paymentLabel } from "@/lib/payments";
import { useData } from "@/hooks/useData";
import { printThermalReceipt } from "@/lib/receipt-print";
import { btn, cx, modalFooter } from "@/components/ui/kit";
// The receipt is paper (DESIGN.md 11): pure black on white in both themes,
// sized in mm for 80mm and 58mm thermal rolls. Solid black parts (the TOTAL
// bar, reward band) use print-color-adjust so they print even
// when the browser leaves out background graphics. react-to-print copies the
// compiled Tailwind CSS into the print frame.
const ink = "[print-color-adjust:exact] [-webkit-print-color-adjust:exact]";
const invert = cx("receipt-invert bg-black text-white", ink);
const cols = "grid grid-cols-[minmax(0,1fr)_2.2em_4.2em_4.6em] gap-x-1 [&>:nth-child(2)]:text-center [&>:nth-child(3)]:text-right [&>:nth-child(4)]:text-right";
const thick = "border-0 border-t-2 border-solid border-black";
const line = "flex justify-between gap-2";
const amount = (value) => (Number(value) || 0).toFixed(2);
const rewardNames = { STAMP: "Free drink", BIRTHDAY_WALLET: "Birthday wallet credit", BIRTHDAY: "Birthday reward", VISIT: "Visit streak reward" };
const printedAt = (value) => new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });
export function Receipt({ sale, contentRef, loyaltyEnabled = false }) {
  const preferences = { ...receiptDefaults, ...sale.business.receipt };
  const width = sale.business.receiptSize || "80mm";
  const narrow = width === "58mm";
  const when = printedAt(sale.createdAt);
  const token = tokenOf(sale);
  const customer = preferences.showCustomer && sale.customer;
  const summary = preferences.showLoyalty && loyaltyEnabled && sale.customer ? sale.loyaltySummary : null;
  const unlocked = summary?.rewardsUnlocked || [];
  const quantity = sale.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const payments = salePayments(sale);
  const footer = sale.business.footer?.trim();
  const customFooter = footer && !/^Thank you[.!]?\s*Visit again[.!]?$/i.test(footer);
  return (
    <article
      ref={contentRef}
      className={cx("receipt mx-auto box-border flex max-w-full flex-col gap-1 bg-white px-[3mm] leading-[1.3] text-black tabular-nums [overflow-wrap:anywhere] print:mx-auto print:border-0 print:shadow-none", narrow ? "text-[10.5px]" : "text-[12.5px]")}
      style={{ width, fontFamily: "var(--font-inter, Arial), Arial, sans-serif" }}
    >
      <header className="receipt-header flex flex-col items-center gap-1 pt-[4mm] text-center print:break-inside-avoid">
        {preferences.showLogo
          ? <div className={cx("receipt-brand mx-auto aspect-[900/622] overflow-hidden", narrow ? "w-[72%]" : "w-[62%]")}><img className="block h-auto w-[113.778%] max-w-none object-contain -mt-[26.333%] -ml-[7.222%]" src="/receipt-logo.jpeg" alt="Karikku Juice Shop" width="1024" height="1536" /></div>
          : <h2 className="my-0.5 text-[1.4em] font-extrabold">Karikku Juice Shop</h2>}
        <p className="receipt-address text-[0.92em]">Thrissur Rd, near Mars Theatre,<br />Changaramkulam, Kerala 679591</p>
        <p className="receipt-phone font-bold">Ph 95265 32437</p>
      </header>
      <hr className={cx(thick, "my-0.5")} />
      <div className="flex items-start justify-between gap-2">
        <div className="receipt-number min-w-0">
          <p className="text-[0.8em] font-bold tracking-[0.04em]">BILL NO.</p>
          <p className="text-[1.2em] font-extrabold leading-tight">{sale.invoiceNumber}</p>
          {sale.unsent && <p className="text-[0.85em]">Taken offline. The final bill number is given later.</p>}
          {!sale.unsent && sale.offline && <p className="text-[0.85em]">Given offline as {sale.offline.number}</p>}
        </div>
        {token && (
          <div className="receipt-token shrink-0 border-2 border-solid border-black px-2 py-0.5 text-center">
            <p className="text-[0.8em] font-bold tracking-[0.04em]">TOKEN</p>
            <p className="text-[1.9em] font-extrabold leading-none">{token}</p>
          </div>
        )}
      </div>
      {sale.status !== "COMPLETED" && <p className="receipt-status border-2 border-solid border-black py-0.5 text-center text-[1.1em] font-extrabold">{sale.status}</p>}
      <dl className="receipt-date grid grid-cols-[auto_1fr] gap-x-[2.5mm] text-[0.95em] [&_dd]:m-0">
        <dt>Date</dt><dd>{when}</dd>
        {sale.tableName && <><dt>Served at</dt><dd className="receipt-table font-bold">{sale.tableName}</dd></>}
        {sale.orderType && <><dt>Order</dt><dd className="receipt-order-type font-bold">{sale.orderType}</dd></>}
        {preferences.showCashier && sale.cashier?.name && <><dt>Cashier</dt><dd>{sale.cashier.name}</dd></>}
        {customer && <><dt>Customer</dt><dd className="font-bold">{sale.customer.name}</dd></>}
        {customer && sale.customer.phone && <><dt>Phone</dt><dd>{sale.customer.phone}</dd></>}
      </dl>
      <div className={cx("receipt-columns border-y-2 border-solid border-black py-[3px] font-bold", cols)}><span>Item</span><span>Qty</span><span>Price</span><span>Amount</span></div>
      <div className="flex flex-col">
        {sale.items.map((item, index) => {
          const addonEach = (item.addons || []).reduce((sum, addon) => sum + (Number(addon.price) || 0), 0);
          const total = item.lineTotal ?? item.quantity * (item.unitPrice + addonEach);
          return (
            <section className="receipt-item py-[2px] print:break-inside-avoid" key={index}>
              <div className={cols}>
                <span className="font-semibold">{item.productName}{item.variant && ` (${item.variant.name})`}</span>
                <span>{item.quantity}</span>
                <span>{amount(item.unitPrice)}</span>
                <span className="font-semibold">{amount(total)}</span>
              </div>
              {item.combo?.length > 0 && <p className="receipt-combo pl-[2mm] text-[0.88em]">{item.combo.map(comboLine).join(", ")}</p>}
              {(item.addons || []).map((addon, i) => (
                <div className={cx(cols, "[&>span]:text-[0.88em]")} key={i}><span className="pl-[2mm]">+ {addon.name}</span><span>{item.quantity}</span><span>{amount(addon.price)}</span><span /></div>
              ))}
              {item.productDiscount && <p className="pl-[2mm] text-[0.88em]">{item.productDiscount.name || "Offer"}: {item.productDiscount.type === "percentage" ? `${item.productDiscount.value}% off` : `${amount(item.productDiscount.value)} off`} (was {amount(item.listPrice)})</p>}
              {item.note && <p className="pl-[2mm] text-[0.88em] italic">Note: {item.note}</p>}
            </section>
          );
        })}
      </div>
      <div className={cx("receipt-subtotal border-t-2 border-solid border-black py-[3px] font-bold", cols)}>
        <span>Total Qty: {quantity}</span>
        <span className="col-span-2 !text-right">Sub Total</span>
        <span>{amount(sale.subtotal)}</span>
      </div>
      <div className={cx("receipt-total", line)}><span>Discount</span><span>{sale.discount?.amount > 0 ? "−" : ""}{formatCurrency(sale.discount?.amount || 0)}</span></div>
      {sale.loyaltyDiscount > 0 && <div className={cx("receipt-total", line)}><span>Rewards discount</span><span>−{formatCurrency(sale.loyaltyDiscount)}</span></div>}
      {sale.charge && <div className={cx("receipt-total", line)}><span>{sale.charge.label}</span><span>{formatCurrency(sale.charge.amount)}</span></div>}
      {sale.tax?.enabled && <div className={cx("receipt-total", line)}><span>GST ({sale.tax.rate}%)</span><span>{formatCurrency(sale.tax.amount)}</span></div>}
      <div className={cx("receipt-total grand flex items-center justify-between gap-2 rounded-[4px] border-b-[3px] border-solid border-black px-2 py-[5px] font-extrabold print:break-inside-avoid", invert)}>
        <strong>TOTAL</strong>
        <strong className="whitespace-nowrap text-[1.55em] leading-none">{formatCurrency(sale.total)}</strong>
      </div>
      {preferences.showPayment && (
        <div className="receipt-payment sale-payment-breakdown flex flex-col">
          {sale.advance && <div className={line}><span>Advance, order #{sale.advance.number}</span><span>{formatCurrency(sale.advance.amount)}</span></div>}
          <div className={cx(line, "font-bold")}><span>Paid by</span><span>{paymentLabel(sale.paymentMethod)}</span></div>
          {sale.paymentMethod === "Split" && payments.map((p) => <div className={cx(line, "pl-[2mm]")} key={p.method}><span>{paymentLabel(p.method)}</span><span>{formatCurrency(p.amount)}</span></div>)}
          {sale.cashReceived !== undefined && sale.cashReceived !== null && (
            <>
              <div className={line}><span>Cash received</span><span>{formatCurrency(sale.cashReceived)}</span></div>
              <div className={cx(line, "font-bold")}><span>Change returned</span><span>{formatCurrency(sale.changeGiven)}</span></div>
            </>
          )}
        </div>
      )}
      {sale.refunds?.length > 0 && (
        <section className="receipt-refunds border-t border-dashed border-black pt-1 print:break-inside-avoid">
          <p className="text-[0.85em] font-extrabold tracking-[0.04em]">RETURNED</p>
          {sale.refunds.flatMap((refund) => refund.items.map((item, i) => <p key={refund._id + i}>{item.quantity} × {item.productName}{item.variant && ` (${item.variant.name})`}</p>))}
          <div className={cx(line, "font-bold")}><span>Money returned</span><span>{formatCurrency(refundedTotal(sale))}</span></div>
        </section>
      )}
      {summary && (
        <section className="receipt-loyalty mt-1 flex flex-col gap-[3px] rounded-[6px] border-[1.5px] border-solid border-black px-2 py-1.5 print:break-inside-avoid">
          <p className="text-[0.85em] font-extrabold tracking-[0.04em]">YOUR REWARDS</p>
          {summary.cashbackEarned > 0 && <div className={cx(line, "font-bold")}><span>Cashback earned</span><span>+{formatCurrency(summary.cashbackEarned)}</span></div>}
          {summary.walletRedeemed > 0 && <div className={line}><span>Wallet used</span><span>−{formatCurrency(summary.walletRedeemed)}</span></div>}
          {Number.isFinite(summary.walletBalance) && <div className={line}><span>Wallet balance</span><span>{formatCurrency(summary.walletBalance)}</span></div>}
          {summary.walletExpiring && <p className="receipt-expiry font-bold">{formatCurrency(summary.walletExpiring.amount)} expires soon: use it by {shortDate(summary.walletExpiring.by)}</p>}
          {(Number.isFinite(summary.stampCount) && summary.stampRequired ? true : summary.stampEarned > 0) && (Number.isFinite(summary.stampCount) && summary.stampRequired
            ? <div className={cx(line, "items-center")}><span>Stamps {summary.stampCount}/{summary.stampRequired}</span><span className="inline-flex flex-wrap justify-end gap-[3px]">{Array.from({ length: summary.stampRequired }, (_, i) => <span key={i} className={cx("inline-block size-[1.05em] rounded-full border-[1.5px] border-solid border-black", i < summary.stampCount && cx("bg-black", ink))} />)}</span></div>
            : <div className={line}><span>Stamps earned</span><span>{summary.stampEarned}</span></div>)}
          {unlocked.includes("STAMP") && <p className={cx("rounded-[4px] px-1 py-[3px] text-center font-extrabold", invert)}>FREE DRINK ON NEXT VISIT</p>}
          {summary.stampRewardBy && <p className="receipt-reward-by">Free drink: use by {shortDate(summary.stampRewardBy)}</p>}
          {summary.tierReached && <p className="receipt-tier font-bold">You are now a {summary.tierReached} member</p>}
          {unlocked.filter((r) => r !== "STAMP").map((r) => <div className={line} key={r}><span>Reward unlocked</span><span>{rewardNames[r] || r}</span></div>)}
          {Number.isFinite(summary.visitCount) && summary.visitRequired && <div className={line}><span>Visit streak</span><span>{summary.visitCount} of {summary.visitRequired}{summary.visitDeadline && summary.visitCount < summary.visitRequired && ` · by ${new Date(summary.visitDeadline).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" })}`}</span></div>}
          {!summary.cashbackEarned && !summary.walletRedeemed && !summary.stampEarned && !unlocked.length && !Number.isFinite(summary.walletBalance) && <p>No rewards on this bill</p>}
        </section>
      )}
      <footer className="mt-1 flex flex-col items-center text-center print:break-inside-avoid">
        <strong className="block text-[1.9em] font-normal leading-[1.25]" style={{ fontFamily: "var(--font-kaushan, 'Segoe Script'), 'Segoe Script', 'Brush Script MT', cursive" }}>Thank you!</strong>
        <span className="block font-bold">Visit again · Stay fresh</span>
        <hr className="my-1.5 w-full border-0 border-t border-dashed border-black" />
        <span className="receipt-footer-line block whitespace-pre-line text-[0.8em]">{customFooter ? footer : sale.customer || !loyaltyEnabled ? "Keep this bill for exchanges and rewards" : "Share your phone number next time to earn rewards"}</span>
        <div className="receipt-cut-space flex h-[10mm] min-h-[10mm] w-full items-end justify-center break-inside-avoid" aria-hidden="true"><span className="receipt-end-mark block w-[4mm] border-b-[0.25mm] border-solid border-black" /></div>
      </footer>
    </article>
  );
}
// For whoever makes the drinks: large, only what to make, no prices. It uses the
// receipt's class so the same print setup sizes it for the roll.
export function KitchenTicket({ sale }) {
  const width = sale.business.receiptSize || "80mm";
  const token = tokenOf(sale);
  const count = sale.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  return (
    <article
      className={cx("receipt kitchen-ticket mx-auto box-border flex max-w-full flex-col gap-1 bg-white px-[3mm] leading-[1.25] text-black [overflow-wrap:anywhere]", width === "58mm" ? "text-[12px]" : "text-[14px]")}
      style={{ width, fontFamily: "var(--font-inter, Arial), Arial, sans-serif" }}
    >
      <header className="flex flex-col items-center pt-1 text-center">
        <p className="text-[0.85em] font-bold tracking-[0.06em]">KITCHEN TICKET</p>
        {token
          ? <p className="kitchen-token text-[3.4em] font-extrabold leading-none">{token}</p>
          : <p className="text-[1.6em] font-extrabold leading-tight">{sale.invoiceNumber}</p>}
      </header>
      {sale.tableName && <p className="text-center text-[1.5em] font-extrabold leading-tight">{sale.tableName}</p>}
      {sale.orderType && <p className="kitchen-order-type text-center text-[1.5em] font-extrabold leading-tight">{sale.orderType}</p>}
      <p className="border-b-2 border-solid border-black pb-1 text-center text-[0.85em]">{token && `${sale.invoiceNumber} · `}{printedAt(sale.createdAt)}</p>
      {sale.items.map((item, index) => (
        <section key={index} className="kitchen-item grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 border-b border-dashed border-black py-1 print:break-inside-avoid">
          <strong className="text-[1.4em] font-extrabold leading-tight tabular-nums">{item.quantity}×</strong>
          <div>
            <p className="text-[1.2em] font-bold leading-tight">{item.productName}{item.variant && ` (${item.variant.name})`}</p>
            {(item.combo || []).map((part, i) => <p key={"c" + i} className="font-semibold">{comboLine(part)}</p>)}
            {(item.addons || []).map((addon, i) => <p key={i} className="font-semibold">+ {addon.name}</p>)}
            {item.note && <p className="border-l-[3px] border-solid border-black pl-1.5 font-bold">{item.note}</p>}
          </div>
        </section>
      ))}
      {sale.note && <p className="border-2 border-solid border-black px-1.5 font-bold">{sale.note}</p>}
      <p className="flex justify-between gap-2 font-bold"><span>{count} {count === 1 ? "item" : "items"}</span>{sale.customer?.name && <span className="truncate">{sale.customer.name}</span>}</p>
      <div className="flex h-[10mm] min-h-[10mm] w-full items-end justify-center" aria-hidden="true"><span className="receipt-end-mark block w-[4mm] border-b-[0.25mm] border-solid border-black" /></div>
    </article>
  );
}
// Given to the customer, or kept with the order, until it is billed.
export function OrderSlip({ order, business }) {
  const width = business.receiptSize || "80mm";
  return (
    <article
      className={cx("receipt order-slip mx-auto box-border flex max-w-full flex-col gap-1 bg-white px-[3mm] leading-[1.3] text-black tabular-nums [overflow-wrap:anywhere]", width === "58mm" ? "text-[10.5px]" : "text-[12.5px]")}
      style={{ width, fontFamily: "var(--font-inter, Arial), Arial, sans-serif" }}
    >
      <header className="pt-[4mm] text-center">
        <p className="text-[1.3em] font-extrabold">Karikku Juice Shop</p>
        <p className="font-bold">Ph 95265 32437</p>
        <p className="mt-1 border-2 border-solid border-black py-0.5 text-[1.3em] font-extrabold">ADVANCE ORDER #{order.orderNumber}</p>
      </header>
      <p className="text-center text-[1.1em] font-bold">Wanted {printedAt(order.dueAt)}</p>
      {order.orderType && <p className="text-center font-bold">{order.orderType}</p>}
      <p><b>{order.customer.name}</b>, {order.customer.phone}</p>
      {order.note && <p className="whitespace-pre-line italic">Note: {order.note}</p>}
      <div className="border-y-2 border-solid border-black py-1">
        {order.items.map((item, index) => (
          <section key={index} className="py-[2px] print:break-inside-avoid">
            <div className={line}><span className="font-semibold">{item.quantity} × {item.productName}{item.variant && ` (${item.variant.name})`}</span><span>{amount(item.lineTotal)}</span></div>
            {item.combo?.length > 0 && <p className="pl-[2mm] text-[0.88em]">{item.combo.map(comboLine).join(", ")}</p>}
            {item.addons?.length > 0 && <p className="pl-[2mm] text-[0.88em]">{item.addons.map((addon) => `+ ${addon.name}`).join(", ")}</p>}
            {item.note && <p className="pl-[2mm] text-[0.88em] italic">Note: {item.note}</p>}
          </section>
        ))}
      </div>
      {order.discount?.amount > 0 && <div className={line}><span>Discount</span><span>−{formatCurrency(order.discount.amount)}</span></div>}
      {order.charge && <div className={line}><span>{order.charge.label}</span><span>{formatCurrency(order.charge.amount)}</span></div>}
      {order.tax?.enabled && <div className={line}><span>GST ({order.tax.rate}%)</span><span>{formatCurrency(order.tax.amount)}</span></div>}
      <div className={cx(line, "text-[1.2em] font-extrabold")}><span>Total</span><span>{formatCurrency(order.total)}</span></div>
      <div className={line}><span>Advance paid</span><span>{formatCurrency(paidOn(order))}</span></div>
      <div className={cx(line, "font-bold")}><span>Left to pay</span><span>{formatCurrency(balanceOf(order))}</span></div>
      <div className="flex h-[10mm] min-h-[10mm] w-full items-end justify-center" aria-hidden="true"><span className="receipt-end-mark block w-[4mm] border-b-[0.25mm] border-solid border-black" /></div>
    </article>
  );
}
// Prints straight to this device's Bluetooth printer when one is chosen, and
// otherwise through the print screen. `getContent` returns the element for
// the print screen, `jobs` the same thing for the printer.
export function usePrint({ documentTitle, onDone }) {
  const viaScreen = useReactToPrint({ documentTitle, onAfterPrint: onDone, onPrintError: onDone, print: printThermalReceipt });
  return useCallback(async (getContent, jobs) => {
    const printer = chosenPrinter();
    if (!printer) return viaScreen(getContent);
    try {
      await printJobs(jobs, printer);
      onDone?.();
    } catch (error) {
      // Keep what is on the page until they have chosen.
      toast.error(error.message || "The printer did not answer", {
        duration: 15000,
        action: { label: "Use print screen", onClick: () => viaScreen(getContent) },
        ...(onDone ? { onDismiss: onDone, onAutoClose: onDone } : {}),
      });
    }
  }, [viaScreen, onDone]);
}
const receiptJob = (sale, loyaltyEnabled) => ({ type: "receipt", data: sale, loyaltyEnabled, copies: Math.max(1, Math.min(5, sale.business.receipt?.copies || 1)) });
const ticketJob = (sale) => ({ type: "ticket", data: sale });
export function OrderSlipModal({ order, business, onClose }) {
  const contentRef = useRef(null);
  const print = usePrint({ documentTitle: `Order ${order.orderNumber}` });
  return (
    <Modal title={`Order #${order.orderNumber}`} onClose={onClose}>
      <div className="overflow-auto bg-surface-3 px-3 py-6 [&_.receipt]:shadow-card"><div ref={contentRef}><OrderSlip order={order} business={business} /></div></div>
      <footer className={modalFooter}>
        <button type="button" className={btn("secondary")} onClick={onClose}>Close</button>
        <button type="button" className={btn("primary")} onClick={() => print(() => contentRef.current, [{ type: "order", data: order, business }])}><Printer size={18} aria-hidden="true" />Print slip</button>
      </footer>
    </Modal>
  );
}
// The latest saved settings, or the ones this page opened with when offline.
function usePrintSettings(sale) {
  const { settings } = useAuth();
  const latest = useData(sale.unsent ? null : "/settings");
  const current = latest.data || settings;
  return { loading: latest.loading, loyaltyEnabled: current?.loyaltyEnabled === true, kitchen: { ...kitchenDefaults, ...current?.kitchen } };
}
function PrintJob({ sale, loyaltyEnabled, receipt = true, ticket = false }) {
  return <>
    {receipt && <ReceiptPrintContent sale={sale} loyaltyEnabled={loyaltyEnabled} />}
    {ticket && <div className={receipt ? "receipt-extra-copy" : ""}><KitchenTicket sale={sale} /></div>}
  </>;
}
export function KitchenTicketModal({ sale, onClose }) {
  const contentRef = useRef(null);
  const print = usePrint({ documentTitle: `Kitchen ${sale.invoiceNumber}` });
  return (
    <Modal title="Kitchen ticket" onClose={onClose}>
      <div className="overflow-auto bg-surface-3 px-3 py-6 [&_.receipt]:shadow-card"><div ref={contentRef}><KitchenTicket sale={sale} /></div></div>
      <footer className={modalFooter}>
        <button type="button" className={btn("secondary")} onClick={onClose}>Close</button>
        <button type="button" className={btn("primary")} onClick={() => print(() => contentRef.current, [ticketJob(sale)])}><Printer size={18} aria-hidden="true" />Print ticket</button>
      </footer>
    </Modal>
  );
}
export function ReceiptPrintContent({ sale, contentRef, loyaltyEnabled }) {
  return <div ref={contentRef}>{Array.from({length: Math.min(5, sale.business.receipt?.copies || 1)}, (_, i)=><div key={i} style={{breakAfter: i < (sale.business.receipt?.copies || 1)-1 ? "page" : "auto"}}><Receipt sale={sale} loyaltyEnabled={loyaltyEnabled}/></div>)}</div>;
}
export function AutomaticReceiptPrint({ sale, onDone, receipt = true, ticket = false }) {
  const settings = usePrintSettings(sale);
  const contentRef=useRef(null), started=useRef(false);
  const print=usePrint({documentTitle:sale.invoiceNumber,onDone});
  const jobs=[receipt&&receiptJob(sale,settings.loyaltyEnabled),ticket&&ticketJob(sale)].filter(Boolean);
  const start=useEffectEvent(()=>print(()=>contentRef.current,jobs));
  useEffect(()=>{if(!settings.loading && !started.current){started.current=true;start();}},[settings.loading]);
  return <div style={{position:"fixed",left:"-10000px",top:0}} aria-hidden="true"><div ref={contentRef}><PrintJob sale={sale} loyaltyEnabled={settings.loyaltyEnabled} receipt={receipt} ticket={ticket}/></div></div>;
}
export function ReceiptModal({ sale, onClose, success = false, doneLabel = "New sale", autoPrint = false, autoTicket = false }) {
  const settings = usePrintSettings(sale);
  const contentRef = useRef(null), ticketRef = useRef(null), autoRef = useRef(null);
  const offerTicket = settings.kitchen.ticket && sale.status === "COMPLETED" && Boolean(sale._id);
  const started = useRef(false);
  const print = usePrint({ documentTitle: sale.invoiceNumber });
  const startAuto = useEffectEvent(() => print(() => autoRef.current, [autoPrint && receiptJob(sale, settings.loyaltyEnabled), autoTicket && ticketJob(sale)].filter(Boolean)));
  useEffect(()=>{if((autoPrint || autoTicket) && !settings.loading && !started.current){started.current=true;startAuto();}},[autoPrint,autoTicket,settings.loading]);
  const renderReceipt = invoice => <>
    <Receipt sale={invoice} loyaltyEnabled={settings.loyaltyEnabled} />
    {Array.from({length:Math.max(0,Math.min(5,invoice.business.receipt?.copies||1)-1)},(_,i)=><div className="receipt-extra-copy mt-4 print:mt-0 print:break-before-page" key={i}><Receipt sale={invoice} loyaltyEnabled={settings.loyaltyEnabled}/></div>)}
  </>;
  return (
    <Modal
      title={success ? "Sale complete" : sale.invoiceNumber}
      fullscreen={success}
      onClose={onClose}
      hideHeader={success}
    >
      <div
        className={cx("receipt-preview", success ? "payment-success-preview mx-auto grid min-h-0 w-full max-w-[560px] flex-1 content-center gap-5 overflow-y-auto px-4 pb-4 pt-[calc(1.75rem+env(safe-area-inset-top))] md:px-8" : "overflow-auto bg-surface-3 px-3 py-6 [&_.receipt]:shadow-card")}
      >
        {success
          ? <><SaleComplete sale={sale} loyaltyEnabled={settings.loyaltyEnabled} /><div className="receipt-print-source fixed -left-[10000px] top-0" aria-hidden="true"><div ref={contentRef}>{renderReceipt(sale)}</div></div></>
          : <div ref={contentRef}>{renderReceipt(sale)}</div>}
        {(offerTicket || autoPrint || autoTicket) && (
          <div className="fixed -left-[10000px] top-0" aria-hidden="true">
            {offerTicket && <div ref={ticketRef}><KitchenTicket sale={sale} /></div>}
            {(autoPrint || autoTicket) && <div ref={autoRef}><PrintJob sale={sale} loyaltyEnabled={settings.loyaltyEnabled} receipt={autoPrint} ticket={autoTicket} /></div>}
          </div>
        )}
      </div>
      <footer className={success ? "flex shrink-0 items-center justify-center gap-2.5 border-t border-line-soft bg-surface px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3 md:pt-4" : modalFooter}>
        <button
          className={cx(btn("secondary"), success && "min-h-14 rounded-[14px] max-md:w-14 max-md:px-0 md:min-w-44")}
          aria-label="Print receipt"
          title="Print receipt"
          disabled={settings.loading}
          onClick={() => print(() => contentRef.current, [receiptJob(sale, settings.loyaltyEnabled)])}
        >
          <Printer size={20} />
          <span className={success ? "max-md:sr-only" : ""}>Print receipt</span>
        </button>
        {offerTicket && (
          <button
            className={cx(btn("secondary"), success && "min-h-14 rounded-[14px] max-md:w-14 max-md:px-0")}
            aria-label="Print kitchen ticket"
            title="Print kitchen ticket"
            disabled={settings.loading}
            onClick={() => print(() => ticketRef.current, [ticketJob(sale)])}
          >
            <CookingPot size={20} />
            <span className={success ? "max-md:sr-only" : ""}>Kitchen ticket</span>
          </button>
        )}
        <button className={cx(btn("primary"), success && "min-h-14 flex-1 rounded-[14px] text-[17px] font-bold md:max-w-72")} onClick={onClose} autoFocus={success}>
          {success ? doneLabel : "Close"}
        </button>
      </footer>
    </Modal>
  );
}

// The top of the success screen (TabletPaySuccess, PhonePaySuccess): a tick,
// what was paid, the change to give back and what the customer earned.
function SaleComplete({ sale, loyaltyEnabled }) {
  const change = Number(sale.changeGiven) || 0;
  const token = tokenOf(sale);
  const method = { Cash: "in cash", UPI: "by GPay / UPI", Card: "by card", Split: "by split payment" }[sale.paymentMethod] || (sale.paymentMethod ? `by ${String(sale.paymentMethod).toLowerCase()}` : "");
  const earned = loyaltyEnabled ? sale.loyaltySummary : null;
  const rewards = earned ? [
    earned.cashbackEarned > 0 && { icon: WalletCards, tone: "bg-brand-soft text-brand", title: `+${formatCurrency(earned.cashbackEarned)} cashback`, note: Number.isFinite(earned.walletBalance) ? `Wallet is now ${formatCurrency(earned.walletBalance)}` : "Added to the wallet" },
    earned.stampEarned > 0 && { icon: Stamp, tone: "bg-warning-soft text-warning", title: `${earned.stampEarned} ${earned.stampEarned === 1 ? "stamp" : "stamps"} earned`, note: earned.stampRequired ? `${earned.stampCount} of ${earned.stampRequired} on the stamp card` : "On the stamp card" },
    earned.rewardsUnlocked?.length > 0 && { icon: Gift, tone: "bg-warning-soft text-warning", title: earned.rewardsUnlocked.includes("STAMP") ? "Free drink unlocked" : "Reward unlocked", note: earned.rewardsUnlocked.includes("STAMP") ? "Stamp card complete · on the next visit" : earned.rewardsUnlocked.join(", ") },
    earned.visitRequired > 0 && earned.visitCount > 0 && { icon: CalendarCheck, tone: "bg-info-soft text-info", title: `Visit streak ${earned.visitCount} of ${earned.visitRequired}`, note: earned.visitCount < earned.visitRequired ? `${earned.visitRequired - earned.visitCount} more ${earned.visitRequired - earned.visitCount === 1 ? "visit" : "visits"} to the reward` : "Streak complete" },
    earned.tierReached && { icon: Award, tone: "bg-warning-soft text-warning", title: `Now a ${earned.tierReached} member`, note: "From their spending in the last 12 months" },
    earned.walletExpiring && { icon: WalletCards, tone: "bg-warning-soft text-warning", title: `${formatCurrency(earned.walletExpiring.amount)} expires soon`, note: `Tell them to use it by ${shortDate(earned.walletExpiring.by)}` },
    earned.walletRedeemed > 0 && { icon: WalletCards, tone: "bg-surface-3 text-neutral-ink", title: `${formatCurrency(earned.walletRedeemed)} wallet used`, note: "Taken off this bill" },
  ].filter(Boolean) : [];
  return (
    <section className="flex min-w-0 flex-col items-center gap-4 text-center animate-pop-in" aria-label="Sale summary">
      <span className="grid size-[72px] place-items-center rounded-full bg-brand text-on-brand md:size-16" aria-hidden="true">
        <Check size={36} strokeWidth={2.5} />
      </span>
      <div>
        <p className="font-display text-[28px] font-semibold leading-tight md:text-[26px]" aria-hidden="true">Sale complete</p>
        <p className="mt-1 text-[15px] text-fg-2">{sale.advance?.amount ? `${formatCurrency(sale.total)} paid, ${formatCurrency(sale.advance.amount)} of it in advance` : <>{formatCurrency(sale.total)} paid{method && ` ${method}`}</>}</p>
      </div>
      {token && (
        <div className="sale-token min-w-36 rounded-card border-2 border-accent bg-surface px-6 py-2.5">
          <p className="text-[13px] font-semibold text-fg-2">Token</p>
          <p className="font-display text-[40px] font-bold leading-none tabular-nums">{token}</p>
        </div>
      )}
      {sale.unsent && (
        <p className="flex max-w-md items-start gap-2.5 rounded-card bg-warning-soft px-4 py-3 text-left text-[13.5px] text-warning">
          <CloudOff size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span><b className="font-semibold">Saved on this device.</b> It is sent when the connection returns, and gets its final bill number then.</span>
        </p>
      )}
      {sale.cashReceived !== undefined && change > 0 && (
        <div className="rounded-card bg-brand-soft px-5 py-3 text-brand-ink">
          <p className="text-[13px] font-semibold">Give back</p>
          <p className="font-display text-[34px] font-bold leading-tight tabular-nums">{formatCurrency(change)}</p>
        </div>
      )}
      <p className="text-[12px] text-fg-2">{[sale.invoiceNumber, sale.customer?.name].filter(Boolean).join(" · ")}</p>
      {rewards.length > 0 && (
        <div className="w-full max-w-md rounded-card border border-line bg-surface px-3.5 py-1 text-left">
          <p className="pb-1.5 pt-2.5 text-[12px] font-bold uppercase tracking-[0.06em] text-fg-2">{sale.customer?.name ? `${sale.customer.name.split(" ")[0]} earned` : "Rewards earned"}</p>
          {rewards.map(({ icon: Icon, tone, title, note }) => (
            <div key={title} className="flex items-center gap-3 border-t border-line-soft py-3 first-of-type:border-t-0">
              <span className={cx("grid size-10 shrink-0 place-items-center rounded-control", tone)} aria-hidden="true"><Icon size={20} /></span>
              <div className="min-w-0">
                <p className="text-[14px] font-bold">{title}</p>
                <p className="text-[13px] text-fg-2">{note}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
