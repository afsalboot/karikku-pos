import { businessDate } from "../../lib/dates.js";
import { shiftDate } from "../dashboard/period.js";
export const statusLabel = (status) =>
  ({ COMPLETED: "Paid", CANCELLED: "Cancelled", REFUNDED: "Refunded" })[
    status
  ] || status;
export function salesRange(preset, today = businessDate()) {
  const month = `${today.slice(0, 7)}-01`;
  if (preset === "yesterday") {
    const day = shiftDate(today, -1);
    return { from: day, to: day };
  }
  if (preset === "7") return { from: shiftDate(today, -6), to: today };
  if (preset === "month") return { from: month, to: today };
  if (preset === "last-month") {
    const end = shiftDate(month, -1);
    return { from: `${end.slice(0, 7)}-01`, to: end };
  }
  return { from: today, to: today };
}
// Short day for table rows (TabSales): "Today", "Yesterday", "12 Dec", or
// "12 Dec 2025" outside this year. Days are counted in IST.
export function saleDay(value, now = new Date()) {
  const day = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);
  const date = new Date(value);
  const today = day(now);
  if (day(date) === today) return "Today";
  if (day(date) === day(new Date(now.getTime() - 86400000))) return "Yesterday";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    ...(day(date).slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  }).format(date);
}
export function saleDate(value, time = false) {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    ...(time
      ? { hour: "numeric", minute: "2-digit" }
      : { day: "numeric", month: "short", year: "numeric" }),
  }).format(new Date(value));
}
// "Today", "Yesterday", "5 days ago", then a short date: for last-visit
// labels on customers and expenses.
export function ago(value, now = new Date()) {
  if (!value) return "";
  const day = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);
  const days = Math.round((Date.parse(day(now)) - Date.parse(day(new Date(value)))) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return saleDay(value, now);
}
