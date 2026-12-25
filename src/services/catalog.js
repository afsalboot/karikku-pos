import { sql, contains, newId, defined } from "../lib/db.js";
import { allow, fail, requireUser } from "../lib/auth.js";
import { can } from "../lib/permissions.js";
import { body, ok, okIfNew, pagination } from "../lib/http.js";
import { id, categorySchema, menuOrderSchema, productSchema, productBulkSchema } from "../lib/validation.js";
import { transaction } from "./settings.js";
import { timed } from "../lib/request-timing.js";

// Product listings embed their category as { _id, name, active }, as before.
const populated = (row) => {
  const { category, ...product } = row;
  return { ...product, categoryId: category || null };
};
// Costs are for people who manage products, never for the counter.
const withoutCosts = ({ costPrice: _costPrice, ...product }) => ({
  ...product,
  variants: product.variants.map(({ cost: _cost, ...option }) => option),
  addons: product.addons.map(({ cost: _cost, ...option }) => option),
});
const withOptionIds = (options) =>
  options.map((option) => ({ _id: option._id || newId(), name: option.name, price: option.price, ...(option.cost != null ? { cost: option.cost } : {}) }));

export async function categories(request, recordId, expense = false) {
  const user = await requireUser();
  const table = sql(expense ? "pos.expense_categories" : "pos.categories");
  if (recordId) id.parse(recordId);
  if (expense && !can(user, "expenses")) fail(403, "Expense access is disabled");
  // Staff who manage the list also see and edit hidden categories.
  const manage = can(user, expense ? "expenses.manage" : "products");
  if (request.method === "GET") {
    if (recordId) {
      const [category] = await sql`select * from ${table} where _id = ${recordId}`;
      if (!category || (!manage && !category.active))
        fail(404, "Category not found");
      return ok(category);
    }
    return ok(
      await sql`select * from ${table}
        ${manage ? sql`` : sql`where active`}
        order by ${expense ? sql`name` : sql`sort_order nulls last, name`} limit 500`,
    );
  }
  // Anyone recording expenses may add a missing category while saving one.
  if (!manage && !(expense && request.method === "POST"))
    fail(403, "Your role does not have access to this");
  const input = categorySchema.parse(await body(request));
  const value = { ...input, normalizedName: input.name.toLowerCase() };
  const result = await transaction(async (tx) => {
    if (recordId) {
      const [result] = await tx`update ${table} set ${tx(defined(value))} where _id = ${recordId} returning *`;
      if (!result) fail(404, "Category not found");
      return result;
    }
    const [{ count }] = await tx`select count(*) as count from ${table}`;
    if (count >= 500) fail(400, "Category limit reached (500)");
    return (await tx`insert into ${table} ${tx(defined(value))} returning *`)[0];
  });
  return ok(
    result,
    recordId ? "Category updated" : "Category created",
    recordId ? 200 : 201,
  );
}

async function checkCombo(tx, combo, recordId) {
  const parts = await tx`select _id, name, combo, variants_enabled, variants from pos.products where _id = any(${combo.map((part) => part.productId)}::text[])`;
  for (const { productId, variantId } of combo) {
    const part = parts.find((product) => product._id === productId);
    if (!part) fail(400, "A product in this combo no longer exists");
    if (part.combo || productId === recordId) fail(400, "A combo cannot have another combo inside it");
    if (part.variantsEnabled ? !part.variants.some((variant) => variant._id === variantId) : variantId)
      fail(400, `Choose a size for ${part.name}`);
  }
  if (!recordId) return;
  const [inside] = await tx`select name from pos.products where combo @> ${[{ productId: recordId }]}::jsonb limit 1`;
  if (inside) fail(400, `This product is in the combo ${inside.name}, so it cannot be a combo itself`);
}

// The order New sale and the customers' menu follow. Anything added later goes
// after it, by name.
async function arrangeMenu(request) {
  const input = menuOrderSchema.parse(await body(request));
  await transaction(async (tx) => {
    for (const [table, ids] of [["pos.categories", input.categories], ["pos.products", input.products]])
      await tx`update ${tx(table)} t set sort_order = o.place from unnest(${ids}::text[]) with ordinality o(_id, place) where t._id = o._id and t.sort_order is distinct from o.place`;
  });
  return ok(null, "Menu order saved");
}

