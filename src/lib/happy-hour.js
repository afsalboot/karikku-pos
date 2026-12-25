import { businessDate } from "./dates.js";

// Lower prices at set times. A rule runs on chosen weekdays (1 Monday to 7
// Sunday) between two shop times; one that ends at or before its start runs
// past midnight and belongs to the day it began.
const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

export function runningHappyHours(config, at = new Date()) {
  if (!config?.enabled) return [];
  const shop = new Date(at.getTime() + 330 * 60000); // India has no daylight saving.
  const now = shop.getUTCHours() * 60 + shop.getUTCMinutes(), day = shop.getUTCDay() || 7, yesterday = day === 1 ? 7 : day - 1;
  return (config.rules || []).filter((rule) => {
    const from = minutes(rule.from), to = minutes(rule.to);
    if (from < to) return rule.days.includes(day) && now >= from && now < to;
    return (rule.days.includes(day) && now >= from) || (rule.days.includes(yesterday) && now < to);
  });
}

// What prices depend on besides the menu. A cart is priced again when it changes.
export const priceMoment = (config, at = new Date()) => ({ today: businessDate(at), happy: runningHappyHours(config, at) });

// The time a cart was priced at, as sent by the counter: honoured when it is
// recent, so paying a minute after happy hour ends still costs what was shown.
const HONOUR_MINUTES = 30, CLOCK_MINUTES = 10;
export function pricedTime(value, now = Date.now()) {
  const at = value ? Date.parse(value) : NaN;
  return new Date(at > now - HONOUR_MINUTES * 60000 && at < now + CLOCK_MINUTES * 60000 ? at : now);
}

export const clock12 = (time) => {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};
