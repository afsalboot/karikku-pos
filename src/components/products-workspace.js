"use client";
import Select from "@/components/ui/select";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Plus,
  Search,
  MoreHorizontal,
  RotateCcw,
  Package,
  Funnel,
  Check,
  Minus,
  PencilLine,
  Trash2,
} from "lucide-react";
import { usePhone, useDelayed } from "./ui/use-media";
import { toast } from "sonner";
import Modal from "./modal";
import ProductEditor from "./products/product-editor";
import ProductBulkDialog from "./products/product-bulk-dialog";
import ProductDetails from "./products/product-details";
import ProductActions from "./products/product-actions";
import ProductImage from "./pos/product-image";
import { api, formatCurrency, formatPrice } from "@/lib/client";
import { useData, useDebounce } from "@/hooks/useData";
import { EmptyState, ErrorBanner, PageHeading } from "./ui/shared";
import {
  badge,
  btn,
  cx,
  iconBtn,
  pageStack,
  pagerBar,
  pagerBtn,
  panel,
  pill,
  searchInput,
  searchWrap,
  skeleton,
  table,
  tableScroll,
  td,
  th,
  tr, moreBtn } from "@/components/ui/kit";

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
});
const editable = (p) => ({
  ...p,
  categoryId: p.categoryId?._id || p.categoryId || "",
  available: p.available !== false,
});
export default function ProductsWorkspace() {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [availability, setAvailability] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [editor, setEditor] = useState(null);
  const [details, setDetails] = useState(null);
  const [version, setVersion] = useState(0);
  const [menu, setMenu] = useState(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState({});
  const [bulkAction, setBulkAction] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const phone = usePhone();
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
  const result = useData(
    `/products?${new URLSearchParams({ page, limit, q: search, active: status, category, available: availability, summary: "true" })}`,
  );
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
    if (params.has("edit") || params.has("add"))
      window.history.replaceState(null, "", "/products");
    requested.current = null;
  }
  function refresh() {
    setSelected({});
    setPage(1);
    result.refresh();
    setVersion((v) => v + 1);
  }
  async function toggle(product, field) {
    if (saveLock.current) return;
    saveLock.current = true;
    setBusy(true);
    try {
      await api(`/products/${product._id}`, {
        method: "PATCH",
        body: {
          [field]:
            field === "available"
              ? product.available === false
              : !product.active,
        },
      });
      toast.success(
        field === "available"
          ? "Product availability updated"
          : "Product status updated",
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
    const copy = editable(p);
    delete copy._id;
    copy.name = `${p.name.slice(0, 95)} Copy`;
    for (const key of ["variants", "addons"])
      copy[key] = p[key].map(({ name, price }) => ({
        id: crypto.randomUUID(),
        name,
        price,
      }));
    setEditor(copy);
  }
  function filter(setter, value) {
    setter(value);
    setPage(1);
  }
  function reset() {
    setQuery("");
    setStatus("");
    setCategory("");
    setAvailability("");
    setPage(1);
  }
  const slow = useDelayed(result.loading);
  const data = result.data;
  const summary = data?.summary;
  const filtered = Boolean(query || status || category || availability);
  const pageCount = Math.max(1, data?.pages || 1);
  const pages = [...new Set([1, page - 1, page, page + 1, pageCount])]
    .filter((p) => p > 0 && p <= pageCount)
    .sort((a, b) => a - b);
  const categorySelect = (
    <Select
      aria-label="Product category filter"
      value={category}
      onChange={(e) => filter(setCategory, e.target.value)}
    >
      <option value="">All categories</option>
      {categories.data?.map((c) => (
        <option key={c._id} value={c._id}>
          {c.name}
        </option>
      ))}
    </Select>
  );
  const statusSelect = (
    <Select
      aria-label="Product status"
      value={status}
      onChange={(e) => filter(setStatus, e.target.value)}
    >
      <option value="">All statuses</option>
      <option value="true">Active</option>
      <option value="false">Inactive</option>
    </Select>
  );
  const availabilitySelect = (
    <Select
      aria-label="Product availability filter"
      value={availability}
      onChange={(e) => filter(setAvailability, e.target.value)}
    >
      <option value="">All availability</option>
      <option value="true">Available</option>
      <option value="false">Sold out</option>
    </Select>
  );
  const selectedCount = Object.keys(selected).length;
  const activeFilters = [status, availability, phone ? "" : category].filter(
    Boolean,
  ).length;
  const availabilitySwitch = (p, withText) => (
    <button
      type="button"
      role="switch"
      aria-checked={p.available !== false}
      aria-label={`Availability for ${p.name}`}
      aria-busy={busy}
      disabled={busy}
      className={cx(
        "product-availability group inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2.5 text-[13px] font-medium disabled:opacity-60",
        p.available === false ? "sold-out text-fg-2" : "text-brand-fg",
      )}
      onClick={() => toggle(p, "available")}
    >
      <span className="relative h-[26px] w-11 shrink-0 rounded-full bg-line-strong transition-colors group-aria-checked:bg-brand">
        <span className="absolute left-[3px] top-[3px] size-5 rounded-full bg-white shadow-sm transition-[left] group-aria-checked:left-[21px]" />
      </span>
      <span className={withText ? "max-lg:sr-only" : "sr-only"}>
        {p.available === false ? "Sold out" : "Available"}
      </span>
    </button>
  );
  const moreButton = (p) => (
    <button
      className={cx(moreBtn, "product-more")}
      aria-label={`Actions for ${p.name}`}
      aria-haspopup="menu"
      aria-expanded={menu?.product._id === p._id}
      disabled={busy}
      onClick={(e) =>
        setMenu({
          product: p,
          rect: e.currentTarget.getBoundingClientRect(),
          trigger: e.currentTarget,
        })
      }
    >
      <MoreHorizontal size={20} />
    </button>
  );
  // The picture is the selection control: tap it to select the product for
  // Mass Update / Mass Delete, tap again to unselect. A tick on the picture
  // shows it is selected. The name beside it opens the product details.
  const thumb = (p) => {
    const on = !!selected[p._id];
    return (
      <button
        type="button"
        className="product-select grid size-11 shrink-0 place-items-center rounded-xl disabled:cursor-not-allowed disabled:opacity-50"
        aria-label={`Select ${p.name}`}
        aria-pressed={on}
        disabled={!on && selectedCount >= 500}
        onClick={() => selectProduct(p, !on)}
      >
        <span className="relative block size-10 overflow-hidden rounded-[10px] bg-surface-2">
          <ProductImage src={p.imageUrl} size={18} tint={p.name} />
          {on && (
            <span className="absolute inset-0 grid place-items-center bg-brand/80 text-on-brand" aria-hidden="true">
              <Check size={22} strokeWidth={3} />
            </span>
          )}
        </span>
      </button>
    );
  };
  const pageSelected =
    !!data?.items.length && data.items.every((p) => selected[p._id]);
  function selectPage() {
    setSelected((current) => {
      const next = { ...current };
      for (const p of data?.items || [])
        if (Object.keys(next).length < 500) next[p._id] = p;
      return next;
    });
  }
  const nameNote = (p) =>
    [
      phone && (p.categoryId?.name || "Unavailable"),
      p.variantsEnabled && p.variants.length
        ? `${p.variants.length} ${p.variants.length === 1 ? "size" : "sizes"}`
        : "",
    ]
      .filter(Boolean)
      .join(" · ");
  const flags = (p) => (
    <>
      {p.special && <small className={badge("warning")}>Special</small>}
      {!p.active && <small className={badge("neutral")}>Inactive</small>}
    </>
  );
  return (
    <div className={pageStack}>
      <PageHeading
        title="Products"
        description={
          summary
            ? `${summary.total} ${summary.total === 1 ? "item" : "items"} · ${summary.categories} ${summary.categories === 1 ? "category" : "categories"}${summary.inactive ? ` · ${summary.inactive} inactive` : ""}`
            : "Menu items, prices and availability."
        }
      >
        <button className={btn("primary")} aria-label="Add product" onClick={() => setEditor(blank())}>
          <Plus size={18} />
          Add<span className="max-md:hidden"> product</span>
        </button>
      </PageHeading>
      <section className={cx(panel, "flex flex-col gap-3")}>
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            className={cx(
              searchWrap,
              "min-w-[min(100%,220px)] flex-[2_1_260px]",
            )}
          >
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              className={searchInput}
              aria-label="Search products"
              placeholder="Search products"
              value={query}
              onChange={(e) => filter(setQuery, e.target.value)}
            />
          </div>
          {!phone && (
            <div className="flex flex-[1_1_380px] flex-wrap items-center gap-2.5 [&>*]:min-w-0 [&>*]:flex-1">
              {categorySelect}
              {statusSelect}
              {availabilitySelect}
            </div>
          )}
          {phone && (
            <button
              className={cx(
                "relative inline-flex size-11 items-center justify-center rounded-control border bg-surface text-fg",
                activeFilters
                  ? "border-2 border-brand bg-brand-soft text-brand"
                  : "border-line",
              )}
              aria-label="Filters"
              aria-expanded={expanded}
              aria-controls="product-extra-filters"
              onClick={() => setExpanded(!expanded)}
            >
              <Funnel size={17} />
              {activeFilters > 0 && (
                <span className="absolute -right-1.5 -top-1.5 grid min-w-5.5 place-items-center rounded-full bg-brand px-1.5 text-[12px] font-bold leading-5.5 text-on-brand">
                  {activeFilters}
                </span>
              )}
            </button>
          )}
          {filtered && !phone && (
            <button className={btn("dangerText")} onClick={reset}>
              <RotateCcw size={15} />
              Clear
            </button>
          )}
        </div>
        {phone && expanded && (
          <div id="product-extra-filters" className="grid grid-cols-2 gap-2.5">
            {statusSelect}
            {availabilitySelect}
            {filtered && (
              <button
                className={cx(btn("dangerText"), "col-span-2")}
                onClick={reset}
              >
                Clear all
              </button>
            )}
          </div>
        )}
        {phone && categories.data?.length > 0 && (
          <div
            className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]"
            role="group"
            aria-label="Category"
          >
            {[{ _id: "", name: "All" }, ...categories.data].map((c) => (
              <button
                key={c._id || "all"}
                type="button"
                className={cx(pill, "shrink-0")}
                aria-pressed={category === c._id}
                onClick={() => filter(setCategory, c._id)}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}
        {selectedCount > 0 && (
          <div
            className="flex flex-wrap items-center gap-x-1 gap-y-2.5 rounded-card border-2 border-brand bg-brand-soft px-3 py-2.5 text-[14px] md:gap-2.5 md:px-4"
            role="region"
            aria-label="Selected products"
          >
            {/* Phone: select-all box, count and Clear on one row, the two
                actions side by side below. Tablet and up: one row.
                The box shows a minus while only some products on the page
                are selected (tap to select them all) and a tick when all
                are (tap to clear). */}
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
            <strong className="mr-auto font-semibold text-brand-fg">
              {selectedCount} selected
            </strong>
            <button
              className={btn("ghost", "sm")}
              onClick={() => setSelected({})}
            >
              <span className="md:hidden">Clear</span>
              <span className="max-md:hidden">Clear selection</span>
            </button>
            <div className="flex w-full gap-2.5 md:w-auto">
              <button
                className={cx(btn("secondary", "sm"), "max-md:flex-1")}
                disabled={busy}
                onClick={() => setBulkAction("update")}
              >
                <PencilLine size={16} aria-hidden="true" />
                Mass Update
              </button>
              <button
                className={cx(btn("dangerOutline", "sm"), "max-md:flex-1")}
                disabled={busy}
                onClick={() => setBulkAction("delete")}
              >
                <Trash2 size={16} aria-hidden="true" />
                Mass Delete
              </button>
            </div>
          </div>
        )}
        {categories.error && (
          <ErrorBanner
            message={`Categories could not load. ${categories.error}`}
            retry={categories.refresh}
          />
        )}
        <div className="overflow-hidden rounded-card border border-line bg-surface">
          {result.error ? (
            <ErrorBanner
              message={result.error}
              retry={result.refresh}
              className="m-3"
            />
          ) : result.loading ? (
            slow ? (
              <div
                className="flex flex-col gap-2.5 p-4"
                role="status"
                aria-label="Loading products"
              >
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className={cx(skeleton, "h-12")} />
                ))}
              </div>
            ) : (
              <div
                className="h-40"
                role="status"
                aria-label="Loading products"
              />
            )
          ) : data?.items.length ? (
            phone ? (
              <ul
                className="divide-y divide-line-soft"
                aria-label="Products list"
              >
                {data.items.map((p) => (
                  <li
                    key={p._id}
                    className={cx(
                      "flex min-h-16 items-center gap-2 py-2 pl-2.5 pr-1.5",
                      selected[p._id] && "bg-brand-soft/60",
                    )}
                  >
                    {thumb(p)}
                    <button
                      className="product-name-button flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left"
                      onClick={() => setDetails(p._id)}
                      aria-label={p.name}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-[15px] font-semibold">
                          <span className="truncate">{p.name}</span>
                          {flags(p)}
                        </span>
                        <span className="block truncate text-[12px] text-fg-2">
                          {nameNote(p)}
                        </span>
                      </span>
                    </button>
                    <span className="flex shrink-0 flex-col items-end [&>.product-availability]:-my-1.5 [&>.product-availability]:justify-end">
                      <strong className="text-[15px] tabular-nums">
                        {formatPrice(p.basePrice)}
                      </strong>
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
                      {[
                        "Product",
                        "Category",
                        "Price",
                        "Available",
                        "Actions",
                      ].map((label) => (
                        <th
                          key={label}
                          className={cx(
                            th,
                            label === "Price" && "text-right",
                            label === "Actions" && "w-14",
                          )}
                        >
                          {label === "Actions" ? (
                            <span className="sr-only">{label}</span>
                          ) : (
                            label
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((p) => (
                      <tr
                        key={p._id}
                        className={cx(
                          tr,
                          selected[p._id] && "bg-brand-soft/60",
                        )}
                      >
                        <td className={cx(td, "py-2")}>
                          <span className="-ml-1 flex items-center gap-1.5">
                          {thumb(p)}
                          <button
                            className="product-name-button flex min-h-11 items-center text-left"
                            onClick={() => setDetails(p._id)}
                            aria-label={p.name}
                          >
                            <span className="min-w-0">
                              <span className="flex flex-wrap items-center gap-1.5">
                                <strong className="font-semibold hover:underline">
                                  {p.name}
                                </strong>
                                {flags(p)}
                              </span>
                              {nameNote(p) && (
                                <small className="block text-[12px] text-fg-2">
                                  {nameNote(p)}
                                </small>
                              )}
                            </span>
                          </button>
                          </span>
                        </td>
                        <td className={cx(td, "text-fg-2")}>
                          {p.categoryId?.name || "Unavailable"}
                        </td>
                        <td
                          className={cx(
                            td,
                            "text-right font-semibold tabular-nums",
                          )}
                        >
                          {formatCurrency(p.basePrice)}
                        </td>
                        <td className={cx(td, "py-1.5")}>
                          {availabilitySwitch(p, true)}
                        </td>
                        <td className={cx(td, "py-1.5")}>{moreButton(p)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <EmptyState
              icon={Package}
              message={filtered ? "No products found" : "No products yet"}
              description={
                filtered
                  ? "Try changing your search or filters."
                  : "Add your menu items to start taking orders."
              }
            >
              {filtered ? (
                <button className={btn("secondary")} onClick={reset}>
                  Clear filters
                </button>
              ) : (
                <button
                  className={btn("primary")}
                  onClick={() => setEditor(blank())}
                >
                  <Plus size={17} />
                  Add product
                </button>
              )}
            </EmptyState>
          )}
          {data && data.total > 0 && (
            <footer className={cx("product-pagination", pagerBar)}>
              <span>
                Showing {(page - 1) * limit + 1}–
                {Math.min(page * limit, data.total)} of {data.total} products
              </span>
              {!phone && (
                <Select
                  aria-label="Products per page"
                  value={limit}
                  onChange={(e) => filter(setLimit, Number(e.target.value))}
                >
                  {[25, 50, 100].map((n) => (
                    <option key={n} value={n}>
                      {n} per page
                    </option>
                  ))}
                </Select>
              )}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  className={pagerBtn}
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </button>
                {pages.map((n, i) => (
                  <span className="inline-flex items-center gap-1.5" key={n}>
                    {i > 0 && n > pages[i - 1] + 1 && <span>…</span>}
                    <button
                      className={pagerBtn}
                      aria-label={`Page ${n}`}
                      aria-current={n === page ? "page" : undefined}
                      onClick={() => setPage(n)}
                    >
                      {n}
                    </button>
                  </span>
                ))}
                <button
                  className={pagerBtn}
                  disabled={page >= pageCount}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </footer>
          )}
        </div>
      </section>
      {bulkAction && (
        <ProductBulkDialog
          action={bulkAction}
          selected={selected}
          categories={categories.data || []}
          onClose={() => setBulkAction(null)}
          onSaved={() => {
            setBulkAction(null);
            refresh();
          }}
        />
      )}
      {menu && (
        <ProductActions
          menu={menu}
          onClose={closeMenu}
          onView={(p) => setDetails(p._id)}
          onEdit={edit}
          onDuplicate={duplicate}
          onToggle={toggle}
        />
      )}
      {details && (
        <Modal drawer title="Product Details" onClose={() => setDetails(null)}>
          <ProductDetails
            id={details}
            version={version}
            onEdit={edit}
            onToggle={toggle}
            busy={busy}
            onClose={() => setDetails(null)}
          />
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
