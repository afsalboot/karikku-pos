import { comboNames, comboParts, isCombo } from "./combos.js";
// The shop's own order from "Arrange menu"; anything not in it goes last, by name.
const inOrder = (a, b) => (a.sortOrder ?? Infinity) - (b.sortOrder ?? Infinity) || a.name.localeCompare(b.name);
// Build once per IndexedDB snapshot, not once per keystroke or page change.
export function catalogSnapshot(products, categories) {
  const categoryMap = new Map(
    categories.map((item) => [item.mongoId, { ...item, _id: item.mongoId }]),
  );
  const byId = new Map(products.map((product) => [product.mongoId, product]));
  // A combo is sold out when anything in it is.
  const inside = (product) => {
    if (!isCombo(product)) return {};
    try {
      return { comboItems: comboNames(comboParts(product, (id) => byId.get(String(id)))) };
    } catch {
      return { comboItems: [], available: false };
    }
  };
  return {
    categories: [...categoryMap.values()].sort(inOrder),
    products: products
      .filter((product) => product.active && product.categoryActive)
      .sort(inOrder)
      .map((product) => ({
        ...product,
        ...inside(product),
        _id: product.mongoId,
        searchText: `${product.name} ${product.categoryName}`.toLowerCase(),
        categoryId: categoryMap.get(product.categoryId) || {
          _id: product.categoryId,
          name: product.categoryName,
          active: product.categoryActive,
        },
      })),
  };
}

export function catalogPage(
  snapshot,
  { query = "", category = "", page = 1, limit = 40 },
) {
  const text = query.trim().toLowerCase();
  const matching = snapshot.products.filter(
    (product) =>
      (!category ||
        (category === "special"
          ? product.special
          : product.categoryId._id === category)) &&
      (!text || product.searchText.includes(text)),
  );
  return {
    items: matching.slice((page - 1) * limit, page * limit),
    total: matching.length,
    page,
    pages: Math.ceil(matching.length / limit),
  };
}
