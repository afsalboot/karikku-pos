import { sql, contains } from "../lib/db.js";
import { admin, requireUser, fail } from "../lib/auth.js";
import { id } from "../lib/validation.js";
import { normalizePhone } from "../lib/customer.js";
import { ok, pagination } from "../lib/http.js";
import { businessDate, dateBounds } from "../lib/dates.js";

const customerSorts = {
  newest: "created_at desc, _id desc",
  oldest: "created_at asc, _id asc",
  orders: "orders desc, _id asc",
  spend: "total_spent desc, _id asc",
  recent: "last_purchase desc nulls last, _id asc",
  name: "lower(name) asc, _id asc",
};

export async function customers(request, recordId) {
  const user = await requireUser();
  const url = new URL(request.url);
  if (
    request.method === "GET" &&
    !recordId &&
    url.searchParams.get("lookup") === "true"
  ) {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
    if (q.length < 2) return ok({ items: [] });
    const phone = normalizePhone(q);
    return ok({
      items: await sql`
        select _id, name, phone, loyalty from pos.customers
        where name ilike ${contains(q)}
          ${phone && /^\d+$/.test(phone) ? sql`or phone like ${contains(phone)}` : sql``}
        order by name, _id limit 6`,
    });
  }
  admin(user);
  const { page, limit, skip } = pagination(url);
  if (recordId) {
    id.parse(recordId);
    const [customer] = await sql`select * from pos.customers where _id = ${recordId}`;
    if (!customer) fail(404, "Customer not found");
    const [items, [{ total }], [summary]] = await Promise.all([
      sql`
        select _id, invoice_number, created_at, total, payment_method, status, customer,
          (select coalesce(jsonb_agg(jsonb_build_object('quantity', i->'quantity')), '[]'::jsonb)
             from jsonb_array_elements(items) i) as items
        from pos.sales where customer_id = ${customer._id}
        order by created_at desc, _id desc offset ${skip} limit ${limit}`,
      sql`select count(*) as total from pos.sales where customer_id = ${customer._id}`,
      sql`
        select coalesce(sum(total), 0) as total_spent, count(*) as orders, max(created_at) as last_purchase
        from pos.sales where customer_id = ${customer._id} and status = 'COMPLETED'`,
    ]);
    return ok({
      customer,
      items,
      total,
      page,
      pages: Math.ceil(total / limit),
      summary: {
        orders: summary?.orders || 0,
        totalSpent: summary?.totalSpent || 0,
        averageOrder: summary?.orders ? summary.totalSpent / summary.orders : 0,
        lastPurchase: summary?.lastPurchase || null,
      },
    });
  }
  const q = url.searchParams.get("q")?.trim();
  const today = businessDate();
  const month = dateBounds(`${today.slice(0, 7)}-01`, today);
  const type = url.searchParams.get("type");
  const recent = url.searchParams.get("lastPurchase");
  let lastPurchase = null;
  if (["today", "7", "30", "month"].includes(recent)) {
    const from =
      recent === "month"
        ? `${today.slice(0, 7)}-01`
        : new Date(
            Date.parse(`${today}T00:00:00Z`) -
              (recent === "today" ? 0 : Number(recent) - 1) * 86400000,
          )
            .toISOString()
            .slice(0, 10);
    lastPurchase = dateBounds(from, today);
  }
  const where = sql`where true
    ${q ? sql`and (name ilike ${contains(q)} or phone like ${contains(normalizePhone(q))})` : sql``}
    ${type === "returning" ? sql`and orders > 1` : type === "new" ? sql`and orders <= 1` : sql``}
    ${recent === "none" ? sql`and last_purchase is null` : sql``}
    ${lastPurchase ? sql`and last_purchase >= ${lastPurchase.$gte} and last_purchase < ${lastPurchase.$lt}` : sql``}`;
  const stats = sql`
    with stats as (
      select c.*,
        coalesce(a.orders, 0) as orders,
        round(coalesce(a.total_spent, 0), 2) as total_spent,
        a.last_purchase,
        coalesce(a.month_sales, 0) as month_sales,
        case when coalesce(a.orders, 0) > 0 then round(coalesce(a.total_spent, 0), 2) / a.orders else 0 end as average_order
      from pos.customers c
      left join (
        select customer_id, count(*) as orders, sum(total) as total_spent, max(created_at) as last_purchase,
          sum(total) filter (where created_at >= ${month.$gte} and created_at < ${month.$lt}) as month_sales
        from pos.sales where status = 'COMPLETED' and customer_id is not null
        group by customer_id
      ) a on a.customer_id = c._id
    )`;
  const sortKey = url.searchParams.get("sort");
  const sortOrder = sql.unsafe(Object.hasOwn(customerSorts, sortKey) ? customerSorts[sortKey] : customerSorts.newest);
  const [items, [{ total }], [summary]] = await Promise.all([
    sql`${stats} select * from stats ${where} order by ${sortOrder} offset ${skip} limit ${limit}`,
    sql`${stats} select count(*) as total from stats ${where}`,
    sql`${stats} select
        count(*) as total_customers,
        count(*) filter (where orders > 1) as returning_customers,
        count(*) filter (where created_at >= ${month.$gte} and created_at < ${month.$lt}) as new_customers,
        coalesce(sum(month_sales), 0) as customer_sales
      from stats`,
  ]);
  return ok({
    items: items.map((item) => ({ ...item, lastPurchase: item.lastPurchase ?? null })),
    total,
    page,
    pages: Math.ceil(total / limit),
    summary: {
      totalCustomers: 0,
      returningCustomers: 0,
      newCustomers: 0,
      customerSales: 0,
      ...summary,
    },
    summaryPeriod: { from: today.slice(0, 7) + "-01", to: today },
  });
}
