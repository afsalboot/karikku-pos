import { createHash } from "node:crypto";
import { sql, defined } from "../lib/db.js";
import { requireUser, fail } from "../lib/auth.js";
import { can } from "../lib/permissions.js";
import { body, ok, pagination } from "../lib/http.js";
import { sessionSchema } from "../lib/validation.js";
import { businessDate } from "../lib/dates.js";
import { cents, money } from "../lib/calculations.js";
import { getSettings, transaction } from "./settings.js";
import { settingsWithDefaults } from "../lib/settings-config.js";
import { closingDueAt } from "../lib/closing-time.js";
import { paymentTotals, salePaymentRows } from "../lib/sale-payments-sql.js";
import { historyFilter, denominationTotal, movementCategories, differenceReasons, reconciliationState } from "../lib/day-closing.js";
import { loyaltyConfig } from "./loyalty.js";
import { notifyOwners } from "./push.js";
import { dailyLoyaltyUpkeep } from "./loyalty-upkeep.js";
function reviewToken(day) {
  return createHash("sha256").update(JSON.stringify([String(day._id), day.openingCash, day.cashSales, day.cashExpenses, day.cashRefunds, day.cashIn, day.cashOut, day.expectedCash, day.totalSales, [...day.paymentBreakdown].sort((a, b) => a._id.localeCompare(b._id)).map(p => [p._id, p.total, p.orders])])).digest("hex");
}

async function sessionPayments(day, tx = sql) {
  const paymentBreakdown = await paymentTotals(tx, tx`where s.day_session_id = ${day._id} and s.status = 'COMPLETED'`);
  return {
    paymentBreakdown: paymentBreakdown.map(({ _id, total }) => ({ _id, total })),
    totalSales: money(
      paymentBreakdown.reduce((sum, item) => sum + cents(item.total), 0),
    ),
  };
}
export async function cashSummary(day, tx = sql) {
  const [totals] = await tx`
    select
      (select coalesce(sum(amount), 0) from pos.cash_movements where day_session_id = ${day._id} and type = 'IN') as cash_in,
      (select coalesce(sum(amount), 0) from pos.cash_movements where day_session_id = ${day._id} and type = 'OUT') as cash_out,
      (select coalesce(sum(p.amount), 0) from ${salePaymentRows(tx)}
        where s.day_session_id = ${day._id} and s.status = 'COMPLETED' and p.method = 'Cash') as cash_sales,
      (select coalesce(sum(amount), 0) from pos.expenses
        where day_session_id = ${day._id} and deleted_at is null and payment_method = 'Cash') as cash_expenses,
      (select coalesce(sum(p.amount), 0) from ${salePaymentRows(tx)}
        where s.status_changed_session_id = ${day._id} and s.day_session_id <> ${day._id}
          and s.status in ('REFUNDED', 'CANCELLED') and p.method = 'Cash') as cash_refunds`;
  // Items returned today from an earlier day's bill: that day's sales already
  // hold the smaller amount, but the cash left today's drawer.
  const [returned] = await tx`
    select coalesce(sum((p->>'amount')::numeric), 0) as cash
    from pos.sales s cross join lateral jsonb_array_elements(s.refunds) r cross join lateral jsonb_array_elements(r->'payments') p
    where s.refunds is not null and s.day_session_id <> ${day._id}
      and r->>'daySessionId' = ${day._id} and p->>'method' = 'Cash'`;
  const cashIn = money(cents(totals.cashIn)),
    cashOut = money(cents(totals.cashOut)),
    cashSales = money(cents(totals.cashSales)),
    cashExpenses = money(cents(totals.cashExpenses)),
    cashRefunds = money(cents(totals.cashRefunds) + cents(returned.cash));
  return {
    cashSales,
    cashExpenses,
    cashRefunds,
    cashIn,
    cashOut,
    expectedCash: money(
      cents(day.openingCash) +
        cents(cashIn) - cents(cashOut) +
        cents(cashSales) -
        cents(cashExpenses) -
        cents(cashRefunds),
    ),
  };
}

// Translate the closed-session history filter into SQL.
function historyWhere(filter) {
  const like = (value) => `%${value.replace(/[\\%_]/g, "\\$&")}%`;
  return sql`where status = 'CLOSED'
    ${filter.from ? sql`and business_date >= ${filter.from}` : sql``}
    ${filter.to ? sql`and business_date <= ${filter.to}` : sql``}
    ${filter.balance === "balanced" ? sql`and difference = 0 and expected_cash >= 0` : sql``}
    ${filter.balance === "short" ? sql`and difference < 0 and expected_cash >= 0` : sql``}
    ${filter.balance === "over" ? sql`and difference > 0 and expected_cash >= 0` : sql``}
    ${filter.balance === "review" ? sql`and expected_cash < 0` : sql``}
    ${filter.search ? sql`and (
      opened_by->>'name' ilike ${like(filter.search)} or closed_by->>'name' ilike ${like(filter.search)}
      or closing_note ilike ${like(filter.search)} or difference_reason ilike ${like(filter.search)}
      or difference_description ilike ${like(filter.search)} or session_code ilike ${like(filter.search)}
    )` : sql``}`;
}

