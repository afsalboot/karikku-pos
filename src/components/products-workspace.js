"use client";
import Select from "@/components/ui/select";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUpDown, Plus, Search, MoreHorizontal, RotateCcw, Package, Check, Minus, PencilLine, Trash2, LayoutGrid, List, Star, X } from "lucide-react";
import { usePhone, useDelayed } from "./ui/use-media";
import { toast } from "sonner";
import Modal from "./modal";
import ProductEditor from "./products/product-editor";
import ProductBulkDialog from "./products/product-bulk-dialog";
import ProductDetails, { offerText } from "./products/product-details";
import MenuOrder from "./products/menu-order";
import ProductActions from "./products/product-actions";
import ProductImage from "./pos/product-image";
import AnimatedNumber from "./ui/animated-number";
import { api, formatPrice } from "@/lib/client";
import { productDiscountCents, productPrice } from "@/lib/calculations";
import { useData, useDebounce } from "@/hooks/useData";
import { EmptyState, ErrorBanner, PageHeading } from "./ui/shared";
import { badge, btn, cx, pageStack, pagerBar, pagerBtn, pill, searchInput, searchWrap, skeleton, table, tableScroll, td, th, tr, moreBtn } from "@/components/ui/kit";

const blank = () => ({
  name: "",
  imageUrl: "",
  categoryId: "",
  basePrice: "",
  active: true,
  available: true,
  special: false,
  variantsEnabled: false,
  addonsEnabled: false,
  variants: [],
  addons: [],
  combo: null,
});
const editable = (p) => ({
  ...p,
  categoryId: p.categoryId?._id || p.categoryId || "",
  available: p.available !== false,
});
// What each "Show" tile asks the server for.
const views = {
  "": {},
  onsale: { active: "true", available: "true" },
  soldout: { available: "false" },
  hidden: { active: "false" },
};
const onOffer = (p) => productDiscountCents(p, 100000) > 0;

