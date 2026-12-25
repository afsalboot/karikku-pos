import { Copy, PackagePlus, Layers, PencilLine, Plus, Tag, Clock3, Star } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/client";
import { productDiscountCents, productPrice } from "@/lib/calculations";
import ProductImage from "../pos/product-image";
import { useData } from "@/hooks/useData";
import { Notice } from "../ui/shared";
import { badge, btn, cx } from "@/components/ui/kit";

// The product drawer: a big photo, the price the customer pays, two quick
// switches (sell / show on menu), then sizes, add-ons, offer and history.
function Switch({ label, note, on, disabled, onClick }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="group flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-2 disabled:opacity-60"
    >
      <span className="min-w-0">
        <b className="block text-[14px] font-semibold text-fg">{label}</b>
        <small className="block text-[12px] text-fg-2">{note}</small>
      </span>
      <span className="relative h-[26px] w-11 shrink-0 rounded-full bg-line-strong transition-colors group-aria-checked:bg-brand" aria-hidden="true">
        <span className="absolute left-[3px] top-[3px] size-5 rounded-full bg-white shadow-sm transition-[left] group-aria-checked:left-[21px]" />
      </span>
    </button>
  );
}
function Block({ icon: Icon, title, count, children }) {
  return (
    <section className="flex flex-col rounded-card border border-line bg-surface px-4 py-3">
      <h3 className="mb-1 flex items-center gap-2 text-[13px] font-semibold text-fg-2">
        <Icon size={15} aria-hidden="true" />
        {title}
        {count > 0 && <span className={badge("neutral")}>{count}</span>}
      </h3>
      {children}
    </section>
  );
}
function ComboBlock({ combo }) {
  const menu = useData("/products?view=pos&limit=500").data?.items;
  return (
    <Block icon={PackagePlus} title="In this combo" count={combo.length}>
      {combo.map((part, i) => {
        const product = menu?.find((item) => item._id === part.productId), size = product?.variants.find((variant) => variant._id === part.variantId);
        return (
          <div key={i} className="flex justify-between gap-3 border-b border-line-soft py-2 text-[14px] last:border-0">
            <span>{menu ? product ? `${product.name}${size ? ` (${size.name})` : ""}` : "Removed product" : "…"}</span>
            <strong className="tabular-nums">{part.quantity}×</strong>
          </div>
        );
      })}
    </Block>
  );
}
const endDate = (d) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(`${d}T12:00:00+05:30`));
export const offerText = (p) =>
  p.discount ? (p.discount.type === "percentage" ? `${p.discount.value}% off` : `${formatCurrency(p.discount.value)} off`) : "";

