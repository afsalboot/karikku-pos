import { formatCurrency, formatDate } from "@/lib/client";
import ProductImage from "../pos/product-image";
import { useData } from "@/hooks/useData";
import { Notice } from "../ui/shared";
import { badge, btn, cx } from "@/components/ui/kit";

const facts =
  "grid grid-cols-2 gap-x-3 gap-y-3 rounded-card bg-surface-2 p-3.5 [&>div]:flex [&>div]:flex-col [&>div]:gap-0.5 [&_dt]:text-[12px] [&_dt]:text-fg-2 [&_dd]:m-0 [&_dd]:text-[14px] [&_dd]:font-semibold";
export default function ProductDetails({
  id,
  version,
  onEdit,
  onToggle,
  busy,
  onClose,
}) {
  const result = useData(`/products/${id}?v=${version}`);
  const p = result.data;
  return (
    <Notice {...result} retry={result.refresh}>
      {p && (
        <div className="flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex items-center gap-3.5">
            <div className="relative size-20 shrink-0 overflow-hidden rounded-card bg-surface-2">
              <ProductImage src={p.imageUrl} size={32} tint={p.name} />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[20px] font-semibold leading-tight">
                {p.name}
              </h2>
              <p className="mt-0.5 text-[13px] text-fg-2">
                {p.categoryId?.name || "Unavailable"}
              </p>
              <strong className="mt-1 block font-display text-[22px] font-semibold tabular-nums">
                {formatCurrency(p.basePrice)}
              </strong>
            </div>
          </div>
          <dl className={facts}>
            <div>
              <dt>Status</dt>
              <dd>
                <span className={badge(p.active ? "brand" : "neutral")}>
                  {p.active ? "Active" : "Inactive"}
                </span>
              </dd>
            </div>
            <div>
              <dt>Availability</dt>
              <dd>
                <span
                  className={badge(p.available === false ? "danger" : "brand")}
                >
                  {p.available === false ? "Sold out" : "Available"}
                </span>
              </dd>
            </div>
          </dl>
          {["variants", "addons"].map((key) => (
            <section
              className="rounded-card border border-line bg-surface px-4 py-3"
              key={key}
            >
              <h3 className="mb-1 text-[13px] font-semibold text-fg-2">
                {key === "variants" ? "Sizes" : "Add-ons"}
              </h3>
              {p[`${key}Enabled`] && p[key]?.length ? (
                p[key].map((option) => (
                  <div
                    key={option._id}
                    className="flex justify-between gap-3 border-b border-line-soft py-2 text-[14px] last:border-0"
                  >
                    <span>{option.name}</span>
                    <strong className="tabular-nums">
                      {formatCurrency(option.price)}
                    </strong>
                  </div>
                ))
              ) : (
                <p className="py-1 text-[13px] text-fg-2">
                  No {key === "variants" ? "sizes" : "add-ons"} set up
                </p>
              )}
            </section>
          ))}
          <dl className={facts}>
            <div>
              <dt>Created</dt>
              <dd>{p.createdAt ? formatDate(p.createdAt) : "—"}</dd>
            </div>
            <div>
              <dt>Last updated</dt>
              <dd>{p.updatedAt ? formatDate(p.updatedAt) : "—"}</dd>
            </div>
          </dl>
          <div className="grid grid-cols-2 gap-2.5 [&>button]:min-h-12">
            <button
              className={cx(btn("primary"), "col-span-2")}
              disabled={busy}
              onClick={() => onEdit(p)}
            >
              Edit product
            </button>
            <button
              className={btn("secondary")}
              disabled={busy}
              onClick={() => onToggle(p, "available")}
            >
              {busy
                ? "Saving…"
                : p.available === false
                  ? "Mark available"
                  : "Mark sold out"}
            </button>
            <button className={btn("secondary")} onClick={onClose}>
              Close
            </button>
          </div>
        </div>
      )}
    </Notice>
  );
}
