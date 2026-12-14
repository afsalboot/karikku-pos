"use client";
import { useMemo, useState } from "react";
import { Award, Layers, PackageX, Plus, Ruler, Search, Table2 } from "lucide-react";
import Select from "@/components/ui/select";
import { btn, cx, searchInput, searchWrap } from "@/components/ui/kit";
import { Card, Change, DataTable, Empty, ShareList, count, plural, money, percent, rows, twoUp } from "./report-ui";

export default function ReportProducts({ data, ranked, beforeProducts, previousLoaded, compareText }) {
  const [sort, setSort] = useState("revenue");
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const categories = rows(data.categories);
  const gross = categories.reduce((sum, r) => sum + r.revenue, 0);
  const products = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...rows(data.products)]
      .filter((p) => !q || `${p.name} ${p.categoryName || ""}`.toLowerCase().includes(q))
      .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : sort === "quantity" ? b.quantity - a.quantity : b.revenue - a.revenue));
  }, [data.products, sort, query]);
  const unsold = rows(data.unsold);
  const variants = rows(data.variants);
  const addons = rows(data.addons);
  return (
    <>
      <section className={twoUp}>
        <Card icon={Award} title="Top products" sub={compareText ? `By sales · change ${compareText}` : "By sales in this period"}>
          {ranked.length ? (
            <ol className="top-products m-0 flex list-none flex-col gap-3.5 p-0">
              {ranked.slice(0, 6).map((p, i) => (
                <li key={p._id || p.name} className="flex items-center gap-3">
                  <b
                    className={cx(
                      "grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-bold",
                      i === 0 ? "bg-accent text-on-accent" : "bg-surface-2 text-fg-2",
                    )}
                    aria-label={`Rank ${i + 1}`}
                  >
                    {i + 1}
                  </b>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <strong className="truncate text-[13px] font-semibold">{p.name}</strong>
                    <small className="text-[12px] text-fg-2">
                      {count(p.quantity)} sold · {percent(p.revenue, gross).toFixed(1)}% of product sales
                    </small>
                    <em className="block h-2 overflow-hidden rounded-full bg-surface-3">
                      <i className="bar-grow block h-full rounded-full bg-[var(--k-chart-1)]" style={{ width: `${percent(p.revenue, gross)}%` }} />
                    </em>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <strong className="text-[13px] font-semibold tabular-nums">{money(p.revenue)}</strong>
                    {previousLoaded && <Change now={p.revenue} before={beforeProducts.get(p._id) || 0} />}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <Empty text="No products were sold for this period." />
          )}
        </Card>
        <Card icon={Layers} title="By category" sub="Share of product sales, before bill discounts">
          <ShareList
            className="report-categories"
            total={gross}
            empty="No category sales for this period."
            items={categories.map((c) => ({ key: c._id || c.name, label: c.name || "Uncategorised", note: `${count(c.quantity)} sold`, amount: c.revenue, value: money(c.revenue) }))}
          />
        </Card>
      </section>
      <section className={twoUp}>
        <Card icon={Ruler} title="Sizes sold" sub="Which sizes customers pick">
          <DataTable
            label="Sizes sold"
            items={variants}
            rowKey={(r) => `${r.product}-${r.variant}`}
            empty="No products with sizes were sold in this period."
            numeric={["quantity", "revenue"]}
            visibleLimit={8}
            cols={[
              ["Product", "product"],
              ["Size", "variant"],
              ["Qty", "quantity"],
              ["Sales", "revenue"],
            ]}
            render={(r, k) => (k === "revenue" ? money(r.revenue) : k === "quantity" ? count(r.quantity) : k === "product" ? <b className="font-semibold">{r.product}</b> : r[k])}
          />
        </Card>
        <Card icon={Plus} title="Add-ons" sub="Extras added to drinks and their earnings">
          <ShareList
            className="report-addons"
            total={addons.reduce((sum, a) => sum + a.quantity, 0)}
            empty="No add-ons were sold in this period."
            items={addons.slice(0, 8).map((a) => ({ key: a.name, label: a.name, note: money(a.revenue), amount: a.quantity, value: `${count(a.quantity)}×`, bar: "bg-[var(--k-chart-2)]" }))}
          />
        </Card>
      </section>
      <Card
        icon={PackageX}
        title="Not sold in this period"
        sub={unsold.length ? `${plural(unsold.length, "product")} on the menu had no sales — check price, placement or stock` : "Every product on the menu sold at least once"}
        className="report-unsold"
      >
        {unsold.length ? (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {unsold.map((p) => (
              <li key={p._id} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 text-[13px]">
                <span className="font-semibold">{p.name}</span>
                <small className="text-[12px] text-fg-2">{p.categoryName || "Uncategorised"}</small>
                {!p.available && <small className="rounded-full bg-danger-soft px-1.5 text-[11px] font-semibold text-danger-ink">Sold out</small>}
              </li>
            ))}
          </ul>
        ) : (
          <Empty text="Nice — nothing sat unsold." />
        )}
      </Card>
      <Card
        id="report-products"
        icon={Table2}
        title="Product sales"
        sub="Sales before bill discounts and tax"
        className="print:break-inside-auto"
      >
        <div className="flex flex-wrap gap-2.5 print:hidden">
          <label className={cx(searchWrap, "min-w-56")}>
            <Search size={17} />
            <span className="sr-only">Search products</span>
            <input className={searchInput} placeholder="Search products" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div className="w-56 max-w-full">
            <Select aria-label="Sort products" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="revenue">Sort: sales</option>
              <option value="quantity">Sort: quantity</option>
              <option value="name">Sort: product name</option>
            </Select>
          </div>
        </div>
        <DataTable
          label="Product sales"
          items={products}
          visibleLimit={showAll ? products.length : 10}
          empty={query ? "No products match your search." : "No products were sold for this period."}
          numeric={["quantity", "revenue", "share"]}
          cols={[
            ["Product", "name"],
            ["Category", "categoryName"],
            ["Qty sold", "quantity"],
            ["Sales", "revenue"],
            ["Share", "share"],
          ]}
          render={(r, k) =>
            k === "revenue" ? money(r.revenue) : k === "quantity" ? count(r.quantity) : k === "share" ? `${percent(r.revenue, gross).toFixed(1)}%` : k === "name" ? <b className="font-semibold">{r.name}</b> : r[k] || "Uncategorised"
          }
        />
        {products.length > 10 && (
          <footer className="flex justify-center print:hidden">
            <button className={btn("secondary")} onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show first 10" : `View all ${products.length} products`}
            </button>
          </footer>
        )}
      </Card>
    </>
  );
}
