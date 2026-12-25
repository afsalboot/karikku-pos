"use client";
import { useEffect, useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import { ArrowLeft, ChevronDown, ChevronRight, ChevronUp, GripVertical, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/modal";
import { EmptyState, ErrorBanner, Notice } from "@/components/ui/shared";
import { alert, badge, btn, cx, iconBtn, modalBody, modalFooter } from "@/components/ui/kit";
import { usePhone } from "@/components/ui/use-media";
import { api } from "@/lib/client";

// Everything on the menu in today's order, hidden items too: they keep their place.
async function wholeMenu() {
  const page = (n) => api(`/products?view=pos&limit=500&page=${n}`);
  const [categories, first] = await Promise.all([api("/categories"), page(1)]);
  const rest = await Promise.all(Array.from({ length: Math.max(0, first.pages - 1) }, (_, i) => page(i + 2)));
  const products = [first, ...rest].flatMap((result) => result.items);
  return categories.map((category) => ({ ...category, products: products.filter((product) => product.categoryId?._id === category._id) }));
}

// Drag categories, and the products inside each, into the shop's own order.
export default function MenuOrder({ onClose, onSaved }) {
  const phone = usePhone();
  const [menu, setMenu] = useState(null);
  const [open, setOpen] = useState("");
  const [changed, setChanged] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let gone = false;
    wholeMenu().then((loaded) => { if (!gone) { setMenu(loaded); setError(""); } }, (problem) => { if (!gone) setError(problem.message); });
    return () => { gone = true; };
  }, [attempt]);
  const category = menu?.find((one) => one._id === open);
  const rows = category ? category.products : menu;
  function arrange(next) {
    setChanged(true);
    setMenu(category ? menu.map((one) => (one._id === open ? { ...one, products: next } : one)) : next);
  }
  async function save() {
    setPending(true);
    setError("");
    try {
      await api("/products/order", { method: "PATCH", body: { categories: menu.map((one) => one._id), products: menu.flatMap((one) => one.products.map((product) => product._id)) } });
      toast.success("Menu order saved");
      onSaved();
    } catch (problem) {
      setError(problem.message);
      setPending(false);
    }
  }
  return (
    <Modal title="Arrange the menu" fullscreen={phone} closable={!pending} onClose={onClose}>
      <div className={cx(modalBody, "gap-3!")}>
        {!menu && (error ? <ErrorBanner message={error} retry={() => setAttempt(attempt + 1)} /> : <Notice loading />)}
        {category && <button type="button" className={cx(btn("ghost"), "-ml-2 self-start")} onClick={() => setOpen("")}><ArrowLeft size={17} aria-hidden="true" />All categories</button>}
        {category && <h3 className="font-display text-[18px] font-semibold">{category.name}</h3>}
        {menu && <p className="text-[13.5px] text-fg-2">{category ? "Drag a product by its handle, or use the arrows." : "New sale and the QR menu follow this order. Drag a category by its handle or use the arrows, and tap one to arrange its products."}</p>}
        {rows && (rows.length ? (
          <Reorder.Group axis="y" values={rows} onReorder={arrange} className="m-0 flex list-none flex-col gap-2 p-0">
            {rows.map((row, i) => (
              <Row key={row._id} row={row} count={category ? null : row.products.length} disabled={pending} first={!i} last={i === rows.length - 1} onOpen={category ? null : () => setOpen(row._id)} onMove={(by) => { const next = [...rows]; next.splice(i + by, 0, next.splice(i, 1)[0]); arrange(next); }} />
            ))}
          </Reorder.Group>
        ) : <EmptyState message={category ? "No products in this category" : "No categories yet"} />)}
        {menu && error && <p className={alert("danger")} role="alert">{error}</p>}
      </div>
      <footer className={modalFooter}>
        <button type="button" className={btn("secondary")} disabled={pending} onClick={onClose}>Cancel</button>
        <button type="button" className={cx(btn("primary"), "flex-[2]")} disabled={pending || !changed} onClick={save}>{pending && <LoaderCircle size={17} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}{pending ? "Saving…" : "Save order"}</button>
      </footer>
    </Modal>
  );
}

function Row({ row, count, first, last, disabled, onOpen, onMove }) {
  const drag = useDragControls();
  return (
    <Reorder.Item value={row} dragListener={false} dragControls={drag} className={cx("menu-order-row flex items-center gap-1 rounded-control border border-line bg-surface py-1 pl-1 pr-1.5", row.active === false && "text-fg-2")}>
      <span className="grid h-11 w-9 shrink-0 cursor-grab touch-none place-items-center text-fg-3 active:cursor-grabbing" aria-hidden="true" onPointerDown={(event) => { if (!disabled) drag.start(event); }}><GripVertical size={19} /></span>
      {onOpen ? (
        <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left" aria-label={`Arrange ${row.name}`} onClick={onOpen}>
          <span className="min-w-0 truncate text-[15px] font-semibold">{row.name}</span>
          <span className="shrink-0 text-[13px] text-fg-2">{count}</span>
          <ChevronRight size={16} className="shrink-0 text-fg-3" aria-hidden="true" />
        </button>
      ) : <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{row.name}</span>}
      {row.active === false && <span className={badge()}>Hidden</span>}
      <button type="button" className={iconBtn} aria-label={`Move ${row.name} up`} disabled={disabled || first} onClick={() => onMove(-1)}><ChevronUp size={19} /></button>
      <button type="button" className={iconBtn} aria-label={`Move ${row.name} down`} disabled={disabled || last} onClick={() => onMove(1)}><ChevronDown size={19} /></button>
    </Reorder.Item>
  );
}
