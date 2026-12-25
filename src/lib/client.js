import { safeReturnPath } from "./navigation.js";
import { clearSavedPage } from "./offline/page-cache.js";
import { noteLost, noteReply } from "./connection.js";
const referenceCache = new Map();
const inFlightReferenceRequests = new Map();
const REFERENCE_CACHE_MS = 15000;
let cacheGeneration = 0;
// Catalog publication must not overwrite changes made during an in-flight read.
export const mutationVersion = () => cacheGeneration;
function invalidateReferences() {
  cacheGeneration++;
  referenceCache.clear();
  inFlightReferenceRequests.clear();
}

// Cancelling one subscriber must not cancel a shared request for other views.
function forSubscriber(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted)
    return Promise.reject(new DOMException("Aborted", "AbortError"));
  return new Promise((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener("abort", abort);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", abort, { once: true });
    promise
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

const isReferencePath = (path) =>
  [
    "/categories",
    "/expense-categories",
    "/settings",
    "/loyalty/settings",
  ].includes(path);

// The request may or may not have arrived; `isUnreachable` says to treat the
// server as out of reach rather than as having refused.
const unreachable = () => Object.assign(new Error("Unable to reach the server. Check your connection and try again."), { network: true });
export const isUnreachable = (error) => Boolean(error?.network) || [502, 503, 504].includes(error?.status);

// A weak connection can leave a request open for minutes. Reading gives up so
// the screen can try again; saving waits longer, and says it may have worked.
// Backups move whole files, so they take as long as they need.
const READ_TIMEOUT = 25000, SAVE_TIMEOUT = 60000;
const noAnswer = () => Object.assign(new Error("No answer from the server. It may already be saved, so check before you try again."), { network: true });

// The menu is asked for every minute and rarely changes. The server is told
// which copy is here and only sends a new one.
const copies = new Map();
const keepsCopy = (path) => path.startsWith("/products?view=pos");

// Set by logging out: a background check that is refused after that is not an
// expired session, and must not get in the way of the sign-in page.
let signedOut = false;

async function request(path, options) {
  const saving = (options.method || "GET").toUpperCase() !== "GET";
  const controller = new AbortController(), { signal } = options;
  const stop = () => controller.abort(signal.reason);
  if (signal?.aborted) stop();
  else signal?.addEventListener("abort", stop, { once: true });
  let timedOut = false;
  const timer = !path.startsWith("/backups") && setTimeout(() => { timedOut = true; controller.abort(new DOMException("Timed out", "TimeoutError")); }, saving ? SAVE_TIMEOUT : READ_TIMEOUT);
  // Stopped by the page itself, which says nothing about the connection.
  const left = (error) => error.name === "AbortError" && !timedOut;
  const lost = () => { noteLost(); return saving && timedOut ? noAnswer() : unreachable(); };
  const copy = copies.get(path), started = Date.now();
  let response, result;
  try {
    try {
      response = await fetch(`/api${path}`, {
        ...options,
        signal: controller.signal,
        headers: { "Content-Type": "application/json", ...(copy ? { "X-Known-Version": copy.version } : {}), ...options.headers },
        cache: "no-store",
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch (error) {
      if (left(error)) throw error;
      throw lost();
    }
    result = await response
      .json()
      .catch((error) => {
        if (left(error)) throw error;
        // A success cut off half way: never pass it on as an empty result.
        if (response.ok) throw lost();
        return { message: "The server returned an invalid response" };
      });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
  noteReply(Date.now() - started);
  if (response.ok && path === "/auth/logout") signedOut = true;
  if (response.ok && path === "/auth/login") signedOut = false;
  if (response.ok && keepsCopy(path)) {
    if (result.unchanged && copy) return copy.data;
    const version = response.headers?.get("X-Version");
    if (version) copies.set(path, { version, data: result.data });
  }
  if (!response.ok) {
    // A full navigation clears all in-memory cart and user state after session expiry.
    if (
      response.status === 401 &&
      !signedOut &&
      !["/auth/login", "/auth/logout"].includes(path)
    ) {
      invalidateReferences();
      clearSavedPage();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(
        `/login?reason=expired&next=${encodeURIComponent(safeReturnPath(window.location.pathname))}`,
      );
    }
    throw Object.assign(new Error(result.message || "Request failed"), { status: response.status, reason: result.reason });
  }
  return result.data;
}

export async function api(path, options = {}) {
  if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const method = (options.method || "GET").toUpperCase();
  // These small reference payloads change infrequently. Reuse them briefly so
  // navigating between screens does not wait on a slow connection again.
  const cacheable = method === "GET" && isReferencePath(path);
  if (!cacheable) {
    if (method !== "GET") invalidateReferences();
    try {
      return await request(path, options);
    } finally {
      if (method !== "GET") invalidateReferences();
    }
  }

  const cached = referenceCache.get(path);
  if (cached && Date.now() - cached.savedAt < REFERENCE_CACHE_MS)
    return forSubscriber(Promise.resolve(cached.data), options.signal);
  if (inFlightReferenceRequests.has(path))
    return forSubscriber(inFlightReferenceRequests.get(path), options.signal);

  const generation = cacheGeneration;
  const pending = request(path, { ...options, signal: undefined })
    .then((data) => {
      if (generation === cacheGeneration)
        referenceCache.set(path, { data, savedAt: Date.now() });
      return data;
    })
    .finally(() => {
      if (inFlightReferenceRequests.get(path) === pending)
        inFlightReferenceRequests.delete(path);
    });
  inFlightReferenceRequests.set(path, pending);
  return forSubscriber(pending, options.signal);
}
const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
});
const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});
export const formatCurrency = (value = 0) => currencyFormatter.format(value);
// Menu cards and cart lines (TabPOS): "₹80" for whole rupees, else "₹80.50".
export const formatPrice = (value = 0) =>
  Number.isInteger(Number(value))
    ? currencyFormatter.format(value).replace(/\.00$/, "")
    : currencyFormatter.format(value);
// Indian mobile numbers read as two groups: "98470 12345".
export const formatPhone = (value = "") => {
  const text = String(value || "").trim();
  return /^\d{10}$/.test(text) ? `${text.slice(0, 5)} ${text.slice(5)}` : text;
};
export const formatDate = (value) => dateFormatter.format(new Date(value));
