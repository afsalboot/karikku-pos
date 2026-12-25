// Sends what the counter is ringing up to the customer's screen. Only the
// newest state matters: one request at a time, and a failure never gets in the
// way of a sale. Uses fetch directly, because api() empties the app's caches
// after every write.
const WAIT = 200, RETRY = 5000;
let latest = null, sending = false, timer = 0;
// Remembers, for this tab, that an order is on the customer's screen.
const FLAG = "karikku:customer-display";
function remember(on) {
  try {
    if (on) sessionStorage.setItem(FLAG, "1");
    else sessionStorage.removeItem(FLAG);
  } catch {}
}

const PATH = "/api/customer-display", IDLE = { phase: "idle" };
const post = (state) => fetch(PATH, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(state) });

async function send() {
  if (sending || !latest) return;
  const state = latest;
  latest = null;
  sending = true;
  let retry = false;
  try {
    if (state.phase !== "idle") remember(true);
    const { ok, status } = await post(state);
    if (ok && state.phase === "idle") remember(false);
    retry = status >= 500;
  } catch {
    retry = true;
  }
  sending = false;
  if (retry) latest ||= state;
  if (latest) timer = setTimeout(send, retry ? RETRY : 0);
}

export function showCustomer(state) {
  latest = state;
  clearTimeout(timer);
  timer = setTimeout(send, WAIT);
}

// Going to another page of the app: after anything still being sent.
export const clearCustomer = () => showCustomer(IDLE);

// On any other page: a page that closes cannot be relied on to say so, so the
// next one empties the screen. If none opens, the server does after a while.
export function tidyCustomer() {
  try {
    if (sessionStorage.getItem(FLAG)) clearCustomer();
  } catch {}
}

export function counterState({ items, totals, paying, paid }) {
  if (!items.length) return paid || IDLE;
  const lines = paying?.lines || [
    totals?.discount.amount > 0 && { label: "Discount", amount: -totals.discount.amount },
    totals?.charge && { label: totals.charge.label, amount: totals.charge.amount },
    totals?.tax.enabled && { label: `GST (${totals.tax.rate}%)`, amount: totals.tax.amount },
  ].filter(Boolean);
  return {
    phase: paying ? "pay" : "cart",
    items: items.map((item) => ({
      name: item.name,
      detail: [item.variantName, ...(item.comboNames || []), ...(item.addonNames || []).map((name) => `+ ${name}`)].filter(Boolean).join(" · ").slice(0, 600),
      quantity: item.quantity,
      total: Math.round(item.unitTotal * 100 * item.quantity) / 100,
    })),
    lines,
    total: paying?.total ?? totals?.total ?? 0,
    ...(paying ? { method: paying.method } : {}),
  };
}
