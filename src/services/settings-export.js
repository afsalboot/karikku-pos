import { sql } from "../lib/db.js";
import { fail } from "../lib/auth.js";
export const csvCell = value => `"${String(value ?? "").replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
const specs = {
  sales: {
    fields: ["invoiceNumber", "createdAt", "status", "total", "paymentMethod", "customer.name", "cashier.name"],
    query: () => sql`select invoice_number, created_at, status, total, payment_method, customer, cashier from pos.sales order by created_at`,
  },
  expenses: {
    fields: ["expenseDate", "description", "amount", "paymentMethod", "note"],
    query: () => sql`select expense_date, description, amount, payment_method, note from pos.expenses where deleted_at is null order by expense_date`,
  },
  products: {
    fields: ["name", "basePrice", "active", "available"],
    query: () => sql`select name, base_price, active, available from pos.products order by name`,
  },
  customers: {
    fields: ["name", "phone", "dateOfBirth", "loyalty.walletBalance", "loyalty.stampCount"],
    query: () => sql`select name, phone, date_of_birth, loyalty from pos.customers order by created_at`,
  },
};
export async function exportSettingsData(kind) {
  if (!Object.hasOwn(specs, kind)) fail(400, "Choose sales, expenses, products or customers");
  const { fields, query } = specs[kind];
  const cursor = query().cursor(200)[Symbol.asyncIterator]();
  const encoder = new TextEncoder();
  const line = record => fields.map(path => {
    const value = path.split(".").reduce((obj, key) => obj?.[key], record);
    return csvCell(value instanceof Date ? value.toISOString() : value);
  }).join(",") + "\r\n";
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(encoder.encode("﻿" + fields.map(csvCell).join(",") + "\r\n")); },
    async pull(controller) {
      try {
        const { value: rows, done } = await cursor.next();
        if (done) { controller.close(); return; }
        controller.enqueue(encoder.encode(rows.map(line).join("")));
      } catch (error) { await cursor.return?.(); controller.error(error); }
    },
    cancel() { return cursor.return?.(); },
  });
  return new Response(stream, {headers:{"Content-Type":"text/csv; charset=utf-8","Content-Disposition":`attachment; filename="karikku-${kind}.csv"`,"Cache-Control":"no-store"}});
}