export async function products(request, recordId) {
  const user = await requireUser();
  if (recordId === "order") {
    allow(user, "products");
    if (request.method !== "PATCH") fail(405, "Method not allowed");
    return arrangeMenu(request);
  }
  if (recordId === "bulk") {
    allow(user, "products");
    if (request.method !== "PATCH") fail(405, "Method not allowed");
    const input = productBulkSchema.parse(await body(request));
    const result = await transaction(async (tx) => {
      const [{ count }] = await tx`select count(*) as count from pos.products where _id = any(${input.ids}::text[])`;
      if (count !== input.ids.length)
        fail(409, "Some selected products no longer exist. Refresh and select again.");
      if (input.action === "delete") {
        const [combo] = await tx`
          select p.name, i.name as part from pos.products p cross join lateral jsonb_array_elements(p.combo) c join pos.products i on i._id = c->>'productId'
          where i._id = any(${input.ids}::text[]) and p._id <> all(${input.ids}::text[]) limit 1`;
        if (combo) fail(409, `${combo.part} is in the combo ${combo.name}. Take it out of the combo first`);
        const deleted = await tx`delete from pos.products where _id = any(${input.ids}::text[])`;
        return { count: deleted.count };
      }
      if (input.changes.categoryId) {
        const [category] = await tx`select 1 from pos.categories where _id = ${input.changes.categoryId} and active`;
        if (!category) fail(400, "Choose an active category");
      }
      await tx`update pos.products set ${tx(defined(input.changes))} where _id = any(${input.ids}::text[])`;
      return { count: input.ids.length };
    });
    return ok(result, `Products ${input.action === "delete" ? "deleted" : "updated"}`);
  }
  if (recordId) id.parse(recordId);
  if (request.method === "GET") {
    if (recordId) {
      const [product] = await sql`
        select p.*, json_build_object('_id', c._id, 'name', c.name, 'active', c.active) as category
        from pos.products p left join pos.categories c on c._id = p.category_id
        where p._id = ${recordId}`;
      if (!product || (!can(user, "products") && !product.active))
        fail(404, "Product not found");
      return ok(can(user, "products") ? populated(product) : withoutCosts(populated(product)));
    }
    const url = new URL(request.url);
    const posCatalog = url.searchParams.get("view") === "pos";
    const { page, limit, skip } = pagination(url, posCatalog ? 500 : 100);
    const q = url.searchParams.get("q");
    const activeParam = url.searchParams.get("active");
    const availableParam = url.searchParams.get("available");
    const category = url.searchParams.get("category") ? id.parse(url.searchParams.get("category")) : null;
    const where = sql`where true
      ${q ? sql`and (
        p.name ilike ${contains(q)}
        or exists (select 1 from jsonb_array_elements(p.variants) v where v->>'name' ilike ${contains(q)})
        or p.category_id in (select _id from pos.categories where name ilike ${contains(q)})
      )` : sql``}
      ${!can(user, "products") || activeParam === "true" ? sql`and p.active` : activeParam === "false" ? sql`and not p.active` : sql``}
      ${url.searchParams.get("special") === "true" ? sql`and p.special` : sql``}
      ${category ? sql`and p.category_id = ${category}` : sql``}
      ${availableParam === "true" ? sql`and p.available` : availableParam === "false" ? sql`and not p.available` : sql``}`;
    const includeSummary =
      can(user, "products") && url.searchParams.get("summary") === "true";
    const [items, [{ total }], counts] = await Promise.all([
      timed("products_page", () => sql`
        select ${posCatalog
          ? sql`p._id, p.name, p.category_id, p.base_price, p.image_url, p.active, p.available, p.special, p.variants_enabled, p.addons_enabled, p.variants, p.addons, p.discount, p.combo, p.sort_order`
          : sql`p.*`},
          json_build_object('_id', c._id, 'name', c.name, 'active', c.active) as category
        from pos.products p left join pos.categories c on c._id = p.category_id
        ${where}
        order by ${posCatalog ? sql`p.sort_order nulls last,` : sql``} p.name, p._id offset ${skip} limit ${limit}`),
      timed("products_count", () => sql`select count(*) as total from pos.products p ${where}`),
      includeSummary
        ? sql`select count(*) as total, count(*) filter (where active) as active,
                count(*) filter (where active and available) as onsale,
                count(*) filter (where not available) as soldout,
                count(*) filter (where discount is not null) as offers,
                (select count(*) from pos.categories) as categories
              from pos.products`
        : null,
    ]);
    const count = counts?.[0] || { total: 0, active: 0, categories: 0 };
    return (posCatalog ? (data) => okIfNew(request, data) : ok)({
      items: posCatalog || !can(user, "products") ? items.map((item) => withoutCosts(populated(item))) : items.map(populated),
      total,
      page,
      pages: Math.ceil(total / limit),
      ...(includeSummary
        ? {
            summary: {
              total: count.total,
              active: count.active,
              inactive: count.total - count.active,
              onSale: Number(count.onsale || 0),
              soldOut: Number(count.soldout || 0),
              offers: Number(count.offers || 0),
              categories: count.categories,
            },
          }
        : {}),
    });
  }
  allow(user, "products");
  const raw = await body(request);
  if (
    recordId &&
    Object.keys(raw).length === 1 &&
    (typeof raw.active === "boolean" || typeof raw.available === "boolean")
  ) {
    const change = typeof raw.active === "boolean" ? { active: raw.active } : { available: raw.available };
    const result = await transaction(async (tx) =>
      (await tx`update pos.products set ${tx(defined(change))} where _id = ${recordId} returning *`)[0],
    );
    if (!result) fail(404, "Product not found");
    return ok(
      result,
      typeof raw.available === "boolean"
        ? "Product availability updated"
        : "Product status updated",
    );
  }
  const input = productSchema.parse(raw);
  const result = await transaction(async (tx) => {
    const [category] = await tx`select 1 from pos.categories where _id = ${input.categoryId} and active`;
    if (!category) fail(400, "Choose an active category");
    if (input.combo) await checkCombo(tx, input.combo, recordId);
    const value = {
      ...input,
      variants: input.variantsEnabled ? withOptionIds(input.variants) : [],
      addons: input.addonsEnabled ? withOptionIds(input.addons) : [],
    };
    if (recordId) {
      const [p] = await tx`update pos.products set ${tx(defined(value))} where _id = ${recordId} returning *`;
      if (!p) fail(404, "Product not found");
      return p;
    }
    return (await tx`insert into pos.products ${tx(defined(value))} returning *`)[0];
  });
  return ok(
    result,
    recordId ? "Product updated" : "Product created",
    recordId ? 200 : 201,
  );
}
