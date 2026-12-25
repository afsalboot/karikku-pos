import { cents, money } from "./calculations.js";

export const paidOn = (order) => money((order.payments || []).reduce((sum, payment) => sum + cents(payment.amount), 0));
export const balanceOf = (order) => money(cents(order.total) - cents(paidOn(order)));

const day = (value) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
// "Late", "Today", "Tomorrow" or the date (YYYY-MM-DD) the order is wanted.
export function dueGroup(order, now = new Date()) {
  const due = new Date(order.dueAt);
  if (due < now) return "Late";
  if (day(due) === day(now)) return "Today";
  if (day(due) === day(now.getTime() + 86400000)) return "Tomorrow";
  return day(due);
}