export default function ProductDetails({ id, version, onEdit, onDuplicate, onToggle, busy }) {
  const result = useData(`/products/${id}?v=${version}`);
  const p = result.data;
  const live = p && productDiscountCents(p, 100000) > 0;
  const soldOut = p?.available === false;
  return (
    <Notice {...result} retry={result.refresh}>
      {p && (
        <div className="flex min-h-full flex-col">
          <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
            <div className="relative aspect-[16/10] overflow-hidden rounded-card bg-surface-2">
              <ProductImage src={p.imageUrl} size={48} tint={p.name} fit="cover" width={800} />
              <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                {soldOut && <span className={cx(badge("danger"), "shadow-sm")}>Sold out</span>}
                {!p.active && <span className={cx(badge("neutral"), "shadow-sm")}>Hidden</span>}
                {p.special && (
                  <span className={cx(badge("warning"), "shadow-sm")}>
                    <Star size={12} aria-hidden="true" /> Special
                  </span>
                )}
              </div>
              {live && <span className="absolute bottom-3 left-3 rounded-full bg-accent px-3 py-1 text-[13px] font-bold text-on-accent shadow-sm">{offerText(p)}</span>}
            </div>
            <header className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-[22px] font-semibold leading-tight text-fg">{p.name}</h2>
                <p className="mt-1 text-[13px] text-fg-2">{p.categoryId?.name || "No category"}</p>
              </div>
              <div className="shrink-0 text-right">
                <strong className="figure block text-[24px] font-bold leading-tight tabular-nums text-fg">{formatCurrency(live ? productPrice(p, p.basePrice) : p.basePrice)}</strong>
                {live && <s className="text-[13px] tabular-nums text-fg-3">{formatCurrency(p.basePrice)}</s>}
                {!p.variantsEnabled && <small className="block text-[12px] tabular-nums text-fg-2">{Number.isFinite(p.costPrice) ? `Costs ${formatCurrency(p.costPrice)}` : "Cost not set"}</small>}
              </div>
            </header>
            <div className="overflow-hidden rounded-card border border-line [&>button]:border-b [&>button]:border-line-soft [&>button:last-child]:border-b-0">
              <Switch label="Available to sell" note={soldOut ? "Sold out — greyed out on New sale" : "Cashiers can add it to a sale"} on={!soldOut} disabled={busy} onClick={() => onToggle(p, "available")} />
              <Switch label="Show on menu" note={p.active ? "Listed on New sale" : "Hidden from New sale"} on={p.active} disabled={busy} onClick={() => onToggle(p, "active")} />
            </div>
            {p.discount && (
              <Block icon={Tag} title="Offer">
                <div className="flex items-center justify-between gap-3 py-1.5 text-[14px]">
                  <span>
                    <b className="font-semibold">{offerText(p)}</b>
                    <small className="block text-[12px] text-fg-2">
                      {live ? (p.discount.endsOn ? `Ends ${endDate(p.discount.endsOn)}` : "No end date") : "Ended — customers pay the full price"}
                    </small>
                  </span>
                  <span className={badge(live ? "brand" : "neutral")}>{live ? "Running" : "Ended"}</span>
                </div>
              </Block>
            )}
            {p.combo && <ComboBlock combo={p.combo} />}
            <Block icon={Layers} title="Sizes" count={p.variantsEnabled ? p.variants?.length : 0}>
              {p.variantsEnabled && p.variants?.length ? (
                p.variants.map((v) => (
                  <div key={v._id || v.id || v.name} className="flex items-center justify-between gap-3 border-b border-line-soft py-2 text-[14px] last:border-0">
                    <span>{v.name}</span>
                    <span className="text-right tabular-nums">
                      <strong>{formatCurrency(live ? productPrice(p, v.price) : v.price)}</strong>
                      {live && <s className="ml-1.5 text-[12px] text-fg-3">{formatCurrency(v.price)}</s>}
                      <small className="block text-[12px] text-fg-2">{Number.isFinite(v.cost) ? `Costs ${formatCurrency(v.cost)}` : "Cost not set"}</small>
                    </span>
                  </div>
                ))
              ) : (
                <p className="py-1 text-[13px] text-fg-3">One size — sold at the base price</p>
              )}
            </Block>
            <Block icon={Plus} title="Add-ons" count={p.addonsEnabled ? p.addons?.length : 0}>
              {p.addonsEnabled && p.addons?.length ? (
                p.addons.map((a) => (
                  <div key={a._id || a.id || a.name} className="flex justify-between gap-3 border-b border-line-soft py-2 text-[14px] last:border-0">
                    <span>{a.name}</span>
                    <strong className="tabular-nums">+{formatCurrency(a.price)}</strong>
                  </div>
                ))
              ) : (
                <p className="py-1 text-[13px] text-fg-3">No add-ons</p>
              )}
            </Block>
            <Block icon={Clock3} title="History">
              <dl className="grid grid-cols-2 gap-3 py-1 [&_dt]:text-[12px] [&_dt]:text-fg-2 [&_dd]:m-0 [&_dd]:text-[13px] [&_dd]:font-semibold">
                <div>
                  <dt>Added</dt>
                  <dd>{p.createdAt ? formatDate(p.createdAt) : "—"}</dd>
                </div>
                <div>
                  <dt>Last changed</dt>
                  <dd>{p.updatedAt ? formatDate(p.updatedAt) : "—"}</dd>
                </div>
              </dl>
            </Block>
          </div>
          <footer className="sticky bottom-0 grid grid-cols-[1fr_auto] gap-2.5 border-t border-line bg-surface px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-3 sm:px-5 [&>button]:min-h-12">
            <button className={btn("primary")} disabled={busy} onClick={() => onEdit(p)}>
              <PencilLine size={17} aria-hidden="true" />
              Edit product
            </button>
            <button className={btn("secondary")} disabled={busy} onClick={() => onDuplicate(p)}>
              <Copy size={17} aria-hidden="true" />
              Duplicate
            </button>
          </footer>
        </div>
      )}
    </Notice>
  );
}
