import { useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import Modal from "@/components/modal";
import ProductImage from "./product-image";
import { formatCurrency, formatPrice } from "@/lib/client";
import { cents, money, productPrice } from "@/lib/calculations";
import { btn, cx, modalBody, modalFooter } from "@/components/ui/kit";

const tile =
  "relative flex min-h-16 cursor-pointer flex-col justify-center gap-0.5 rounded-[14px] border border-line bg-surface px-3.5 py-2.5 text-left transition-colors hover:border-fg-3 has-checked:border-2 has-checked:border-brand has-checked:bg-brand-soft has-checked:px-[13px] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand";

// Size and add-ons for one product: big tap tiles instead of a dropdown, the
// number to add, and the price on the Add button so it can be read back.
export default function ConfigureProduct({ product, moment, defaultQuantity = 1, allowQuantity = true, onClose, onAdd }) {
  const [variantId, setVariantId] = useState(product.variants.length === 1 ? product.variants[0]._id : "");
  const [addonIds, setAddonIds] = useState([]);
  const [quantity, setQuantity] = useState(Math.max(1, defaultQuantity || 1));
  const priceOf = (list) => productPrice(product, list, moment.today, moment.happy);
  const variant = product.variants.find((v) => v._id === variantId);
  const addons = product.addons.filter((a) => addonIds.includes(a._id));
  const needsSize = product.variantsEnabled && !variant;
  const unit = money(
    cents(priceOf(variant?.price ?? (product.variantsEnabled ? 0 : product.basePrice))) +
      addons.reduce((sum, a) => sum + cents(a.price), 0),
  );
  return (
    <Modal title={product.name} description={product.categoryId?.name} onClose={onClose}>
      <form
        className="pos-configure"
        onSubmit={(e) => {
          e.preventDefault();
          if (!needsSize) onAdd(variant, addons, quantity);
        }}
      >
        <div className={modalBody}>
          {product.imageUrl && (
            <div className="relative -mt-1 aspect-[16/7] w-full overflow-hidden rounded-card bg-surface-3">
              <ProductImage src={product.imageUrl} fit="cover" tint={product.name} width={800} />
            </div>
          )}
          {product.variantsEnabled && (
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-2 flex w-full items-baseline justify-between text-[15px] font-semibold">
                Choose a size
                <span className="text-[12px] font-medium text-fg-2">Required</span>
              </legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {product.variants.map((v) => (
                  <label key={v._id} className={tile}>
                    <input
                      type="radio"
                      name="variant"
                      className="sr-only"
                      value={v._id}
                      checked={variantId === v._id}
                      onChange={() => setVariantId(v._id)}
                      aria-label={`${v.name}, ${formatCurrency(priceOf(v.price))}`}
                    />
                    <strong className="text-[15px] font-semibold leading-tight">{v.name}</strong>
                    <span className="font-display text-[15px] font-semibold text-fg-2 tabular-nums">{formatPrice(priceOf(v.price))}</span>
                    {variantId === v._id && (
                      <span className="absolute right-2 top-2 grid size-5 place-items-center rounded-full bg-brand text-on-brand" aria-hidden="true">
                        <Check size={13} strokeWidth={3} />
                      </span>
                    )}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {product.addonsEnabled && product.addons.length > 0 && (
            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-2 flex w-full items-baseline justify-between text-[15px] font-semibold">
                Add-ons
                <span className="text-[12px] font-medium text-fg-2">Optional</span>
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {product.addons.map((a) => (
                  <label key={a._id} className={cx(tile, "min-h-14 flex-row items-center gap-3")}>
                    <input
                      type="checkbox"
                      className="size-5.5 shrink-0 cursor-pointer accent-brand"
                      checked={addonIds.includes(a._id)}
                      onChange={(e) => setAddonIds(e.target.checked ? [...addonIds, a._id] : addonIds.filter((id) => id !== a._id))}
                    />
                    <span className="min-w-0 flex-1 text-[14.5px] font-medium">{a.name}</span>
                    <strong className="shrink-0 text-[14px] font-semibold text-brand-fg tabular-nums">
                      {Number(a.price) > 0 ? `+${formatPrice(a.price)}` : "Free"}
                    </strong>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {allowQuantity && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-[15px] font-semibold">How many</span>
              <div className="flex items-center overflow-hidden rounded-control border border-line">
                <button type="button" className="grid size-12 place-items-center text-fg hover:enabled:bg-surface-3 disabled:text-disabled" aria-label="One fewer" disabled={quantity <= 1} onClick={() => setQuantity((q) => Math.max(1, q - 1))}>
                  <Minus size={18} />
                </button>
                <output className="w-10 text-center font-display text-[18px] font-semibold tabular-nums" aria-label="Quantity">{quantity}</output>
                <button type="button" className="grid size-12 place-items-center text-fg hover:enabled:bg-surface-3 disabled:text-disabled" aria-label="One more" disabled={quantity >= 99} onClick={() => setQuantity((q) => Math.min(99, q + 1))}>
                  <Plus size={18} />
                </button>
              </div>
            </div>
          )}
        </div>
        <footer className={cx(modalFooter, "flex-nowrap")}>
          <button type="button" className={btn("secondary")} onClick={onClose}>
            Cancel
          </button>
          <button className={cx(btn("primary"), "min-w-0 flex-1 sm:flex-none sm:min-w-52")} disabled={needsSize}>
            {needsSize ? "Choose a size" : <>Add to cart<span className="font-display tabular-nums" aria-hidden="true"> · {formatPrice(money(cents(unit) * quantity))}</span></>}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
