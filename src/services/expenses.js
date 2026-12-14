import { sql, contains, defined } from "../lib/db.js";
import { requireUser, admin, fail } from "../lib/auth.js";
import { body, ok, pagination } from "../lib/http.js";
import { expenseSchema, id, payment } from "../lib/validation.js";
import { dateBounds } from "../lib/dates.js";
import { getSettings, transaction } from "./settings.js";

const expensePaymentMethods = ["Cash", "UPI", "Card", "Bank Transfer"];

export async function expenses(request, recordId) {
  const user = await requireUser();
  if (recordId) id.parse(recordId);
  if (user.role !== "ADMIN" && !(await getSettings()).allowCashierExpenses)
    fail(403, "Expense access is disabled");
  if (request.method === "GET") {
    const url = new URL(request.url);
    const { page, limit, skip } = pagination(url);
    const dates = dateBounds(url.searchParams.get("from"), url.searchParams.get("to"));
    const q = url.searchParams.get("q");
    const category = url.searchParams.get("category") ? id.parse(url.searchParams.get("category")) : null;
    const method = url.searchParams.get("payment") ? payment.parse(url.searchParams.get("payment")) : null;
    const createdBy =
      user.role !== "ADMIN"
        ? String(user._id)
        : url.searchParams.get("createdBy")
          ? id.parse(url.searchParams.get("createdBy"))
          : null;
    // The creator list ignores the creator filter itself.
    const base = sql`where deleted_at is null
      and expense_date >= ${dates.$gte} and expense_date < ${dates.$lt}
      ${q ? sql`and (description ilike ${contains(q)} or category_name ilike ${contains(q)} or exists (select 1 from jsonb_array_elements(coalesce(items, '[]'::jsonb)) i where i->>'name' ilike ${contains(q)}))` : sql``}
      ${category ? sql`and category_id = ${category}` : sql``}
      ${method ? sql`and payment_method = ${method}` : sql``}`;
    const where = sql`${base} ${createdBy ? sql`and created_by->>'userId' = ${createdBy}` : sql``}`;
    const [items, [{ total, amount }], categories, creators] = await Promise.all([
      sql`select * from pos.expenses ${where} order by expense_date desc, _id desc offset ${skip} limit ${limit}`,
      sql`select count(*) as total, coalesce(sum(amount), 0) as amount from pos.expenses ${where}`,
      sql`select category_name as _id, sum(amount) as amount, count(*) as transactions
          from pos.expenses ${where} group by category_name order by amount desc, category_name asc`,
      sql`select distinct on (created_by->>'userId') created_by->>'userId' as _id, created_by->>'name' as name
          from pos.expenses ${base} order by created_by->>'userId', created_at`,
    ]);
    creators.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    return ok({
      items,
      total,
      page,
      pages: Math.ceil(total / limit),
      amount,
      summary: {
        amount,
        transactions: total,
        average: total ? amount / total : 0,
        topCategory: categories[0] || null,
      },
      categories,
      creators,
    });
  }
  if (recordId) admin(user);
  const input =
    request.method === "DELETE"
      ? null
      : expenseSchema.parse(await body(request));
  const result = await transaction(async (tx, settings) => {
    if (user.role !== "ADMIN" && !settings.allowCashierExpenses)
      fail(403, "Expense creation is disabled");
    const [existing] = recordId
      ? await tx`select * from pos.expenses where _id = ${recordId} and deleted_at is null for update`
      : [];
    if (recordId && !existing) fail(404, "Expense not found");
    const [day] = existing
      ? await tx`select * from pos.day_sessions where _id = ${existing.daySessionId}`
      : await tx`select * from pos.day_sessions where status = 'OPEN'`;
    if (day?.status !== "OPEN")
      fail(409, "Expenses can only be changed in an open business day");
    if (request.method === "DELETE") {
      await tx`update pos.expenses set deleted_at = now(), deleted_by = ${String(user._id)} where _id = ${existing._id}`;
      return null;
    }
    if (input.expenseDate !== day.businessDate)
      fail(400, "Expense date must match the open business day");
    if (!expensePaymentMethods.includes(input.paymentMethod))
      fail(400, "Choose a valid expense payment method");
    const [category] = await tx`
      select * from pos.expense_categories where _id = ${input.categoryId} and active`;
    if (!category) fail(400, "Choose an active expense category");
    const value = defined({
      ...input,
      // An empty list is a single-amount expense; null also clears items on edit.
      items: input.items?.length ? input.items : null,
      categoryName: category.name,
      expenseDate: new Date(`${input.expenseDate}T12:00:00+05:30`),
      daySessionId: day._id,
    });
    if (existing) {
      const [saved] = await tx`update pos.expenses set ${tx(value)} where _id = ${existing._id} returning *`;
      return saved;
    }
    const [created] = await tx`insert into pos.expenses ${tx({
      ...value,
      createdBy: { userId: String(user._id), name: user.name },
    })} returning *`;
    return created;
  });
  return ok(
    result,
    request.method === "DELETE" ? "Expense deleted" : "Expense saved",
    recordId ? 200 : 201,
  );
}
