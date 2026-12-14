import { UserRound, History, Phone, Copy, Pencil } from "lucide-react";
import { toast } from "sonner";
import ActionMenu, { Initials } from "../ui/action-menu";
import { formatPhone } from "@/lib/client";

// The ⋯ menu for one customer: open their card or history, edit, call, copy number.
export default function CustomerActions({ menu, phone, onClose, onView, onEdit }) {
  const c = menu.customer;
  const digits = String(c.phone || "").replace(/\D/g, "");
  return (
    <ActionMenu
      menu={menu}
      phone={phone}
      label="Customer actions"
      onClose={onClose}
      header={{ title: c.name || "Customer", subtitle: formatPhone(c.phone), visual: <Initials name={c.name} size="sm" /> }}
      groups={[
        [
          { label: "View customer", note: "Wallet, rewards and visits", icon: UserRound, onSelect: () => onView(c._id) },
          { label: "Purchase history", note: "Every bill they paid", icon: History, onSelect: () => onView(c._id, true) },
          { label: "Edit customer", note: "Name, phone number or birthday", icon: Pencil, onSelect: () => onEdit(c) },
        ],
        digits
          ? [
              { label: "Call", note: formatPhone(c.phone), icon: Phone, onSelect: () => (window.location.href = `tel:${digits}`) },
              {
                label: "Copy phone number",
                note: "To paste in WhatsApp or SMS",
                icon: Copy,
                onSelect: () =>
                  navigator.clipboard?.writeText(digits).then(
                    () => toast.success("Phone number copied"),
                    () => toast.error("Could not copy"),
                  ),
              },
            ]
          : [],
      ]}
    />
  );
}
