import { PackagePlus, Plus, Trash2 } from "lucide-react";
import Select from "@/components/ui/select";
import { useData } from "@/hooks/useData";
import { comboValue } from "@/lib/combos";
import { formatCurrency } from "@/lib/client";
import { btn, cx, iconBtn, switchInput } from "@/components/ui/kit";

const empty = () => ({ productId: "", variantId: null, quantity: 1 });
// What is inside a combo: products already on the menu, sold together at the
// price above.
export default function ComboEditor({ productId, combo, price, onChange }) {
  const menu = useData(combo ? "/products?view=pos&limit=500&active=true" : null);
  const products = (menu.data?.items || []).filter((product) => !product.combo && product._id !== productId);
  const find = (id) => products.find((product) => product._id === id);
  const change = (index, value) => onChange(combo.map((part, i) => (i === index ? { ...part, ...value } : part)));
  const parts = (combo || []).map((part) => ({ ...part, product: find(part.productId), variant: find(part.productId)?.variants.find((variant) => variant._id === part.variantId) }));
  const complete = parts.length > 0 && parts.every((part) => part.product && (!part.product.variantsEnabled || part.variant));
  const separately = complete ? comboValue(parts) : 0, saves = separately - Number(price || 0);
  return (
    <section className="combo-editor flex flex-col rounded-card border border-line bg-surface">
      <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-4 py-2.5">
        <span className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand" aria-hidden="true"><PackagePlus size={16} /></span>
          <span className="flex flex-col gap-0.5">
            <strong className="text-[15px] font-semibold text-fg">Combo</strong>
            <small className="text-[13px] text-fg-2">Several products sold together at the base price</small>
          </span>
        </span>
        <input type="checkbox" role="switch" className={switchInput} aria-label="Combo" checked={Boolean(combo)} onChange={(event) => onChange(event.target.checked ? [empty(), empty()] : null)} />
      </label>
      {combo && (
        <div className="flex flex-col gap-2.5 border-t border-line-soft p-3.5">
          {menu.error && <p className="text-[13px] text-danger-ink" role="alert">{menu.error}</p>}
          {menu.data && parts.map((part, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 border-b border-line-soft pb-2.5 last:border-0 sm:flex-nowrap">
              <div className="min-w-0 flex-[1_1_100%] sm:flex-1">
                <Select className="w-full" aria-label={`Combo item ${i + 1}`} required value={part.product ? part.productId : ""} onChange={(event) => { const next = find(event.target.value); change(i, { productId: event.target.value, variantId: next?.variantsEnabled ? next.variants[0]?._id || null : null }); }}>
                  <option value="" disabled>Choose a product</option>
                  {products.map((product) => <option key={product._id} value={product._id}>{product.name}</option>)}
                </Select>
              </div>
              {part.product?.variantsEnabled && (
                <div className="min-w-0 flex-1 sm:max-w-40">
                  <Select className="w-full" aria-label={`Combo item ${i + 1} size`} required value={part.variant ? part.variantId : ""} onChange={(event) => change(i, { variantId: event.target.value })}>
                    <option value="" disabled>Choose a size</option>
                    {part.product.variants.map((variant) => <option key={variant._id} value={variant._id}>{variant.name}</option>)}
                  </Select>
                </div>
              )}
              <input className="w-20! shrink-0" type="number" inputMode="numeric" min="1" max="20" step="1" required aria-label={`Combo item ${i + 1} quantity`} value={part.quantity} onChange={(event) => change(i, { quantity: event.target.value === "" ? "" : Number(event.target.value) })} />
              <button type="button" className={iconBtn} aria-label={`Remove combo item ${i + 1}`} disabled={combo.length <= 1} onClick={() => onChange(combo.filter((_, at) => at !== i))}><Trash2 size={17} /></button>
            </div>
          ))}
          {combo.length < 10 && <button type="button" className={cx(btn("secondary"), "self-start")} onClick={() => onChange([...combo, empty()])}><Plus size={16} aria-hidden="true" />Add item</button>}
          {complete && separately > 0 && (
            <p className="combo-saving text-[13.5px] text-fg-2">
              {formatCurrency(separately)} when bought separately.{" "}
              {Number(price) > 0 && <b className={saves < 0 ? "text-danger-ink" : "text-brand-fg"}>{saves > 0 ? `The customer saves ${formatCurrency(saves)}.` : saves < 0 ? `The combo costs ${formatCurrency(-saves)} more.` : "The combo costs the same."}</b>}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
