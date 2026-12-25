import { sql } from "../lib/db.js";
import { allow, requireUser } from "../lib/auth.js";
import { ok } from "../lib/http.js";
import { dateBounds } from "../lib/dates.js";
import { dashboardClosing } from "./dashboard-overview.js";
import { paymentTotals } from "../lib/sale-payments-sql.js";
import { timed, timedSync } from "../lib/request-timing.js";
import { getSettings } from "./settings.js";
import { salesForecast, HISTORY_DAYS } from "../lib/forecast.js";

const IST = "Asia/Kolkata";

function reportSummary(sales, expenses, extras = {}) {
  const summary = {
    sales: 0,
    orders: 0,
    discount: 0,
    tax: 0,
    ...sales,
    ...extras,
    expenses: expenses?.expenses || 0,
  };
  summary.netEarnings = summary.sales - summary.expenses;
  summary.averageBill = summary.orders ? summary.sales / summary.orders : 0;
  return summary;
}

// Each time some items of a paid bill came back: `s` the sale, `r` the refund.
const itemRefunds = (dates) => sql`(select * from pos.sales where refunds is not null and updated_at >= ${dates.$gte}) s
  join lateral jsonb_array_elements(s.refunds) r on (r->>'at')::timestamptz >= ${dates.$gte} and (r->>'at')::timestamptz < ${dates.$lt}`;

