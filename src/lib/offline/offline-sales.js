"use client";

import { api, isUnreachable } from "@/lib/client";
import { businessDate } from "@/lib/dates";
import { buildOfflineSale } from "@/lib/offline-sale";
import { offlineDb } from "./db";

// Bills taken without a connection wait here until the server has them. Each
// keeps the request ID of its checkout, so sending it twice, or after a payment
// whose reply was lost, can never bill twice.
//   pending: sent automatically   failed: refused by the server, needs a person
const COUNTER = "offline-bills";
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O: they read as 1 and 0
const SEND_TIMEOUT = 20000;

export const listOfflineSales = () => offlineDb.sales.orderBy("createdAt").toArray();
export const canSend = (entry, user) => entry.userId === String(user._id) || user.role === "ADMIN";

const deviceCode = () => [...crypto.getRandomValues(new Uint8Array(2))].map((n) => LETTERS[n % LETTERS.length]).join("");
const billOnly = ({ offline: _offline, pricedAt: _pricedAt, shownTotal: _shownTotal, ...bill }) => JSON.stringify(bill);
const sameBill = (a, b) => billOnly(a) === billOnly(JSON.parse(JSON.stringify(b)));

export async function saveOfflineSale({ input, shownTotal, settings, user }) {
  const sale = await offlineDb.transaction("rw", offlineDb.sales, offlineDb.syncMetadata, offlineDb.products, offlineDb.categories, async () => {
    const existing = await offlineDb.sales.get(input.requestId);
    if (existing && sameBill(existing.payload, input)) return existing.sale;
    const [products, categories, saved] = await Promise.all([offlineDb.products.toArray(), offlineDb.categories.toArray(), offlineDb.syncMetadata.get(COUNTER)]);
    const soldAt = new Date(), today = businessDate(soldAt);
    const counter = saved || { entityType: COUNTER, device: deviceCode(), bill: 0, day: today, token: 0 };
    const bill = counter.bill + 1, token = counter.day === today ? counter.token + 1 : 1;
    const built = buildOfflineSale({
      // A cart that changed after it was saved here is a different bill.
      input: existing ? { ...input, requestId: crypto.randomUUID() } : input,
      products, categories, settings, user, soldAt,
      number: `OFF-${counter.device}-${String(bill).padStart(4, "0")}`,
      token: settings.kitchen?.tokens ? `${counter.device}${token}` : null,
    });
    if (built.sale.total !== shownTotal) throw new Error("Menu prices changed. Go back to the cart, check the total and try again.");
    await offlineDb.syncMetadata.put({ ...counter, bill, day: today, token });
    await offlineDb.sales.add({
      localId: built.payload.requestId,
      userId: String(user._id),
      userName: user.name,
      syncStatus: "pending",
      createdAt: built.sale.createdAt,
      attempts: 0,
      nextAttemptAt: 0,
      error: "",
      ...built,
    });
    return built.sale;
  });
  // Ask the browser not to clear this storage when the device runs low.
  navigator.storage?.persist?.().catch(() => {});
  return sale;
}

const retryDelay = (attempts) => Math.min(300000, 5000 * 2 ** Math.min(attempts, 6));

async function sendAll(user, force) {
  let sent = 0;
  const waiting = (await listOfflineSales()).filter((entry) => entry.syncStatus === "pending" && canSend(entry, user));
  for (const entry of waiting) {
    if (!force && entry.nextAttemptAt > Date.now()) continue;
    try {
      const saved = await api("/sales", { method: "POST", body: entry.payload, signal: AbortSignal.timeout?.(SEND_TIMEOUT) });
      if (!saved?._id) throw new Error("The server's reply was not complete");
      await offlineDb.sales.delete(entry.localId);
      sent += 1;
    } catch (error) {
      // Only a refusal that will never change stops the retries. Everything
      // else waits and is tried again: a bill is never dropped.
      const refused = [400, 413, 422].includes(error.status) || (error.status === 409 && error.reason !== "DAY_CLOSED");
      const attempts = entry.attempts + 1;
      await offlineDb.sales.update(entry.localId, {
        syncStatus: refused ? "failed" : "pending",
        attempts,
        nextAttemptAt: Date.now() + retryDelay(attempts),
        error: isUnreachable(error) ? "" : error.message,
      });
      if (isUnreachable(error) || error.status === 401 || error.reason === "DAY_CLOSED") break;
    }
  }
  return sent;
}

let sending = null;
// `force` ignores the wait between tries: used when the connection returns and
// when someone presses Send now.
export async function sendOfflineSales(user, { force = false } = {}) {
  if (typeof navigator === "undefined" || !navigator.onLine) return 0;
  if (sending) {
    const sent = await sending;
    if (!force) return sent;
  }
  const run = () => sendAll(user, force);
  sending = (navigator.locks?.request
    ? navigator.locks.request("karikku-offline-sales", { ifAvailable: !force }, (lock) => (lock ? run() : 0))
    : run()
  ).finally(() => { sending = null; });
  return sending;
}

export const retryOfflineSale = (id) => offlineDb.sales.update(id, { syncStatus: "pending", nextAttemptAt: 0, error: "" });
export const removeOfflineSale = (id) => offlineDb.sales.delete(id);

// Tries to send what is waiting, then says how many bills are still here.
export async function settleOfflineSales(user) {
  try {
    if (!(await offlineDb.sales.count())) return 0;
    await sendOfflineSales(user, { force: true });
    return (await listOfflineSales()).filter((entry) => entry.syncStatus === "pending").length;
  } catch {
    return 0; // No local storage on this device, so nothing can be waiting in it.
  }
}