const movementsFor = (dayId, tx = sql) =>
  tx`select * from pos.cash_movements where day_session_id = ${dayId} order by created_at`;
const latestClosed = (tx = sql) =>
  tx`select * from pos.day_sessions where status = 'CLOSED' order by closed_at desc nulls last limit 1`;

export async function daySessions(request) {
  const user = await requireUser();
  if (!can(user, "day-closing")) fail(403, "Your role cannot open or close the cash register");
  if (request.method === "GET") {
    const url = new URL(request.url);
    // Asked by every staff screen, all day: when to remind, and nothing heavier.
    if (url.searchParams.get("view") === "closing") {
      const [settings, [day]] = await Promise.all([getSettings(), sql`select business_date, opened_at from pos.day_sessions where status = 'OPEN'`]);
      const { remind, time } = settingsWithDefaults(settings).closing;
      return ok({ now: Date.now(), ...(remind && day ? { time, openedOn: day.businessDate, dueAt: closingDueAt(day.openedAt, time) } : {}) });
    }
    const detailId = url.searchParams.get("sessionId");
    if (detailId) {
      if (!/^[a-f0-9]{24}$/i.test(detailId)) fail(400, "Invalid session identifier");
      const [day] = await sql`select * from pos.day_sessions where _id = ${detailId}`;
      if (!day) fail(404, "Session not found");
      return ok({ ...day, movements: await movementsFor(day._id) });
    }
    const { page, limit, skip } = pagination(url);
    let filter;
    try {
      filter = historyFilter(url.searchParams);
    } catch (error) {
      fail(400, error.message);
    }
    const where = historyWhere(filter);
    const [[current], items, [{ total }], [previous], [unpaid]] = await Promise.all([
      sql`select * from pos.day_sessions where status = 'OPEN'`,
      sql`select * from pos.day_sessions ${where} order by opened_at desc offset ${skip} limit ${limit}`,
      sql`select count(*) as total from pos.day_sessions ${where}`,
      latestClosed(),
      sql`select count(*) as orders, coalesce(sum(total), 0) as total from pos.counter_orders where status = 'OPEN'`,
    ]);
    const paymentBreakdown = current
      ? await paymentTotals(sql, sql`where s.day_session_id = ${current._id} and s.status = 'COMPLETED'`)
      : [];
    const active = current ? { ...current, ...(await cashSummary(current)), payments: paymentBreakdown, ...(await sessionPayments(current)), movements: await movementsFor(current._id) } : null;
    if (active) {
      active.reviewToken = reviewToken(active);
      active.reconciliationState = active.expectedCash < 0 ? "NEEDS_REVIEW" : "PENDING_COUNT";
    }
    return ok({
      unpaid,
      previous: previous || null,
      current: active,
      items,
      total,
      page,
      pages: Math.ceil(total / limit),
    });
  }
  const input = sessionSchema.parse(await body(request));
  const result = await transaction(async (tx, settings) => {
    const [current] = await tx`select * from pos.day_sessions where status = 'OPEN' for update`;
    if (input.action === "open") {
      if (current) fail(409, "A business day is already open");
      const [previous] = await latestClosed(tx);
      const hasFloat = Number.isFinite(previous?.closingFloat);
      const adjusted = hasFloat && cents(input.openingCash) !== cents(previous.closingFloat);
      if (adjusted && !input.openingAdjustmentReason) fail(400, "Explain why opening cash differs from the previous closing float");
      const date = businessDate();
      const [{ count, latest }] = await tx`
        select count(*) as count, coalesce(max(session_number), 0) as latest
        from pos.day_sessions where business_date = ${date}`;
      const sessionNumber = Math.max(count, latest) + 1;
      const [created] = await tx`insert into pos.day_sessions ${tx({
        businessDate: date,
        sessionNumber,
        sessionCode: `${date.replaceAll("-", "")}-${String(sessionNumber).padStart(2, "0")}`,
        openingSource: adjusted ? "ADJUSTED" : hasFloat ? "PREVIOUS_FLOAT" : "MANUAL",
        openingAdjustmentReason: input.openingAdjustmentReason || "",
        openingCash: input.openingCash,
        openedBy: { userId: String(user._id), name: user.name },
        openedAt: new Date(),
      })} returning *`;
      await dailyLoyaltyUpkeep(tx, loyaltyConfig(settings), user);
      return created;
    }
    if (!current || String(current._id) !== input.sessionId)
      fail(409, "This business day is no longer open");
    if (input.action === "movement") {
      if (!movementCategories[input.type].includes(input.category)) fail(400, "Choose a valid cash movement category");
      const [duplicate] = await tx`select * from pos.cash_movements where request_id = ${input.requestId}`;
      if (duplicate) {
        if (String(duplicate.daySessionId) !== input.sessionId || duplicate.type !== input.type || cents(duplicate.amount) !== cents(input.amount) || duplicate.category !== input.category || duplicate.note !== input.note || String(duplicate.createdBy.userId) !== String(user._id)) fail(409, "This request was already used for a different movement");
        return duplicate;
      }
      const { action: _action, sessionId: _sessionId, ...movement } = input;
      const [created] = await tx`insert into pos.cash_movements ${tx(defined({
        ...movement,
        daySessionId: current._id,
        createdBy: { userId: String(user._id), name: user.name },
      }))} returning *`;
      return created;
    }
    const totals = await cashSummary(current, tx);
    const payments = await sessionPayments(current, tx);
    if (input.reviewToken && input.reviewToken !== reviewToken({ ...current, ...totals, ...payments })) fail(409, "Drawer totals changed. Refresh the session and review the cash count before closing.");
    if (![current.openingCash, ...Object.values(totals)].every(Number.isFinite))
      fail(400, "Session cash data is invalid. Review the session before closing.");
    if (
      input.expectedCash !== undefined &&
      cents(input.expectedCash) !== cents(totals.expectedCash)
    )
      fail(
        409,
        "Drawer totals changed. Refresh the session and review the cash count before closing.",
      );
    if (totals.expectedCash < 0) fail(409, "Invalid drawer balance — review required. Correct cash records or record missing cash in before closing.");
    if (input.cashRemovedAtClosing > input.actualCash) fail(400, "Cash removed cannot exceed actual counted cash");
    const closingFloat = money(cents(input.actualCash) - cents(input.cashRemovedAtClosing));
    if (input.closingFloat !== undefined && cents(input.closingFloat) !== cents(closingFloat)) fail(400, "Closing float must equal actual cash minus cash removed");
    if (input.denominationBreakdown && cents(denominationTotal(input.denominationBreakdown)) !== cents(input.actualCash)) fail(400, "Denomination count must equal actual counted cash");
    if (input.denominationCount !== undefined && cents(input.denominationCount) !== cents(input.actualCash)) fail(400, "Denomination total must equal actual counted cash");
    const difference = money(
      cents(input.actualCash) - cents(totals.expectedCash),
    );
    if (difference !== 0 && !input.differenceReason)
      fail(400, "Choose a reason for the cash difference");
    if (difference !== 0 && !differenceReasons.includes(input.differenceReason)) fail(400, "Choose a valid difference reason; record drawer movements separately");
    if (difference !== 0 && input.differenceReason === "Other" && !input.differenceDescription) fail(400, "Describe the cash difference");
    const [closed] = await tx`update pos.day_sessions set ${tx(defined({
      ...totals,
      ...payments,
      actualCash: input.actualCash,
      difference,
      reconciliationState: reconciliationState({ ...totals, difference }),
      differenceDescription: difference ? input.differenceDescription || "" : "",
      cashRemovedAtClosing: input.cashRemovedAtClosing,
      closingFloat,
      denominationBreakdown: input.denominationBreakdown,
      differenceReason: input.differenceReason || "",
      closingNote: input.closingNote || "",
      denominationCount: input.denominationBreakdown ? denominationTotal(input.denominationBreakdown) : input.denominationCount,
      status: "CLOSED",
      closedBy: { userId: String(user._id), name: user.name },
      closedAt: new Date(),
    }))} where _id = ${current._id} returning *`;
    return closed;
  });
  if (input.action === "close" && result.difference)
    notifyOwners("cash", {
      title: `Cash ${result.difference < 0 ? "short" : "over"} by ₹${Math.abs(result.difference)}`,
      text: `${[result.differenceDescription || result.differenceReason, `Counted ₹${result.actualCash}, expected ₹${result.expectedCash}`, user.name].filter(Boolean).join(" · ").slice(0, 300)}`,
      path: "/day-closing", tag: result._id, by: user._id,
    });
  return ok(
    result,
    input.action === "open" ? "Business day opened" : input.action === "movement" ? "Cash movement recorded" : "Business day closed",
  );
}