export async function reports(request) {
  const user = await requireUser();
  const url = new URL(request.url);
  const dashboard = url.pathname.endsWith("/dashboard");
  allow(user, dashboard ? "dashboard" : "reports");
  if (!dashboard && url.searchParams.get("view") === "forecast") return ok(await timed("report_forecast", forecast));
  const dates = dateBounds(
    url.searchParams.get("from"),
    url.searchParams.get("to"),
  );
  // `until` (minutes after midnight IST) cuts a single-day range at the same
  // time of day, so "vs yesterday" compares like with like.
  const until = Number(url.searchParams.get("until"));
  if (url.searchParams.has("until") && Number.isInteger(until) && until >= 0 && until < 1440)
    dates.$lt = new Date(Math.min(dates.$lt.getTime(), dates.$gte.getTime() + until * 60000));
  const salesWhere = sql`where s.status = 'COMPLETED' and s.created_at >= ${dates.$gte} and s.created_at < ${dates.$lt}`;
  const expensesWhere = sql`where deleted_at is null and expense_date >= ${dates.$gte} and expense_date < ${dates.$lt}`;
  const salesSummary = () => sql`
    select coalesce(sum(s.total), 0) as sales, count(*) as orders,
      coalesce(sum((s.discount->>'amount')::numeric), 0) as discount,
      coalesce(sum((s.tax->>'amount')::numeric), 0) as tax
    from pos.sales s ${salesWhere}`;
  const expensesSummary = () =>
    sql`select coalesce(sum(amount), 0) as expenses from pos.expenses ${expensesWhere}`;
  const lineItems = sql`
    pos.sales s cross join lateral jsonb_to_recordset(s.items)
      as i("productId" text, "productName" text, "categoryId" text, "categoryName" text, quantity numeric, "lineTotal" numeric)`;
  // Items sold, loyalty, refunds issued and new customers in range.
  const extrasSummary = async () => {
    const [[items], [loyalty], [refunds], [customers]] = await Promise.all([
      sql`select coalesce(sum(i.quantity), 0) as items_sold from ${lineItems} ${salesWhere}`,
      // Loyalty: wallet used, cashback given, bills with a customer, returning
      // customers (first seen before this range), stamp cards completed and
      // free drinks redeemed.
      sql`select coalesce(sum((s.loyalty_summary->>'walletRedeemed')::numeric), 0) as wallet_used,
          coalesce(sum((s.loyalty_summary->>'cashbackEarned')::numeric), 0) as cashback_given,
          count(*) filter (where s.customer_id is not null) as customer_bills,
          count(distinct s.customer_id) filter (where c.created_at < ${dates.$gte}) as returning_customers,
          count(*) filter (where s.loyalty_summary->'rewardsUnlocked' ? 'STAMP') as stamp_cards_completed,
          count(*) filter (where s.loyalty_summary->'rewardsRedeemed' ? 'STAMP') as free_drinks_redeemed
        from pos.sales s left join pos.customers c on c._id = s.customer_id ${salesWhere}`,
      // Whole bills, and items returned from bills that stay paid.
      sql`select coalesce(sum(amount), 0) as refunds, count(*) as refund_count from (
            select total as amount from pos.sales
            where status = 'REFUNDED' and status_changed_at >= ${dates.$gte} and status_changed_at < ${dates.$lt}
            union all select (r->>'amount')::numeric from ${itemRefunds(dates)}) returned`,
      sql`select count(*) as new_customers from pos.customers where created_at >= ${dates.$gte} and created_at < ${dates.$lt}`,
    ]);
    return { ...items, ...loyalty, ...refunds, ...customers };
  };
  const hourlyQuery = () => sql`select extract(hour from s.created_at at time zone ${IST})::int as _id,
          sum(s.total) as sales, count(*) as orders
        from pos.sales s ${salesWhere} group by 1 order by 1`;
  const productsQuery = (limit) => sql`select i."productId" as _id,
          (array_agg(i."productName" order by s.created_at desc))[1] as name,
          (array_agg(i."categoryName" order by s.created_at desc))[1] as category_name,
          sum(i.quantity) as quantity, sum(i."lineTotal") as revenue
        from ${lineItems} ${salesWhere}
        group by i."productId" order by quantity desc limit ${limit}`;
  const salesDailyQuery = () => sql`select to_char(s.created_at at time zone ${IST}, 'YYYY-MM-DD') as _id, sum(s.total) as sales
        from pos.sales s ${salesWhere} group by 1 order by 1`;
  // Comparisons (dashboard and Reports): totals, the hourly curve, sales by
  // day, product totals and the payment split only.
  if (url.searchParams.get("view") === "summary") {
    const [[sales], [expenses], extras, hourly, daily, products, payments] = await Promise.all([
      timed("report_sales_summary", salesSummary),
      timed("report_expenses_summary", expensesSummary),
      timed("report_extras_summary", extrasSummary),
      hourlyQuery(),
      salesDailyQuery(),
      productsQuery(100),
      paymentTotals(sql, salesWhere),
    ]);
    return ok({ summary: reportSummary(sales, expenses, extras), hourly, daily, products, payments });
  }
  const [
    hourly, recent, [salesTotals], payments, salesDaily, products, categories, cashiers,
    [expenseTotals], expensesDaily, expenseCategories, extras,
  ] = await timed("report_queries", () => Promise.all([
    hourlyQuery(),
    dashboard
      ? sql`select s._id, s.invoice_number, s.created_at, s.payment_method, s.total, s.customer->>'name' as customer_name,
              (select coalesce(jsonb_agg(jsonb_build_object('productName', i->'productName', 'quantity', i->'quantity')), '[]'::jsonb)
                 from jsonb_array_elements(s.items) i) as items
            from pos.sales s ${salesWhere} order by s.created_at desc, s._id desc limit 5`
      : [],
    salesSummary(),
    paymentTotals(sql, salesWhere),
    salesDailyQuery(),
    // "Last" name per product/category: the most recent sale's snapshot.
    productsQuery(500),
    sql`select i."categoryId" as _id,
          (array_agg(i."categoryName" order by s.created_at desc))[1] as name,
          sum(i.quantity) as quantity, sum(i."lineTotal") as revenue
        from ${lineItems} ${salesWhere}
        group by i."categoryId" order by revenue desc limit 500`,
    sql`select s.cashier->>'userId' as _id,
          (array_agg(s.cashier->>'name' order by s.created_at desc))[1] as name,
          count(*) as orders, sum(s.total) as sales,
          coalesce(sum((s.discount->>'amount')::numeric), 0) as discount,
          sum(s.total) + coalesce(sum((s.discount->>'amount')::numeric), 0) as gross,
          sum(s.total) / count(*) as average_bill
        from pos.sales s ${salesWhere}
        group by s.cashier->>'userId' order by sales desc limit 500`,
    expensesSummary(),
    sql`select to_char(expense_date at time zone ${IST}, 'YYYY-MM-DD') as _id, sum(amount) as expenses
        from pos.expenses ${expensesWhere} group by 1`,
    sql`select category_id as _id,
          (array_agg(category_name order by created_at desc))[1] as name,
          sum(amount) as amount
        from pos.expenses ${expensesWhere}
        group by category_id order by amount desc limit 500`,
    extrasSummary(),
  ]));
  const summary = reportSummary(salesTotals, expenseTotals, extras);
  const insights = dashboard ? {} : await timed("report_insights", () => reportInsights(dates, salesWhere, expensesWhere, lineItems));
  const daily = timedSync("report_daily", () => {
    const daily = [];
    for (
      let date = new Date(dates.$gte);
      date < dates.$lt;
      date = new Date(date.getTime() + 86400000)
    ) {
      const key = new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(date);
      daily.push({
        date: key,
        sales: salesDaily.find((d) => d._id === key)?.sales || 0,
        expenses: expensesDaily.find((d) => d._id === key)?.expenses || 0,
      });
    }
    return daily;
  });
  return ok({
    ...(dashboard
      ? {
          hourly,
          recent,
          closing: await timed("dashboard_closing", () => dashboardClosing()),
          ...(await timed("dashboard_pace", () => dashboardPace(dates))),
        }
      : {}),
    summary,
    daily,
    hourly,
    payments,
    products,
    categories,
    cashiers,
    expenseCategories,
    ...insights,
  });
}

