import { sql } from "../lib/db.js";
import { admin, requireUser } from "../lib/auth.js";
import { ok } from "../lib/http.js";
import { dateBounds } from "../lib/dates.js";
import { dashboardClosing } from "./dashboard-overview.js";
import { paymentTotals } from "../lib/sale-payments-sql.js";
import { timed, timedSync } from "../lib/request-timing.js";
import { getSettings } from "./settings.js";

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

export async function reports(request) {
  admin(await requireUser());
  const url = new URL(request.url);
  const dashboard = url.pathname.endsWith("/dashboard");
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
      sql`select coalesce(sum(total), 0) as refunds, count(*) as refund_count from pos.sales
          where status = 'REFUNDED' and status_changed_at >= ${dates.$gte} and status_changed_at < ${dates.$lt}`,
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
  });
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
