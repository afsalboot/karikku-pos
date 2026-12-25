import { Banknote, CreditCard, Smartphone, Wallet, Split } from "lucide-react";
import { paymentLabel } from "@/lib/payments";
import { badge, cx, paymentTone, statusTone } from "@/components/ui/kit";
import { statusLabel } from "./history-utils";

// Small shared pieces for the sales screens.
export const payIcons = { Cash: Banknote, UPI: Smartphone, Card: CreditCard, Other: Wallet, Split };
const payTile = {
  info: "bg-info-soft text-info",
  warning: "bg-warning-soft text-warning",
  neutral: "bg-surface-3 text-neutral-ink",
};
export function PayTile({ method, size = "md", className = "" }) {
  const Icon = payIcons[method] || Wallet;
  return (
    <span
      className={cx("grid shrink-0 place-items-center rounded-control", size === "sm" ? "size-9" : "size-11", payTile[paymentTone[method] || "neutral"], className)}
      aria-hidden="true"
    >
      <Icon size={size === "sm" ? 16 : 19} />
    </span>
  );
}
export function PartRefundChip() {
  return <span className={badge("warning")}>Part refund</span>;
}
export function StatusChip({ status }) {
  return <span className={badge(statusTone[status] || "neutral")}>{statusLabel(status)}</span>;
}
export function PayChip({ method }) {
  return <span className={badge(paymentTone[method] || "neutral")}>{paymentLabel(method)}</span>;
}
// Payment colours used in bars.
export const payBar = { Cash: "bg-accent", UPI: "bg-info", Card: "bg-fg-3", Other: "bg-fg-4" };