const istDay = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: IST }).format(date);

// Past days and products, up to yesterday: today is not over yet.
async function forecast() {
  const { $gte: today } = dateBounds();
  const where = sql`where s.status = 'COMPLETED' and s.created_at >= ${new Date(today.getTime() - HISTORY_DAYS * 86400000)} and s.created_at < ${today}`;
  const day = sql`to_char(s.created_at at time zone ${IST}, 'YYYY-MM-DD')`;
  const [daily, products] = await Promise.all([
    sql`select ${day} as date, sum(s.total) as sales from pos.sales s ${where} group by 1`,
    // Only what is still on the menu.
    sql`select p._id, p.name, jsonb_object_agg(sold.day, sold.quantity) as days
        from (select i."productId" as product_id, ${day} as day, sum(i.quantity) as quantity
              from pos.sales s cross join lateral jsonb_to_recordset(s.items) as i("productId" text, quantity numeric)
              ${where} group by 1, 2) sold
          join pos.products p on p._id = sold.product_id
        where p.active group by p._id, p.name`,
  ]);
  return salesForecast({ daily, products });
}

// What each table earned and how long its customers waited for a yes.
function tableReport(bills, service) {
  const rows = new Map();
  for (const row of [...bills, ...service]) rows.set(row.name, { name: row.name, bills: 0, sales: 0, orders: 0, declined: 0, cancelled: 0, accepted: 0, ...rows.get(row.name), ...row });
  return [...rows.values()].sort((a, b) => b.sales - a.sales || b.orders - a.orders);
}

