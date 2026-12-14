import ProductImage from "./product-image";
import { memo } from "react";
import { Search } from "lucide-react";
import { formatCurrency, formatPrice } from "@/lib/client";
import { productDiscountCents, productPrice } from "@/lib/calculations";
import { Notice, EmptyState, Pagination } from "@/components/ui/shared";
import { btn } from "@/components/ui/kit";

function ProductBrowser({
  products,
  categories,
  query,
  setQuery,
  category,
  setCategory,
  page,
  setPage,
  pending,
  select,
  items,
}) {
  const visible =
    products.data?.items.filter((product) => product.categoryId?.active) || [];
  return (
    <section className="@container w-full min-w-0 max-w-full" aria-label="Product menu">
      <div className="relative">
        <Search
          size={18}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-2"
          aria-hidden="true"
        />
        <input
          type="search"
          suppressHydrationWarning
          className="h-12 w-full rounded-control border border-line bg-surface pl-11 pr-4 text-[16px] text-fg transition-[border-color,box-shadow] duration-150 placeholder:text-fg-4 focus:border-brand focus:shadow-[inset_0_0_0_1px_var(--k-brand),var(--shadow-ring)] focus:outline-none md:h-11"
          aria-label="Search menu"
          placeholder="Search the menu"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(1);
          }}
        />
      </div>
      <div
        className="-mx-1 my-3 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]"
        role="group"
        aria-label="Product categories"
      >
        {[
          { _id: "", name: "All" },
          { _id: "special", name: "Special" },
          ...(categories.data?.filter((item) => item.active) || []),
        ].map((item) => (
          <button
            key={item._id}
            type="button"
            aria-pressed={category === item._id}
            className={`min-h-11 shrink-0 rounded-full border px-4 text-[13px] font-semibold transition-colors duration-150 ${category === item._id ? "border-fg bg-fg text-surface" : "border-line bg-surface text-fg hover:border-fg-3"}`}
            onClick={() => {
              setCategory(item._id);
              setPage(1);
            }}
          >
            {item.name}
          </button>
        ))}
      </div>
      {categories.error && (
        <p className="mb-3 text-[13px] text-danger-ink" role="alert">
          Categories could not load.{" "}
          <button
            type="button"
            className="underline"
            onClick={categories.refresh}
          >
            Retry
          </button>
        </p>
      )}
      <Notice {...products} retry={products.refresh}>
        {visible.length ? (
          <div className="pos-product-grid grid w-full min-w-0 grid-cols-2 gap-2.5 @lg:grid-cols-3 @lg:gap-3 @3xl:grid-cols-4 @5xl:grid-cols-5 @7xl:grid-cols-6">
            {visible.map((product) => (
              <ProductCard
                key={product._id}
                product={product}
                pending={pending}
                select={select}
                count={items
                  .filter((item) => item.productId === product._id)
                  .reduce((sum, item) => sum + item.quantity, 0)}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            message={
              query || category
                ? "No matching products"
                : "No active products found"
            }
            description={
              query || category
                ? "Try a different search or clear the filters."
                : "Ask an administrator to add active products and categories before taking a sale."
            }
          >
            {query || category ? (
              <button
                className={btn("secondary")}
                type="button"
                onClick={() => {
                  setQuery("");
                  setCategory("");
                  setPage(1);
                }}
              >
                Clear filters
              </button>
            ) : null}
          </EmptyState>
        )}
      </Notice>
      {products.data?.pages > 1 ? (
        <Pagination data={products.data} page={page} setPage={setPage} />
      ) : (
        products.data && (
          <p className="mt-4 text-[13px] text-fg-2">
            {visible.filter((p) => p.available !== false).length} products{" "}
            available
          </p>
        )
      )}
    </section>
  );
}
export default memo(ProductBrowser);

// "20% off" / "₹10 off" while the product's own discount runs.
const discountTag = (product) =>
  productDiscountCents(product, 100000) > 0
    ? product.discount.type === "percentage"
      ? `${product.discount.value}% off`
      : `${formatPrice(product.discount.value)} off`
    : "";

function ProductCard({ product, pending, select, count }) {
  const soldOut = product.available === false;
  const list = product.variantsEnabled
    ? Math.min(...product.variants.map((variant) => variant.price))
    : product.basePrice;
  const price = productPrice(product, list);
  const tag = discountTag(product);
  return (
    <button
      type="button"
      disabled={pending || soldOut}
      className={`pos-product-card group relative flex w-full min-w-0 max-w-full flex-col gap-2 rounded-card bg-surface p-2 text-left transition-[border-color,transform,box-shadow] duration-150 active:enabled:scale-[.97] disabled:cursor-not-allowed ${count > 0 ? "border-2 border-brand p-[7px]" : "border border-line hover:enabled:border-fg-3 hover:enabled:shadow-pop"}`}
      onClick={() => select(product)}
    >
      <div className={`pos-product-media relative aspect-[4/3] w-full min-w-0 overflow-hidden rounded-[10px] bg-surface-3 ${soldOut ? "opacity-45 grayscale" : ""}`}>
        <ProductImage src={product.imageUrl} size={30} fit="cover" tint={product.name} />
        {tag && !soldOut && (
          <span className="absolute left-2 top-2 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-on-accent shadow-mango">
            {tag}
          </span>
        )}
        {count > 0 && (
          <span
            key={count}
            className="absolute right-2 top-2 grid h-6.5 min-w-6.5 place-items-center rounded-full bg-brand px-2 text-[13px] font-bold leading-none text-on-brand animate-badge-pop"
            aria-label={`${count} in cart`}
          >
            {count}
          </span>
        )}
      </div>
      <div className="pos-product-details flex w-full min-w-0 flex-col gap-1 px-1 pb-1">
        <strong className="line-clamp-2 text-[14px] font-semibold leading-[1.25] text-fg">
          {product.name}
        </strong>
        <span className="mt-auto flex items-baseline justify-between gap-2">
          <small className="truncate text-[12px] text-fg-2">
            {product.categoryId?.name}
          </small>
          {soldOut ? (
            <span className="shrink-0 text-[12px] font-semibold text-warning">Sold out</span>
          ) : (
            <span className="shrink-0 font-display text-[16px] font-semibold leading-none text-fg">
              {product.variantsEnabled && (
                <small className="mr-1 font-sans text-[11px] font-medium text-fg-2">from</small>
              )}
              {price < list && (
                <s className="mr-1 font-sans text-[11px] font-medium text-fg-3">{formatPrice(list)}</s>
              )}
              {formatPrice(price)}
            </span>
          )}
        </span>
      </div>
    </button>
  );
}
