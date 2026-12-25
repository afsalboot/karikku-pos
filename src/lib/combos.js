import { cents, money } from "./calculations.js";

// A combo is a product with a list of other products inside it, sold at its own
// price: [{ productId, variantId, quantity }].
export const isCombo = (product) => product?.combo?.length > 0;

// What is inside, with names, or an error when a part cannot be sold now.
// `find` looks a product up by its ID.
export function comboParts(product, find) {
  return product.combo.map((part) => {
    const item = find(part.productId);
    if (!item || item.active === false || item.available === false) throw new Error(`${item?.name || "A product"} in ${product.name} is not available`);
    const variant = item.variantsEnabled ? item.variants.find((v) => String(v._id) === String(part.variantId)) : null;
    if (Boolean(variant) !== Boolean(part.variantId) || (item.variantsEnabled && !variant)) throw new Error(`The sizes of ${item.name} changed. Edit ${product.name}`);
    return { product: item, variant, quantity: part.quantity };
  });
}
export const comboNames = (parts) =>
  parts.map(({ product, variant, quantity }) => ({ name: product.name, ...(variant ? { variant: variant.name } : {}), quantity }));
export const comboLine = ({ name, variant, quantity }) => `${quantity > 1 ? `${quantity} × ` : ""}${name}${variant ? ` (${variant})` : ""}`;
export const comboValue = (parts) =>
  money(parts.reduce((sum, { product, variant, quantity }) => sum + cents(variant ? variant.price : product.basePrice) * quantity, 0));
