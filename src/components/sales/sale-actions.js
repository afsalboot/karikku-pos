import { CookingPot, Eye, Printer, Repeat2, Undo2, Ban, PackageMinus } from "lucide-react";
import ActionMenu from "../ui/action-menu";
import { PayTile } from "./sale-bits";
import { formatCurrency } from "@/lib/client";

// The ⋯ menu for one bill: look, print, sell the same items again; admins
// can also refund or cancel a paid bill.
export default function SaleActions({ menu, phone, onClose, onView, onPrint, onTicket, onDuplicate, admin }) {
  const s = menu.sale;
  const paid = s.status === "COMPLETED";
  return (
    <ActionMenu
      menu={menu}
      phone={phone}
      label="Sale actions"
      onClose={onClose}
      header={{
        title: `${s.invoiceNumber} · ${formatCurrency(s.total)}`,
        subtitle: s.customer?.name || "Walk-in customer",
        visual: <PayTile method={s.paymentMethod} size="sm" />,
      }}
      groups={[
        [
          { label: "View sale", note: "Items, payment and customer", icon: Eye, onSelect: () => onView(s) },
          { label: "Print receipt", note: "Reprint the customer’s bill", icon: Printer, onSelect: () => onPrint(s) },
          ...(onTicket && paid ? [{ label: "Kitchen ticket", note: "Items and notes, no prices", icon: CookingPot, onSelect: () => onTicket(s) }] : []),
          { label: "Sell again", note: "Start a new bill with these items", icon: Repeat2, onSelect: () => onDuplicate(s) },
        ],
        admin && paid
          ? [
              { label: "Return items", note: "Some of the bill comes back", icon: PackageMinus, onSelect: () => onView(s, "ITEMS"), danger: true },
              { label: "Refund", note: "The whole bill goes back", icon: Undo2, onSelect: () => onView(s, "REFUNDED"), danger: true },
              { label: "Cancel sale", note: "Void a bill made by mistake", icon: Ban, onSelect: () => onView(s, "CANCELLED"), danger: true },
            ]
          : [],
      ]}
    />
  );
}