// The Reports page's deeper sections: when the shop is busy, bill sizes,
// voids, sizes and add-ons, products that did not sell, top customers,
// where expense money went and each cash-register day.
async function reportInsights(dates, salesWhere, expensesWhere, lineItems) {
  const changedWhere = sql`where s.status in ('REFUNDED', 'CANCELLED')
    and coalesce(s.status_changed_at, s.created_at) >= ${dates.$gte}
    and coalesce(s.status_changed_at, s.created_at) < ${dates.$lt}`;
  const [
    heatmap, billSizes, [salesExtras], voidTotals, voids, variants, addons, unsold,
    topCustomers, expensePayments, purchasedItems, largestExpenses, sessions, productProfit, orderTypes, tableBills, tableService,
  ] = await Promise.all([
    sql`select extract(isodow from s.created_at at time zone ${IST})::int as day,
          extract(hour from s.created_at at time zone ${IST})::int as hour,
          sum(s.total) as sales, count(*) as orders
        from pos.sales s ${salesWhere} group by 1, 2`,
    sql`select case when s.total < 100 then 0 when s.total < 200 then 1 when s.total < 300 then 2
                    when s.total < 500 then 3 when s.total < 1000 then 4 else 5 end as _id,
          count(*) as orders, sum(s.total) as sales
        from pos.sales s ${salesWhere} group by 1 order by 1`,
    sql`select count(*) filter (where coalesce((s.discount->>'amount')::numeric, 0) > 0) as discount_bills,
          coalesce(sum(s.loyalty_discount), 0) as loyalty_discount,
          count(*) filter (where s.payment_method = 'Split') as split_bills,
          coalesce(max(s.total), 0) as largest_bill,
          coalesce(sum((s.charge->>'amount')::numeric), 0) as charges
        from pos.sales s ${salesWhere}`,
    sql`select s.status as _id, count(*) as orders, sum(s.total) as amount from pos.sales s ${changedWhere} group by 1
        union all select 'PARTIAL', count(*), sum((r->>'amount')::numeric) from ${itemRefunds(dates)} having count(*) > 0`,
    sql`select s._id, s.invoice_number, s.status, s.status_reason, s.total, s.created_at,
          coalesce(s.status_changed_at, s.created_at) as changed_at,
          s.cashier->>'name' as cashier_name, s.customer->>'name' as customer_name
        from pos.sales s ${changedWhere}
        union all select s._id, s.invoice_number, 'PARTIAL', r->>'reason', (r->>'amount')::numeric, s.created_at,
          (r->>'at')::timestamptz, s.cashier->>'name', s.customer->>'name'
        from ${itemRefunds(dates)} order by changed_at desc limit 100`,
    sql`select i."productName" as product, i.variant->>'name' as variant,
          sum(i.quantity) as quantity, sum(i."lineTotal") as revenue
        from pos.sales s cross join lateral jsonb_to_recordset(s.items)
          as i("productName" text, variant jsonb, quantity numeric, "lineTotal" numeric)
        ${salesWhere} and i.variant is not null and i.variant->>'name' <> ''
        group by 1, 2 order by quantity desc, revenue desc limit 100`,
    sql`select a->>'name' as name, sum(i.quantity) as quantity,
          sum(coalesce((a->>'price')::numeric, 0) * i.quantity) as revenue
        from pos.sales s cross join lateral jsonb_to_recordset(s.items) as i(addons jsonb, quantity numeric)
          cross join lateral jsonb_array_elements(coalesce(i.addons, '[]'::jsonb)) a
        ${salesWhere} group by 1 order by quantity desc, revenue desc limit 100`,
    sql`select p._id, p.name, c.name as category_name, p.available
        from pos.products p left join pos.categories c on c._id = p.category_id
        where p.active and p.created_at < ${dates.$lt}
          and p._id not in (select i."productId" from ${lineItems} ${salesWhere} and i."productId" is not null)
        order by c.name, p.name limit 200`,
    sql`select s.customer_id as _id,
          (array_agg(s.customer->>'name' order by s.created_at desc))[1] as name,
          (array_agg(s.customer->>'phone' order by s.created_at desc))[1] as phone,
          count(*) as orders, sum(s.total) as sales, max(s.created_at) as last_visit
        from pos.sales s ${salesWhere} and s.customer_id is not null
        group by s.customer_id order by sales desc, orders desc limit 20`,
    sql`select coalesce(payment_method, 'Other') as _id, sum(amount) as amount, count(*) as entries
        from pos.expenses ${expensesWhere} group by 1 order by amount desc`,
    sql`select lower(trim(i->>'name')) as _id,
          (array_agg(i->>'name' order by e.created_at desc))[1] as name,
          count(*) as times, sum((i->>'amount')::numeric) as amount,
          (array_agg(i->>'quantity' order by e.created_at desc))[1] as last_quantity
        from pos.expenses e cross join lateral jsonb_array_elements(coalesce(e.items, '[]'::jsonb)) i
        ${expensesWhere} group by 1 order by amount desc limit 50`,
    sql`select _id, description, category_name, amount, payment_method, expense_date,
          jsonb_array_length(coalesce(items, '[]'::jsonb)) as item_count
        from pos.expenses ${expensesWhere} order by amount desc, expense_date desc limit 10`,
    sql`select _id, business_date, session_number, session_code, status, opening_cash,
          cash_sales, cash_expenses, cash_refunds, cash_in, cash_out, expected_cash, actual_cash,
          difference, difference_reason, total_sales, payment_breakdown,
          opened_by->>'name' as opened_by_name, closed_by->>'name' as closed_by_name, opened_at, closed_at
        from pos.day_sessions
        where business_date >= ${istDay(dates.$gte)} and business_date <= ${istDay(new Date(dates.$lt.getTime() - 1))}
        order by business_date desc, session_number desc nulls last limit 400`,
    // Profit per product: each line gives up its share of the bill's discount
    // and rewards, then its cost at the time of sale comes off. Lines without
    // a cost are counted apart, never as pure profit.
    sql`with lines as (
          select i."productId" as product_id, i."productName" as product_name, i."categoryName" as category_name, s.created_at,
            i.quantity, i."unitCost" * i.quantity as cost,
            i."lineTotal" * (1 - (coalesce((s.discount->>'amount')::numeric, 0) + s.loyalty_discount) / nullif(s.subtotal, 0)) as net
          from pos.sales s cross join lateral jsonb_to_recordset(s.items)
            as i("productId" text, "productName" text, "categoryName" text, quantity numeric, "lineTotal" numeric, "unitCost" numeric)
          ${salesWhere})
        select product_id as _id,
          (array_agg(product_name order by created_at desc))[1] as name,
          (array_agg(category_name order by created_at desc))[1] as category_name,
          sum(quantity) as quantity,
          coalesce(sum(quantity) filter (where cost is null), 0) as uncosted_quantity,
          round(coalesce(sum(net) filter (where cost is not null), 0), 2) as sales,
          round(coalesce(sum(net) filter (where cost is null), 0), 2) as uncosted_sales,
          round(coalesce(sum(cost), 0), 2) as cost,
          round(coalesce(sum(net) filter (where cost is not null), 0), 2) - round(coalesce(sum(cost), 0), 2) as profit
        from lines group by 1 order by profit desc, quantity desc limit 500`,
    sql`select coalesce(s.order_type, '') as _id, count(*) as orders, sum(s.total) as sales
        from pos.sales s ${salesWhere} group by 1 order by sales desc`,
    sql`select s.table_name as name, count(*) as bills, sum(s.total) as sales
        from pos.sales s ${salesWhere} and s.table_name is not null group by 1`,
    sql`select table_name as name, count(*) as orders,
          count(*) filter (where status = 'DECLINED') as declined, count(*) filter (where status = 'CANCELLED') as cancelled,
          round(avg(extract(epoch from accepted_at - created_at)))::int as accept_seconds,
          count(accepted_at) as accepted
        from pos.table_orders where created_at >= ${dates.$gte} and created_at < ${dates.$lt} group by 1`,
  ]);
  return {
    heatmap, billSizes, salesExtras, voidTotals, voids, variants, addons, unsold,
    topCustomers, expensePayments, purchasedItems, largestExpenses, sessions, productProfit, orderTypes, tables: tableReport(tableBills, tableService),
  };
}

// Daily target and the shop's rhythm: sales by weekday and hour over the
// four weeks before the range, and the usual closing time of recent days.
async function dashboardPace(dates) {
  const start = dates.$gte;
  const [settings, busyHours, [close]] = await Promise.all([
    getSettings(),
    sql`select extract(isodow from created_at at time zone ${IST})::int as day,
          extract(hour from created_at at time zone ${IST})::int as hour,
          sum(total) / 4 as sales, count(*) / 4.0 as orders
        from pos.sales
        where status = 'COMPLETED' and created_at >= ${new Date(start.getTime() - 28 * 86400000)} and created_at < ${start}
        group by 1, 2`,
    sql`select round(percentile_cont(0.5) within group (order by
          extract(epoch from (closed_at at time zone ${IST})::time) / 60))::int as minutes
        from (select closed_at from pos.day_sessions where status = 'CLOSED' and closed_at is not null
              order by closed_at desc limit 14) recent`,
  ]);
  return {
    dailyTarget: Number(settings.dailyTarget) || 0,
    busyHours,
    usualClose: close?.minutes ?? null,
  };
}
