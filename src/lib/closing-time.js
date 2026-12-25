import { businessDate, shortDate } from "./dates.js";
import { clock12 } from "./happy-hour.js";

const INDIA = 330 * 60000, DAY = 86400000; // India has no daylight saving.

// When a register opened at `openedAt` should be closed: the first closing time
// after it was opened. A shop that closes at 1 am gets the next morning, and a
// day that was forgotten stays due.
export function closingDueAt(openedAt, time) {
  const opened = new Date(openedAt).getTime() + INDIA, [hours, minutes] = time.split(":").map(Number);
  const due = Math.floor(opened / DAY) * DAY + (hours * 60 + minutes) * 60000;
  return (due > opened ? due : due + DAY) - INDIA;
}

// The line under "Close the cash register", or nothing while it is too early.
export function closingNote({ dueAt, time, openedOn } = {}, now = Date.now()) {
  if (!dueAt || now < dueAt) return "";
  return businessDate(new Date(dueAt)) === businessDate(new Date(now)) ? `Closing time was ${clock12(time)}` : `Still open from ${shortDate(openedOn)}`;
}