export default function ProductsWorkspace() {
  const [query, setQuery] = useState("");
  const [view, setView] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(24);
  const [layout, setLayout] = useState(null);
  const [editor, setEditor] = useState(null);
  const [details, setDetails] = useState(null);
  const [version, setVersion] = useState(0);
  const [menu, setMenu] = useState(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState({});
  const [bulk, setBulk] = useState(null);
  const [arranging, setArranging] = useState(false);
  const phone = usePhone();
  const grid = (layout || (phone ? "list" : "grid")) === "grid";
  function selectProduct(product, checked) {
    setSelected((current) => {
      const next = { ...current };
      if (checked) next[product._id] = product;
      else delete next[product._id];
      return next;
    });
  }
  const saveLock = useRef(false);
  const search = useDebounce(query, 350);
  const result = useData(`/products?${new URLSearchParams({ page, limit, q: search, category, summary: "true", ...views[view] })}`);
  const categories = useData("/categories");
  const params = useSearchParams();
  const requested = useRef(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  useEffect(() => {
    const edit = params.get("edit"),
      add = params.get("add");
    const key = edit || add;
    if (!key || requested.current === key) return;
    requested.current = key;
    if (edit)
      api(`/products/${edit}`)
        .then((p) => setEditor(editable(p)))
        .catch((e) => toast.error(e.message));
    else Promise.resolve().then(() => setEditor(blank()));
  }, [params]);
  function close() {
    setEditor(null);
    if (params.has("edit") || params.has("add")) window.history.replaceState(null, "", "/products");
    requested.current = null;
  }
  function refresh() {
    setSelected({});
    result.refresh();
    setVersion((v) => v + 1);
  }
  async function toggle(product, field) {
    if (saveLock.current) return;
    saveLock.current = true;
    setBusy(true);
    const next = field === "available" ? product.available === false : !product.active;
    try {
      await api(`/products/${product._id}`, { method: "PATCH", body: { [field]: next } });
      toast.success(
        field === "available"
          ? `${product.name} ${next ? "is available again" : "marked sold out"}`
          : `${product.name} ${next ? "is back on the menu" : "hidden from the menu"}`,
      );
      refresh();
    } catch (e) {
      toast.error(e.message);
    } finally {
      saveLock.current = false;
      setBusy(false);
    }
  }
  function edit(p) {
    setDetails(null);
    setEditor(editable(p));
  }
  function duplicate(p) {
    setDetails(null);
    const copy = editable(p);
    delete copy._id;
    copy.name = `${p.name.slice(0, 95)} Copy`;
    for (const key of ["variants", "addons"]) copy[key] = (p[key] || []).map(({ name, price }) => ({ id: crypto.randomUUID(), name, price }));
    setEditor(copy);
  }
  function filter(setter, value) {
    setter(value);
    setPage(1);
  }
  function reset() {
    setQuery("");
    setView("");
    setCategory("");
    setPage(1);
  }
  const slow = useDelayed(result.loading);
  const data = result.data;
  const summary = data?.summary;
  const filtered = Boolean(query || view || category);
  const pageCount = Math.max(1, data?.pages || 1);
  const pages = [...new Set([1, page - 1, page, page + 1, pageCount])].filter((p) => p > 0 && p <= pageCount).sort((a, b) => a - b);
  const selectedCount = Object.keys(selected).length;

  const availabilitySwitch = (p, withText) => (
    <button
      type="button"
      role="switch"
      aria-checked={p.available !== false}
      aria-label={`Availability for ${p.name}`}
      aria-busy={busy}
      disabled={busy}
      className={cx(
        "product-availability group inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 text-[13px] font-medium disabled:opacity-60",
        p.available === false ? "sold-out text-fg-2" : "text-brand-fg",
      )}
      onClick={() => toggle(p, "available")}
    >
      <span className="relative h-[26px] w-11 shrink-0 rounded-full bg-line-strong transition-colors group-aria-checked:bg-brand">
        <span className="absolute left-[3px] top-[3px] size-5 rounded-full bg-white shadow-sm transition-[left] group-aria-checked:left-[21px]" />
      </span>
      <span className={withText ? "max-lg:sr-only" : "sr-only"}>{p.available === false ? "Sold out" : "Available"}</span>
    </button>
  );
  const moreButton = (p, className = "") => (
    <button
      className={cx(moreBtn, "product-more", className)}
      aria-label={`Actions for ${p.name}`}
      aria-haspopup="menu"
      aria-expanded={menu?.product._id === p._id}
      disabled={busy}
      onClick={(e) => setMenu({ product: p, rect: e.currentTarget.getBoundingClientRect(), trigger: e.currentTarget })}
    >
      <MoreHorizontal size={20} />
    </button>
  );
  // The picture is the selection control in the list; on a card it is the
  // round tick in the corner. The name opens the product details.
  const selectButton = (p, card) => {
    const on = !!selected[p._id];
    return (
      <button
        type="button"
        className={cx(
          "product-select grid size-11 shrink-0 place-items-center disabled:cursor-not-allowed disabled:opacity-50",
          card ? "absolute left-1 top-1 z-10" : "rounded-xl",
        )}
        aria-label={`Select ${p.name}`}
        aria-pressed={on}
        disabled={!on && selectedCount >= 500}
        onClick={() => selectProduct(p, !on)}
      >
        {card ? (
          <span
            className={cx(
              "grid size-7 place-items-center rounded-full border-2 shadow-sm transition-colors",
              on ? "border-brand bg-brand text-on-brand" : "border-white/90 bg-black/15 text-transparent backdrop-blur-sm",
            )}
            aria-hidden="true"
          >
            <Check size={15} strokeWidth={3} />
          </span>
        ) : (
          <span className="relative block size-11 overflow-hidden rounded-[12px] bg-surface-2">
            <ProductImage src={p.imageUrl} size={18} tint={p.name} fit="cover" />
            {on && (
              <span className="absolute inset-0 grid place-items-center bg-brand/80 text-on-brand" aria-hidden="true">
                <Check size={22} strokeWidth={3} />
              </span>
            )}
          </span>
        )}
      </button>
    );
  };
  const pageSelected = !!data?.items.length && data.items.every((p) => selected[p._id]);
  function selectPage() {
    setSelected((current) => {
      const next = { ...current };
      for (const p of data?.items || []) if (Object.keys(next).length < 500) next[p._id] = p;
      return next;
    });
  }
  const sizes = (p) => (p.variantsEnabled && p.variants?.length ? `${p.variants.length} ${p.variants.length === 1 ? "size" : "sizes"}` : "");
  const price = (p, big) => {
    const live = onOffer(p);
    return (
      <span className="flex flex-col items-end leading-tight">
        <strong className={cx("tabular-nums", big ? "text-[16px]" : "text-[15px]", live && "text-brand-ink")}>{formatPrice(live ? productPrice(p, p.basePrice) : p.basePrice)}</strong>
        {live && <s className="text-[11px] tabular-nums text-fg-3">{formatPrice(p.basePrice)}</s>}
      </span>
    );
  };
  const flags = (p) => (
    <>
      {p.special && (
        <small className={badge("warning")}>
          <Star size={11} aria-hidden="true" />
          Special
        </small>
      )}
      {!p.active && <small className={badge("neutral")}>Hidden</small>}
      {onOffer(p) && <small className={badge("brand")}>{offerText(p)}</small>}
    </>
  );
  const tiles = [
    ["", "All", summary?.total],
    ["onsale", "On sale", summary?.onSale],
    ["soldout", "Sold out", summary?.soldOut],
    ["hidden", "Hidden", summary?.inactive],
  ];
  const card = (p) => {
    const soldOut = p.available === false;
    const on = !!selected[p._id];
    return (
      <li
        key={p._id}
        className={cx(
          "product-card relative flex min-w-0 flex-col overflow-hidden rounded-card border bg-surface transition-[border-color,box-shadow]",
          on ? "border-brand shadow-[0_0_0_1px_var(--k-brand)]" : "border-line hover:border-line-strong",
        )}
      >
        {selectButton(p, true)}
        {moreButton(p, "absolute right-1 top-1 z-10 bg-surface/90! shadow-sm backdrop-blur-sm md:my-0!")}
        <button type="button" className="product-name-button flex flex-col text-left" aria-label={p.name} onClick={() => setDetails(p._id)}>
          <span className={cx("relative block aspect-[4/3] w-full overflow-hidden bg-surface-2", (soldOut || !p.active) && "grayscale-[70%] opacity-75")}>
            <ProductImage src={p.imageUrl} size={34} tint={p.name} fit="cover" />
            <span className="absolute bottom-2 left-2 flex flex-wrap gap-1">
              {soldOut && <span className={cx(badge("danger"), "shadow-sm")}>Sold out</span>}
              {!p.active && <span className={cx(badge("neutral"), "shadow-sm")}>Hidden</span>}
              {onOffer(p) && <span className="inline-flex min-h-6 items-center rounded-full bg-accent px-2.5 text-[12px] font-bold text-on-accent shadow-sm">{offerText(p)}</span>}
            </span>
            {p.special && (
              <span className="absolute bottom-2 right-2 grid size-7 place-items-center rounded-full bg-warning-soft text-warning shadow-sm" title="Special">
                <Star size={14} aria-hidden="true" />
                <span className="sr-only">Special</span>
              </span>
            )}
          </span>
          <span className="block px-3 pt-2.5">
            <b className="line-clamp-2 text-[14px] font-semibold leading-snug text-fg">{p.name}</b>
            <small className="block truncate text-[12px] text-fg-2">{[p.categoryId?.name || "No category", sizes(p)].filter(Boolean).join(" · ")}</small>
          </span>
        </button>
        <span className="mt-auto flex items-center justify-between gap-2 pb-1 pl-3 pr-1.5">
          {price(p, true)}
          {availabilitySwitch(p, false)}
        </span>
      </li>
    );
  };

  return (
    <div className={pageStack}>
      <PageHeading
        title="Products"
        description={
          summary
            ? `${summary.total} ${summary.total === 1 ? "item" : "items"} in ${summary.categories} ${summary.categories === 1 ? "category" : "categories"}${summary.offers ? ` · ${summary.offers} with an offer` : ""}`
            : "Your menu: items, prices and what is on sale."
        }
      >
        <button className={btn("secondary")} aria-label="Arrange the menu" onClick={() => setArranging(true)}>
          <ArrowUpDown size={17} aria-hidden="true" />
          Arrange<span className="max-md:hidden"> menu</span>
        </button>
        <button className={btn("primary")} aria-label="Add product" onClick={() => setEditor(blank())}>
          <Plus size={18} />
          Add<span className="max-md:hidden"> product</span>
        </button>
      </PageHeading>
      {arranging && <MenuOrder onClose={() => setArranging(false)} onSaved={() => { setArranging(false); categories.refresh(); refresh(); }} />}

      <div className="grid grid-cols-4 gap-1.5 md:gap-3" role="group" aria-label="Show">
        {tiles.map(([key, label, count]) => (
          <button
            key={key || "all"}
            type="button"
            aria-pressed={view === key}
            onClick={() => filter(setView, key)}
            className={cx(
              "flex min-h-14 min-w-0 flex-col items-start justify-center gap-0.5 rounded-card border px-2.5 py-2 text-left transition-colors md:min-h-16 md:px-4 md:py-2.5",
              view === key ? "border-brand bg-brand-soft shadow-[0_0_0_1px_var(--k-brand)]" : "border-line bg-surface hover:border-line-strong",
            )}
          >
            <span className={cx("flex min-w-0 items-center gap-1 whitespace-nowrap text-[11px] font-medium md:gap-1.5 md:text-[12px]", view === key ? "text-brand-ink" : "text-fg-2")}>
              <span className={cx("size-2 shrink-0 rounded-full", { "": "bg-fg-3", onsale: "bg-brand", soldout: "bg-danger", hidden: "bg-fg-4" }[key])} aria-hidden="true" />
              {label}
            </span>
            <b className="figure text-[19px] font-semibold leading-tight tabular-nums text-fg md:text-[22px]">{count == null ? "—" : <AnimatedNumber value={String(count)} />}</b>
          </button>
        ))}
      </div>

      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex items-center gap-2.5">
          <div className={cx(searchWrap, "min-w-0 flex-1")}>
            <Search size={18} aria-hidden="true" />
            <input type="search" className={searchInput} aria-label="Search products" placeholder="Search name, size or category" value={query} onChange={(e) => filter(setQuery, e.target.value)} />
          </div>
          <div className="inline-flex shrink-0 gap-0.5 rounded-control bg-track p-0.5" role="group" aria-label="Layout">
            {[
              ["grid", "Grid view", LayoutGrid],
              ["list", "List view", List],
            ].map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                aria-label={label}
                aria-pressed={(grid ? "grid" : "list") === key}
                onClick={() => setLayout(key)}
                className="grid size-11 place-items-center rounded-[10px] text-fg-2 transition-colors aria-pressed:bg-surface aria-pressed:text-fg aria-pressed:shadow-thumb"
              >
                <Icon size={18} aria-hidden="true" />
              </button>
            ))}
          </div>
          {filtered && !phone && (
            <button className={btn("dangerText")} onClick={reset}>
              <RotateCcw size={15} />
              Clear
            </button>
          )}
        </div>
        {categories.data?.length > 0 && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Category">
            {[{ _id: "", name: "All categories" }, ...categories.data].map((c) => (
              <button key={c._id || "all"} type="button" className={cx(pill, "shrink-0", c.active === false && "opacity-60")} aria-pressed={category === c._id} onClick={() => filter(setCategory, c._id)}>
                {c.name}
              </button>
            ))}
          </div>
        )}
        {filtered && phone && (
          <button className={cx(btn("dangerText"), "self-start")} onClick={reset}>
            <RotateCcw size={15} />
            Clear filters
          </button>
        )}

        {selectedCount > 0 && (
          <div
            className="sticky top-2 z-20 flex flex-wrap items-center gap-x-1 gap-y-2.5 rounded-card border border-brand bg-surface px-3 py-2 shadow-pop md:gap-2.5 md:px-3.5"
            role="region"
            aria-label="Selected products"
          >
            <button
              type="button"
              role="checkbox"
              aria-checked={pageSelected ? true : "mixed"}
              aria-label="Select all products on this page"
              className="-ml-1.5 grid size-11 shrink-0 place-items-center rounded-control disabled:opacity-50"
              disabled={!pageSelected && selectedCount >= 500}
              onClick={() => (pageSelected ? setSelected({}) : selectPage())}
            >
              <span className="grid size-6 place-items-center rounded-[7px] bg-brand text-on-brand" aria-hidden="true">
                {pageSelected ? <Check size={16} strokeWidth={3} /> : <Minus size={16} strokeWidth={3} />}
              </span>
            </button>
            <strong className="mr-auto font-semibold text-fg">{selectedCount} selected</strong>
            <div className="flex w-full gap-2 md:w-auto">
              <button className={cx(btn("primary", "sm"), "max-md:flex-1")} disabled={busy} onClick={() => setBulk({ action: "update", selected })}>
                <PencilLine size={16} aria-hidden="true" />
                Edit selected
              </button>
              <button className={cx(btn("dangerOutline", "sm"), "max-md:flex-1")} disabled={busy} onClick={() => setBulk({ action: "delete", selected })}>
                <Trash2 size={16} aria-hidden="true" />
                Delete
              </button>
            </div>
            <button className={cx(btn("ghost", "sm"), "max-md:absolute max-md:right-1.5 max-md:top-1.5 max-md:px-2")} aria-label="Clear selection" onClick={() => setSelected({})}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        )}
        {categories.error && <ErrorBanner message={`Categories could not load. ${categories.error}`} retry={categories.refresh} />}

        <div className={cx(!grid && "overflow-hidden rounded-card border border-line bg-surface")}>
          {result.error ? (
            <ErrorBanner message={result.error} retry={result.refresh} className="m-3" />
          ) : result.loading ? (
            <div className={cx(grid ? "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" : "flex flex-col gap-2.5 p-4", !slow && "min-h-40")} role="status" aria-label="Loading products">
              {slow && [0, 1, 2, 3, 4, 5].map((i) => <div key={i} className={cx(skeleton, grid ? "aspect-[4/5] rounded-card" : "h-12")} />)}
            </div>
          ) : data?.items.length ? (
            grid ? (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-label="Products list">
                {data.items.map(card)}
              </ul>
            ) : phone ? (
              <ul className="divide-y divide-line-soft" aria-label="Products list">
                {data.items.map((p) => (
                  <li key={p._id} className={cx("flex min-h-16 items-center gap-2 py-2 pl-2 pr-1", selected[p._id] && "bg-brand-soft/60")}>
                    {selectButton(p, false)}
                    <button className="product-name-button flex min-h-12 min-w-0 flex-1 items-center text-left" onClick={() => setDetails(p._id)} aria-label={p.name}>
                      <span className="min-w-0 flex-1">
                        <span className={cx("block truncate text-[15px] font-semibold", p.available === false && "text-fg-2")}>{p.name}</span>
                        <span className="flex items-center gap-1.5 truncate text-[12px] text-fg-2">
                          {[p.categoryId?.name || "No category", sizes(p)].filter(Boolean).join(" · ")}
                          {!p.active && <small className={badge("neutral")}>Hidden</small>}
                          {onOffer(p) && <small className={badge("brand")}>{offerText(p)}</small>}
                        </span>
                      </span>
                    </button>
                    <span className="flex shrink-0 flex-col items-end [&>.product-availability]:-my-1.5 [&>.product-availability]:justify-end">
                      {price(p)}
                      {availabilitySwitch(p, false)}
                    </span>
                    {moreButton(p)}
                  </li>
                ))}
              </ul>
            ) : (
              <div className={tableScroll}>
                <table className={table}>
                  <thead>
                    <tr>
                      {["Product", "Category", "Price", "Available", "Actions"].map((label) => (
                        <th key={label} className={cx(th, label === "Price" && "text-right", label === "Actions" && "w-14")}>
                          {label === "Actions" ? <span className="sr-only">{label}</span> : label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((p) => (
                      <tr key={p._id} className={cx(tr, selected[p._id] && "bg-brand-soft/60")}>
                        <td className={cx(td, "py-2")}>
                          <span className="-ml-1 flex items-center gap-2">
                            {selectButton(p, false)}
                            <button className="product-name-button flex min-h-11 items-center text-left" onClick={() => setDetails(p._id)} aria-label={p.name}>
                              <span className="min-w-0">
                                <span className="flex flex-wrap items-center gap-1.5">
                                  <strong className="font-semibold hover:underline">{p.name}</strong>
                                  {flags(p)}
                                </span>
                                {sizes(p) && <small className="block text-[12px] text-fg-2">{sizes(p)}</small>}
                              </span>
                            </button>
                          </span>
                        </td>
                        <td className={cx(td, "text-fg-2")}>{p.categoryId?.name || "No category"}</td>
                        <td className={cx(td, "text-right font-semibold")}>{price(p)}</td>
                        <td className={cx(td, "py-1.5")}>{availabilitySwitch(p, true)}</td>
                        <td className={cx(td, "py-1.5")}>{moreButton(p)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <div className={cx(grid && "rounded-card border border-line bg-surface")}>
              <EmptyState
                icon={Package}
                message={filtered ? "No products found" : "No products yet"}
                description={filtered ? "Try another search, category or view." : "Add your menu items to start taking orders."}
              >
                {filtered ? (
                  <button className={btn("secondary")} onClick={reset}>
                    Clear filters
                  </button>
                ) : (
                  <button className={btn("primary")} onClick={() => setEditor(blank())}>
                    <Plus size={17} />
                    Add product
                  </button>
                )}
              </EmptyState>
            </div>
          )}
          {data && data.total > 0 && (
            <footer className={cx("product-pagination", pagerBar, grid && "mt-3 rounded-card border border-line bg-surface")}>
              <span>
                {(page - 1) * limit + 1}–{Math.min(page * limit, data.total)} of {data.total} products
              </span>
              {!phone && (
                <Select aria-label="Products per page" value={limit} onChange={(e) => filter(setLimit, Number(e.target.value))}>
                  {[24, 48, 96].map((n) => (
                    <option key={n} value={n}>
                      {n} per page
                    </option>
                  ))}
                </Select>
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                <button className={pagerBtn} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  Previous
                </button>
                {pages.map((n, i) => (
                  <span className="inline-flex items-center gap-1.5" key={n}>
                    {i > 0 && n > pages[i - 1] + 1 && <span>…</span>}
                    <button className={pagerBtn} aria-label={`Page ${n}`} aria-current={n === page ? "page" : undefined} onClick={() => setPage(n)}>
                      {n}
                    </button>
                  </span>
                ))}
                <button className={pagerBtn} disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>
                  Next
                </button>
              </div>
            </footer>
          )}
        </div>
      </section>
      {bulk && (
        <ProductBulkDialog
          action={bulk.action}
          selected={bulk.selected}
          categories={categories.data || []}
          onClose={() => setBulk(null)}
          onSaved={() => {
            setBulk(null);
            setDetails(null);
            refresh();
          }}
        />
      )}
      {menu && (
        <ProductActions
          menu={menu}
          phone={phone}
          onClose={closeMenu}
          onView={(p) => setDetails(p._id)}
          onEdit={edit}
          onDuplicate={duplicate}
          onToggle={toggle}
          onDelete={(p) => setBulk({ action: "delete", selected: { [p._id]: p } })}
        />
      )}
      {details && (
        <Modal drawer title="Product details" onClose={() => setDetails(null)}>
          <ProductDetails id={details} version={version} onEdit={edit} onDuplicate={duplicate} onToggle={toggle} busy={busy} />
        </Modal>
      )}
      {editor && (
        <ProductEditor
          initial={editor}
          categories={categories.data || []}
          categoryError={categories.error}
          reloadCategories={categories.refresh}
          onClose={close}
          onSaved={() => {
            close();
            refresh();
          }}
        />
      )}
    </div>
  );
}
