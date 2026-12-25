const dayMs = 86400000;
const iso = (date) => new Date(date).toISOString().slice(0, 10);
export function reportRange(period, today) {
  const time = Date.parse(`${today}T00:00:00Z`);
  const shift = (days) => iso(time + days * dayMs);
  const weekday = (new Date(time).getUTCDay() + 6) % 7;
  if (period === "yesterday") return { from: shift(-1), to: shift(-1) };
  if (period === "thisWeek") return { from: shift(-weekday), to: today };
  if (period === "lastWeek")
    return { from: shift(-weekday - 7), to: shift(-weekday - 1) };
  if (period === "thisMonth")
    return { from: `${today.slice(0, 8)}01`, to: today };
  if (period === "lastMonth") {
    const to = iso(Date.parse(`${today.slice(0, 8)}01T00:00:00Z`) - dayMs);
    return { from: `${to.slice(0, 8)}01`, to };
  }
  return { from: today, to: today };
}
export function reportPayments(source = []) {
  const supported = ["Cash", "UPI", "Card"].map((name) => ({
    name,
    amount: source
      .filter((item) => item._id === name)
      .reduce((sum, item) => sum + item.total, 0),
  }));
  const total = supported.reduce((sum, item) => sum + item.amount, 0);
  return supported.map((item) => ({
    ...item,
    percent: total ? (item.amount / total) * 100 : 0,
  }));
}
export function reportTimeline(daily = []) {
  if (daily.length <= 62) return daily;
  const groups = new Map();
  for (const row of daily) {
    const time = Date.parse(`${row.date}T00:00:00Z`);
    const key =
      daily.length > 180
        ? `${row.date.slice(0, 7)}-01`
        : iso(time - ((new Date(time).getUTCDay() + 6) % 7) * dayMs);
    const group = groups.get(key) || {
      date: key,
      from: row.date,
      to: row.date,
      sales: 0,
      expenses: 0,
    };
    group.to = row.date;
    group.sales += row.sales;
    group.expenses += row.expenses;
    groups.set(key, group);
  }
  return [...groups.values()];
}
export function reportHours(hourly = []) {
  return Array.from({ length: 24 }, (_, hour) => ({
    label: `${hour % 12 || 12} ${hour >= 12 ? "PM" : "AM"}`,
    sales: hourly.find((item) => item._id === hour)?.sales || 0,
  }));
}
// A titled block of rows; left out when the report has none.
function section(header, items, row) {
  return Array.isArray(items) && items.length ? [[], header, ...items.map(row)] : [];
}
export function reportCsv(data, range) {
  const s = data.summary;
  const entries = [
    ["Karikku POS Reports"],
    ["From", range.from, "To", range.to, "Timezone", "Asia/Kolkata"],
    ["Metric", "Value"],
    ...[
      "sales",
      "expenses",
      "netEarnings",
      "orders",
      "averageBill",
      "discount",
      "tax",
    ].map((key) => [key, s[key]]),
    [],
    ["Date", "Sales", "Expenses"],
    ...data.daily.map((r) => [r.date, r.sales, r.expenses]),
    [],
    ["Payment Method", "Amount", "% of displayed payments"],
    ...reportPayments(data.payments).map((r) => [r.name, r.amount, r.percent]),
    [],
    ["Product", "Category", "Quantity", "Revenue before bill discount and tax"],
    ...data.products.map((r) => [
      r.name,
      r.categoryName,
      r.quantity,
      r.revenue,
    ]),
    [],
    ["Category", "Quantity", "Revenue before bill discount and tax"],
    ...data.categories.map((r) => [r.name, r.quantity, r.revenue]),
    [],
    ["Expense Category", "Amount"],
    ...data.expenseCategories.map((r) => [r.name, r.amount]),
    [],
    [
      "Cashier",
      "Orders",
      "Gross (including tax and rounding)",
      "Discount",
      "Net Sales",
      "Average Bill",
    ],
    ...data.cashiers.map((r) => [
      r.name,
      r.orders,
      r.gross,
      r.discount,
      r.sales,
      r.averageBill,
    ]),
    ...section(["Order type", "Bills", "Sales"], data.orderTypes, (r) => [r._id || "Not set", r.orders, r.sales]),
    ...section(["Table", "Earned", "Bills", "Orders", "Seconds to accept (average)", "Declined", "Cancelled by customer"], data.tables, (r) => [r.name, r.sales, r.bills, r.orders, r.acceptSeconds ?? "", r.declined, r.cancelled]),
    ...(data.salesExtras?.charges > 0 ? [[], ["Packing and delivery charges", data.salesExtras.charges]] : []),
    ...section(["Refunded / cancelled bill", "Status", "Reason", "Cashier", "Amount"], data.voids, (r) => [r.invoiceNumber, r.status, r.statusReason, r.cashierName, r.total]),
    ...section(
      ["Product profit", "Category", "Quantity with a cost", "Sales after discounts, before tax", "Cost", "Profit", "Margin %", "Quantity without a cost", "Sales without a cost"],
      data.productProfit,
      (r) => [r.name, r.categoryName, r.quantity - r.uncostedQuantity, r.sales, r.cost, r.profit, r.sales ? Number(((r.profit / r.sales) * 100).toFixed(1)) : "", r.uncostedQuantity, r.uncostedSales],
    ),
    ...section(["Product", "Size", "Quantity", "Sales"], data.variants, (r) => [r.product, r.variant, r.quantity, r.revenue]),
    ...section(["Add-on", "Quantity", "Sales"], data.addons, (r) => [r.name, r.quantity, r.revenue]),
    ...section(["Not sold in period", "Category"], data.unsold, (r) => [r.name, r.categoryName]),
    ...section(["Top customer", "Phone", "Bills", "Spent", "Last visit"], data.topCustomers, (r) => [r.name, r.phone, r.orders, r.sales, r.lastVisit]),
    ...section(["Expense payment", "Entries", "Amount"], data.expensePayments, (r) => [r._id, r.entries, r.amount]),
    ...section(["Item bought", "Times", "Last quantity", "Total spent"], data.purchasedItems, (r) => [r.name, r.times, r.lastQuantity, r.amount]),
    ...section(
      ["Cash register day", "Status", "Opening", "Cash sales", "Cash expenses", "Expected", "Counted", "Over / short", "Reason"],
      data.sessions,
      (r) => [r.businessDate, r.status, r.openingCash, r.cashSales, r.cashExpenses, r.expectedCash, r.actualCash, r.difference, r.differenceReason],
    ),
    [],
    [
      "Product, category and cashier groups are limited to 500 by the report API.",
    ],
  ];
  return (
    "\uFEFF" +
    entries
      .map((row) =>
        row
          .map((value) => {
            let text = String(value ?? "");
            if (typeof value === "string" && /^[\s]*[=+@\-\t\r]/.test(text))
              text = `'${text}`;
            return `"${text.replaceAll('"', '""')}"`;
          })
          .join(","),
      )
      .join("\r\n")
  );
}
