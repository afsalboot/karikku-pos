import { businessDate } from "./dates.js";

// Expected sales for the coming days, from the shop's own past days. A day is
// expected to look like the same weekday in recent weeks, mixed with how the
// shop has been doing lately; the fewer such weekdays there are, the more the
// recent average counts. Dates are "YYYY-MM-DD".
const DAY = 86400000;
export const HISTORY_DAYS = 56;
export const MIN_DAYS = 3;
const shift = (day, days) => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const apart = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

function average(pairs) {
  const weight = pairs.reduce((sum, [, w]) => sum + w, 0);
  return weight ? pairs.reduce((sum, [value, w]) => sum + value * w, 0) / weight : 0;
}

// `traded` are the days with sales before `target`; `values` may lack some.
export function expectedFor(target, traded, values) {
  const at = (day) => Number(values[day]) || 0;
  const recent = average(traded.filter((day) => apart(day, target) <= 28).map((day) => [at(day), 0.93 ** apart(day, target)]));
  const same = traded.filter((day) => apart(day, target) % 7 === 0);
  if (!same.length) return recent;
  const usual = average(same.map((day) => [at(day), 0.8 ** (apart(day, target) / 7)]));
  return (usual * same.length + recent * 2) / (same.length + 2);
}

// No sale on this weekday in the last four weeks, though the shop was trading.
function usuallyClosed(target, traded) {
  const past = [1, 2, 3, 4].map((weeks) => shift(target, -7 * weeks)).filter((day) => day >= traded[0] && day <= traded.at(-1));
  return past.length >= 3 && past.every((day) => !traded.includes(day));
}

// How far off this method was on recent days, using only what came before them.
function pastError(traded, sales) {
  const errors = traded.slice(-14).flatMap((day) => {
    const before = traded.filter((d) => d < day);
    return before.length >= MIN_DAYS ? [Math.abs(expectedFor(day, before, sales) - sales[day]) / sales[day]] : [];
  });
  return errors.length >= 3 ? errors.reduce((sum, e) => sum + e, 0) / errors.length : null;
}

// daily: [{ date, sales }]; products: [{ _id, name, days: { date: quantity } }]
export function salesForecast({ daily, products = [], today = businessDate(), days = 7 }) {
  const from = shift(today, -HISTORY_DAYS);
  const history = daily.filter((d) => d.date >= from && d.date < today && d.sales > 0);
  const sales = Object.fromEntries(history.map((d) => [d.date, d.sales]));
  const traded = Object.keys(sales).sort();
  if (traded.length < MIN_DAYS) return { ready: false, tradingDays: traded.length, needed: MIN_DAYS, days: [] };
  const error = pastError(traded, sales);
  const margin = Math.min(0.6, Math.max(0.1, error ?? 0.35));
  const tens = (value) => Math.round(value / 10) * 10;
  // A product counts from its first sale, so a new one is not dragged down by
  // the days before it was on the menu.
  const menu = products.map((product) => {
    const first = Object.keys(product.days).sort()[0];
    return { ...product, traded: traded.filter((day) => day >= first) };
  });
  return {
    ready: true,
    tradingDays: traded.length,
    accuracy: error === null ? null : Math.round(Math.max(0, 1 - error) * 100),
    days: Array.from({ length: days }, (_, i) => {
      const date = shift(today, i + 1);
      if (usuallyClosed(date, traded)) return { date, closed: true, expected: 0, low: 0, high: 0, products: [] };
      const expected = expectedFor(date, traded, sales);
      return {
        date,
        closed: false,
        expected: tens(expected),
        low: tens(expected * (1 - margin)),
        high: tens(expected * (1 + margin)),
        products: menu
          .map((p) => ({ _id: p._id, name: p.name, quantity: Math.round(expectedFor(date, p.traded, p.days)) }))
          .filter((p) => p.quantity > 0)
          .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)),
      };
    }),
  };
}
