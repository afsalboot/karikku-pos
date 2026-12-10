// Server-only SQL helpers that expand each sale into its payment allocations.
// `where` is a fragment over the sales alias `s`, e.g. sql`where s.status = 'COMPLETED'`.
export const salePaymentRows = (sql) =>
  sql`pos.sales s cross join lateral jsonb_to_recordset(s.payments) as p(method text, amount numeric)`;

// [{ _id: method, total, orders }] — the shape the clients already render.
export const paymentTotals = (sql, where) => sql`
  select p.method as _id, round(sum(p.amount), 2) as total, count(*) as orders
  from ${salePaymentRows(sql)} ${where}
  group by p.method order by p.method`;
