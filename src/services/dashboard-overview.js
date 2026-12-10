import { sql } from "../lib/db.js";
import { cashSummary } from "./day-sessions.js";
import { paymentTotals } from "../lib/sale-payments-sql.js";

// Operational totals follow the actual session, not the dashboard date filter.
export async function dashboardClosing() {
  const [current] = await sql`select * from pos.day_sessions where status = 'OPEN'`;
  if (!current) {
    const [previous] = await sql`
      select * from pos.day_sessions where status = 'CLOSED'
      order by closed_at desc nulls last limit 1`;
    return previous || null;
  }
  const [cash, payments, [expenses]] = await Promise.all([
    cashSummary(current),
    paymentTotals(sql, sql`where s.day_session_id = ${current._id} and s.status = 'COMPLETED'`),
    sql`select coalesce(sum(amount), 0) as total from pos.expenses
        where day_session_id = ${current._id} and deleted_at is null`,
  ]);
  return {
    ...current,
    ...cash,
    payments,
    totalSales: payments.reduce((sum, item) => sum + item.total, 0),
    expenses: expenses?.total || 0,
  };
}
