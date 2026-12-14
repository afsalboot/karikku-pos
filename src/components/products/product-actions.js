import { Eye, Pencil, Copy, EyeOff, Ban, CircleCheck, Trash2, Store } from "lucide-react";
import ActionMenu from "../ui/action-menu";
import ProductImage from "../pos/product-image";
import { formatPrice } from "@/lib/client";

// The ⋯ menu for one product: look and change, what the cashier sees, delete.
export default function ProductActions({ menu, phone, onClose, onView, onEdit, onDuplicate, onToggle, onDelete }) {
  const p = menu.product;
  const soldOut = p.available === false;
  return (
    <ActionMenu
      menu={menu}
      phone={phone}
      label="Product actions"
      onClose={onClose}
      header={{
        title: p.name,
        subtitle: formatPrice(p.basePrice),
        visual: (
          <span className="relative size-9 shrink-0 overflow-hidden rounded-[9px] bg-surface">
            <ProductImage src={p.imageUrl} size={16} tint={p.name} fit="cover" />
          </span>
        ),
      }}
      groups={[
        [
          { label: "View product", note: "See prices, sizes and add-ons", icon: Eye, onSelect: () => onView(p) },
          { label: "Edit product", note: "Change name, price or photo", icon: Pencil, onSelect: () => onEdit(p) },
          { label: "Duplicate product", note: "Start a new item from this one", icon: Copy, onSelect: () => onDuplicate(p) },
        ],
        [
          soldOut
            ? { label: "Mark available", note: "Cashiers can sell it again", icon: CircleCheck, onSelect: () => onToggle(p, "available") }
            : { label: "Mark sold out", note: "Greyed out on New sale for now", icon: Ban, onSelect: () => onToggle(p, "available") },
          p.active
            ? { label: "Hide from menu", note: "Removed from New sale until shown", icon: EyeOff, onSelect: () => onToggle(p, "active") }
            : { label: "Show on menu", note: "Put it back on New sale", icon: Store, onSelect: () => onToggle(p, "active") },
        ],
        [{ label: "Delete product", note: "Remove it for good", icon: Trash2, onSelect: () => onDelete(p), danger: true }],
      ]}
    />
  );
}
