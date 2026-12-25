import ProductImage from "./product-image";
import { memo } from "react";
import { Minus, PauseCircle, Search, Sparkles, X } from "lucide-react";
import { formatPrice } from "@/lib/client";
import { cents, money, productOffer } from "@/lib/calculations";
import { comboLine, isCombo } from "@/lib/combos";
import { Notice, EmptyState, Pagination } from "@/components/ui/shared";
import { btn, cx } from "@/components/ui/kit";

// The menu side of New sale: a search and category bar that stays in view
// while the menu scrolls, then a grid of product tiles. Tap a tile to add
// one; tiles already on the sale show how many and a − to take one off.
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
  takeOne,
  items,
  moment,
  heldCount = 0,
  onShowHeld,
}) {
  const visible =
    products.data?.items.filter((product) => product.categoryId?.active) || [];
  const counts = new Map();
  for (const item of items) counts.set(item.productId, (counts.get(item.productId) || 0) + item.quantity);
  const filtered = Boolean(query || category);
  const clear = () => {
    setQuery("");
    setCategory("");
    setPage(1);
  };
  const chips = [
    { _id: "", name: "All" },
    { _id: "special", name: "Special" },
    ...(categories.data?.filter((item) => item.active) || []),
  ];
  return (
    <section className="@container w-full min-w-0 max-w-full" aria-label="Product menu">
      <div className="pos-toolbar sticky top-0 z-[15] -mx-[var(--gutter)] bg-bg/95 px-[var(--gutter)] pb-2.5 lg:mr-0 lg:pr-0 pt-[max(6px,env(safe-area-inset-top))] backdrop-blur-sm md:top-[calc(4rem+env(safe-area-inset-top))] md:pt-2">
        <div className="flex items-center gap-3">
          <div className="relative min-w-0 flex-1">
            <Search
              size={18}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-2"
              aria-hidden="true"
            />
            <input
              type="search"
              suppressHydrationWarning
              className="h-12 w-full rounded-control border border-line bg-surface pl-11 pr-12 text-[16px] text-fg transition-[border-color,box-shadow] duration-150 placeholder:text-fg-4 focus:border-brand focus:shadow-[inset_0_0_0_1px_var(--k-brand),var(--shadow-ring)] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
              aria-label="Search menu"
              placeholder="Search the menu"
              enterKeyHint="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
            />
            {query && (
              <button
                type="button"
                className="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-control text-fg-2 hover:text-fg"
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  setPage(1);
                }}
              >
                <X size={18} />
              </button>
            )}
          </div>
          {heldCount > 0 && (
            <button
              type="button"
              className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-control border border-warning/30 bg-warning-soft px-3.5 text-[14px] font-semibold text-warning"
              aria-label={`Bills on hold, ${heldCount}`}
              onClick={onShowHeld}
            >
              <PauseCircle size={17} aria-hidden="true" />
              Held
              <span className="tabular-nums">{heldCount}</span>
            </button>
          )}
          {products.data && (
            <p className="hidden shrink-0 text-[13px] text-fg-2 @lg:block" aria-live="polite">
              {visible.length} {visible.length === 1 ? "product" : "products"}
            </p>
          )}
        </div>
        <div
          className="-mx-[var(--gutter)] mt-2.5 flex gap-2 overflow-x-auto px-[var(--gutter)] [scrollbar-width:none]"
          role="group"
          aria-label="Product categories"
        >
          {chips.map((item) => {
            const on = category === item._id;
            return (
              <button
                key={item._id}
                type="button"
                aria-pressed={on}
                className={cx(
                  "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-[14px] font-semibold transition-colors duration-150",
                  on ? "border-fg bg-fg text-surface" : "border-line bg-surface text-fg hover:border-fg-3",
                )}
                onClick={() => {
                  setCategory(on && item._id ? "" : item._id);
                  setPage(1);
                }}
              >
                {item._id === "special" && <Sparkles size={15} aria-hidden="true" className={on ? "" : "text-warning"} />}
                {item.name}
              </button>
            );
          })}
        </div>
      </div>
      {categories.error && (
        <p className="mb-3 text-[13px] text-danger-ink" role="alert">
          Categories could not load.{" "}
          <button type="button" className="min-h-11 underline" onClick={categories.refresh}>
            Retry
          </button>
        </p>
      )}
      <Notice {...products} retry={products.refresh}>
        {visible.length ? (
          <div className="pos-product-grid grid w-full min-w-0 grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5 pt-1 @3xl:grid-cols-[repeat(auto-fill,minmax(168px,1fr))] @3xl:gap-3">
            {visible.map((product) => (
              <ProductCard
                key={product._id}
                product={product}
                moment={moment}
                pending={pending}
                select={select}
                takeOne={takeOne}
                count={counts.get(product._id) || 0}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            message={filtered ? "No matching products" : "No active products found"}
            description={
              filtered
                ? query
                  ? `Nothing on the menu matches “${query}”. Check the spelling or try another word.`
                  : "Nothing in this category is on the menu right now."
                : "Ask an administrator to add active products and categories before taking a sale."
            }
          >
            {filtered ? (
              <button className={btn("secondary")} type="button" onClick={clear}>
                Clear filters
              </button>
            ) : null}
          </EmptyState>
        )}
      </Notice>
      {products.data?.pages > 1 && <Pagination data={products.data} page={page} setPage={setPage} />}
    </section>
  );
}
export default memo(ProductBrowser);

// "20% off" / "₹10 off" while the product's own discount or a happy hour runs.
const offerTag = (offer) => (offer ? `${offer.type === "percentage" ? `${offer.value}%` : formatPrice(offer.value)} off` : "");

function ProductCard({ product, moment, pending, select, takeOne, count }) {
  const soldOut = product.available === false;
  const list = product.variantsEnabled
    ? Math.min(...product.variants.map((variant) => variant.price))
    : product.basePrice;
  const offer = productOffer(product, cents(list), moment.today, moment.happy);
  const price = money(cents(list) - (offer?.cents || 0));
  const tag = offerTag(offer);
  const options = product.variantsEnabled || product.addonsEnabled;
  return (
    <div
      className={cx(
        "pos-product-card group relative flex min-w-0 flex-col rounded-card bg-surface transition-[border-color,box-shadow,transform] duration-150 has-[button.pos-product-main:active:enabled]:scale-[.97]",
        count > 0 ? "border-2 border-brand shadow-[0_0_0_3px_var(--k-brand-soft)]" : "border border-line hover:border-fg-3 hover:shadow-pop",
        soldOut && "opacity-70",
      )}
    >
      <button
        type="button"
        disabled={pending || soldOut}
        className={cx("pos-product-main flex w-full min-w-0 flex-1 flex-col gap-2 rounded-card text-left disabled:cursor-not-allowed", count > 0 ? "p-[7px]" : "p-2")}
        onClick={() => select(product)}
      >
        <div className={cx("pos-product-media relative aspect-[4/3] @lg:aspect-[16/11] w-full min-w-0 overflow-hidden rounded-[11px] bg-surface-3", soldOut && "grayscale")}>
          <ProductImage src={product.imageUrl} size={28} fit="cover" tint={product.name} />
          {tag && !soldOut && (
            <span className="absolute left-2 top-2 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-on-accent shadow-mango">
              {tag}
            </span>
          )}
          {soldOut && (
            <span className="absolute inset-x-2 bottom-2 rounded-full bg-fg/80 py-1 text-center text-[12px] font-semibold text-surface">
              Sold out
            </span>
          )}
        </div>
        <div className="pos-product-details flex w-full min-w-0 flex-1 flex-col gap-0.5 px-1 pb-0.5">
          <strong id={`pos-name-${product._id}`} className="line-clamp-2 text-[14.5px] font-semibold leading-[1.25] text-fg">{product.name}</strong>
          <small className="truncate text-[12px] text-fg-2">
            {options ? (product.variantsEnabled ? `${product.variants.length} sizes` : "Add-ons available") : isCombo(product) && product.comboItems?.length ? product.comboItems.map(comboLine).join(" + ") : product.categoryId?.name}
          </small>
          <span className="mt-auto flex items-baseline gap-1 pt-1 font-display text-[17px] font-semibold leading-none text-fg">
            {product.variantsEnabled && <small className="font-sans text-[11px] font-medium text-fg-2">from</small>}
            {price < list && <s className="font-sans text-[11px] font-medium text-fg-3">{formatPrice(list)}</s>}
            {formatPrice(price)}
          </span>
        </div>
      </button>
      {count > 0 && (
        <>
          <span
            key={count}
            className="pointer-events-none absolute right-2.5 top-2.5 grid h-7 min-w-7 place-items-center rounded-full bg-brand px-2 text-[14px] font-bold leading-none text-on-brand shadow-sm animate-badge-pop"
            aria-label={`${count} in cart`}
          >
            {count}
          </span>
          <button
            type="button"
            className="pos-product-less absolute bottom-1.5 right-1.5 grid size-11 place-items-center rounded-full border border-line bg-surface text-fg shadow-sm transition-colors hover:enabled:bg-surface-3 active:enabled:bg-line-soft"
            aria-label="Take one off"
            aria-describedby={`pos-name-${product._id}`}
            disabled={pending}
            onClick={() => takeOne(product._id)}
          >
            <Minus size={18} />
          </button>
        </>
      )}
    </div>
  );
}
