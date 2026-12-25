"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Ban, Check, CheckCircle2, ConciergeBell, CookingPot, HandPlatter, LoaderCircle, Minus, Plus, ReceiptText, Search, Send, ShoppingBag, Store, Trash2, Wallet, XCircle } from "lucide-react";
import Modal from "@/components/modal";
import ConfigureProduct from "@/components/pos/configure-product";
import ProductImage from "@/components/pos/product-image";
import { Lost } from "@/components/screens/screen-bits";
import { alert, btn, control, cx, label, modalBody, modalFooter, pill, textarea } from "@/components/ui/kit";
import Select from "@/components/ui/select";
import { useLive } from "@/hooks/useLive";
import { cents, money, productOffer } from "@/lib/calculations";
import { api, formatPrice } from "@/lib/client";
import { comboLine } from "@/lib/combos";
import { lineOf, orderStage } from "@/lib/table-orders";

const HOUR = 3600000;
// Storage can be blocked on a customer's phone; the page still works without.
const read = (store, key) => { try { return JSON.parse(window[store].getItem(key)); } catch { return null; } };
const write = (store, key, value) => { try { window[store].setItem(key, JSON.stringify(value)); } catch {} };
const guestKey = "karikku:table-guest";
const savedGuest = () => { const saved = read("localStorage", guestKey); return saved?.id && saved.at > Date.now() - 12 * HOUR ? saved.id : ""; };
const sameLine = (a, b) => a.productId === b.productId && (a.variantId || "") === (b.variantId || "") && a.note === b.note && a.addonIds.join() === b.addonIds.join();

export function addRow(rows, product, variant, addons, quantity) {
  const row = { productId: product._id, ...(variant ? { variantId: variant._id } : {}), addonIds: addons.map((addon) => addon._id), quantity, note: "" };
  const at = rows.findIndex((other) => sameLine(other, row));
  return at < 0 ? [...rows, row] : rows.map((other, i) => (i === at ? { ...other, quantity: Math.min(99, other.quantity + quantity) } : other));
}

export default function TableMenu({ code }) {
  const live = useLive(`/table/${encodeURIComponent(code)}`, { fast: 120000, slow: 300000 });
  if (live.data) return <Menu code={code} menu={live.data} lost={Boolean(live.error)} refresh={live.refresh} />;
  return (
    <main className="grid min-h-dvh flex-1 place-items-center bg-bg p-6 text-center">
      {live.error ? (
        <div className="flex max-w-sm flex-col items-center gap-3" role="alert">
          <span className="grid size-16 place-items-center rounded-2xl bg-surface-3 text-fg-2" aria-hidden="true"><Store size={30} /></span>
          <h1 className="font-display text-[24px] font-semibold">The menu could not open</h1>
          <p className="text-[15px] text-fg-2">{live.error}</p>
          <button type="button" className={btn("primary", "lg")} onClick={live.refresh}>Try again</button>
        </div>
      ) : <p role="status" className="flex items-center gap-2.5 text-[15px] text-fg-2"><LoaderCircle size={20} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />Opening the menu…</p>}
    </main>
  );
}

function Menu({ code, menu, lost, refresh }) {
  const cartKey = `karikku:table-cart:${code}`;
  const [cart, setCart] = useState(() => read("sessionStorage", cartKey) || []);
  const [guest, setGuest] = useState(savedGuest);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [choosing, setChoosing] = useState(null);
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  // This phone's orders, and whether staff were already called.
  const mine = useLive(guest ? `/table/${encodeURIComponent(code)}?guest=${guest}` : null, { fast: 6000, slow: 20000 });
  const keepGuest = (id) => { write("localStorage", guestKey, { id, at: Date.now() }); setGuest(id); };
  // Kept here, so closing the order and opening it again after a lost reply
  // sends the same order, not a second one.
  const [words, setWords] = useState(() => ({ name: read("localStorage", "karikku:table-name") || "", note: "" }));
  const attemptRef = useRef(null);
  useEffect(() => write("sessionStorage", cartKey, cart), [cartKey, cart]);

  const canOrder = menu.ordering && menu.open;
  const lines = cart.map((row) => ({ row, ...lineOf(row, menu.products, menu) }));
  const count = cart.reduce((sum, row) => sum + row.quantity, 0);
  const total = money(lines.reduce((sum, line) => sum + cents(line.total || 0), 0));
  const countOf = (id) => cart.reduce((sum, row) => sum + (row.productId === id ? row.quantity : 0), 0);
  function add(product, variant, addons = [], quantity = 1) {
    setSent(false);
    setCart((now) => addRow(now, product, variant, addons, quantity));
    setChoosing(null);
  }
  const change = (at, next) => setCart((now) => now.flatMap((row, i) => (i !== at ? [row] : next.quantity === 0 ? [] : [{ ...row, ...next }])));
  // The last line of this product: its − on the menu takes that one off.
  const takeOne = (id) => { const at = cart.findLastIndex((row) => row.productId === id); if (at >= 0) change(at, { quantity: cart[at].quantity - 1 }); };

  const text = query.trim().toLowerCase();
  const shown = menu.products.filter((product) => (!category || (category === "special" ? product.special : product.categoryId._id === category)) && (!text || `${product.name} ${product.categoryId.name}`.toLowerCase().includes(text)));
  const groups = menu.categories.map((one) => [one.name, shown.filter((product) => product.categoryId._id === one._id)]).filter(([, items]) => items.length);
  const chips = [{ _id: "", name: "All" }, ...(menu.products.some((product) => product.special) ? [{ _id: "special", name: "Special" }] : []), ...menu.categories];

  return (
    <main className="table-menu min-h-dvh flex-1 bg-bg pb-[calc(110px+env(safe-area-inset-bottom))]">
      <header className="bg-rail text-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3.5 px-4 pb-4 pt-[calc(16px+env(safe-area-inset-top))]">
          <Image src="/logo.png" alt="" width={96} height={96} className="size-13 shrink-0 rounded-full bg-rail-2 object-contain" priority />
          <div className="min-w-0 flex-1">
            <h1 className="line-clamp-2 font-display text-[19px] font-semibold leading-tight">{menu.shop}</h1>
            <p className="text-[13px] text-rail-fg">{!menu.ordering ? "Menu" : menu.payFirst ? "Order here, then pay at the counter" : "Pay at the counter"}</p>
          </div>
          <strong className="table-name max-w-[45%] shrink-0 truncate rounded-full bg-accent px-4 py-2 font-display text-[17px] font-bold leading-none text-on-accent">{menu.table}</strong>
        </div>
      </header>
      <div className="mx-auto flex max-w-3xl flex-col gap-3.5 px-4 pt-4">
        <Lost show={lost} className="self-start" />
        {!canOrder && <p className={alert("warning")} role="status">{menu.ordering ? "We are not taking orders right now. Please ask our staff." : "Please order at the counter."}</p>}
        {menu.calls && menu.open && <Calls code={code} guest={guest} keepGuest={keepGuest} mine={mine} />}
        {guest && <MyOrders code={code} guest={guest} mine={mine} sent={sent} />}
      </div>
      <div className="sticky top-0 z-10 mt-2 bg-bg/95 pt-[max(8px,env(safe-area-inset-top))] backdrop-blur-sm">
        <div className="mx-auto max-w-3xl px-4">
          <div className="relative">
            <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-2" aria-hidden="true" />
            <input type="search" className={cx(control, "pl-11")} aria-label="Search the menu" placeholder="Search the menu" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-2.5 [scrollbar-width:none]" role="group" aria-label="Categories">
            {chips.map((chip) => <button key={chip._id} type="button" className={cx(pill, "shrink-0")} aria-pressed={category === chip._id} onClick={() => setCategory(chip._id)}>{chip.name}</button>)}
          </div>
        </div>
      </div>
      <div className="mx-auto flex max-w-3xl flex-col gap-5 px-4 pt-1">
        {groups.map(([name, items]) => (
          <section key={name} aria-label={name}>
            <h2 className="pb-2 font-display text-[18px] font-semibold">{name}</h2>
            <ul className="m-0 list-none divide-y divide-line-soft overflow-hidden rounded-card border border-line bg-surface p-0">
              {items.map((product) => <Product key={product._id} product={product} menu={menu} count={countOf(product._id)} canOrder={canOrder} onAdd={() => (product.variantsEnabled || (product.addonsEnabled && product.addons.length) ? setChoosing(product) : add(product))} onLess={() => takeOne(product._id)} />)}
            </ul>
          </section>
        ))}
        {!groups.length && <p className="py-10 text-center text-[15px] text-fg-2">{text ? `Nothing on the menu matches “${query.trim()}”.` : "Nothing here right now."}</p>}
      </div>
      {count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 px-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
          <button type="button" className="table-cart mx-auto flex min-h-15 w-full max-w-3xl items-center gap-3 rounded-card bg-brand px-4 text-on-brand shadow-cart active:scale-[.98]" aria-haspopup="dialog" onClick={() => { refresh(); setOpen(true); }}>
            <span className="grid h-7.5 min-w-7.5 place-items-center rounded-full bg-accent px-2 text-[14px] font-bold text-on-accent">{count}</span>
            <span className="flex-1 text-left text-[16px] font-semibold">View your order</span>
            <span className="font-display text-[19px] font-bold tabular-nums">{formatPrice(total)}</span>
          </button>
        </div>
      )}
      {choosing && <ConfigureProduct product={choosing} moment={menu} onClose={() => setChoosing(null)} onAdd={(variant, addons, quantity) => add(choosing, variant, addons, quantity)} />}
      {open && (
        <Cart code={code} menu={menu} lines={lines} total={total} canOrder={canOrder} guest={guest} words={words} setWords={setWords} attemptRef={attemptRef} change={change} refresh={refresh} onClose={() => setOpen(false)} onSent={(id) => {
          keepGuest(id);
          setCart([]);
          setWords((now) => ({ ...now, note: "" }));
          attemptRef.current = null;
          setOpen(false);
          setSent(true);
          window.scrollTo({ top: 0 });
        }} />
      )}
    </main>
  );
}

function Product({ product, menu, count, canOrder, onAdd, onLess }) {
  const soldOut = product.available === false;
  const list = product.variantsEnabled ? Math.min(...product.variants.map((variant) => variant.price)) : product.basePrice;
  const offer = productOffer(product, cents(list), menu.today, menu.happy);
  const price = money(cents(list) - (offer?.cents || 0));
  const about = product.comboItems?.length ? product.comboItems.map(comboLine).join(" + ") : product.variantsEnabled ? product.variants.map((variant) => variant.name).join(", ") : "";
  const step = "grid size-11 place-items-center text-brand-ink";
  return (
    <li className={cx("table-product flex items-center gap-3.5 p-3", soldOut && "opacity-65")}>
      <div className={cx("relative size-20 shrink-0 overflow-hidden rounded-[14px] bg-surface-3", soldOut && "grayscale")}><ProductImage src={product.imageUrl} size={26} fit="cover" tint={product.name} /></div>
      <div className="min-w-0 flex-1">
        <strong className="block text-[15.5px] font-semibold leading-snug wrap-anywhere">{product.name}</strong>
        {product.labels?.length > 0 && <p className="product-labels my-1 flex flex-wrap gap-1">{product.labels.map((text) => <span key={text} className="rounded-full bg-brand-soft px-2 py-0.5 text-[11.5px] font-semibold text-brand-ink">{text}</span>)}</p>}
        {about && <p className="line-clamp-2 text-[13px] text-fg-2">{about}</p>}
        <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5 font-display text-[16px] font-semibold tabular-nums">
          {product.variantsEnabled && product.variants.length > 1 && <small className="font-sans text-[12px] font-medium text-fg-2">from</small>}
          {price < list && <s className="font-sans text-[12.5px] font-medium text-fg-3">{formatPrice(list)}</s>}
          {formatPrice(price)}
        </p>
      </div>
      {soldOut ? <span className="shrink-0 text-[13px] font-semibold text-fg-2">Sold out</span> : canOrder && (count ? (
        <span className="flex shrink-0 items-center rounded-control bg-brand-soft">
          <button type="button" className={step} aria-label={`One fewer ${product.name}`} onClick={onLess}><Minus size={17} /></button>
          <output className="min-w-6 text-center text-[16px] font-bold tabular-nums text-brand-ink">{count}</output>
          <button type="button" className={step} aria-label={`One more ${product.name}`} onClick={onAdd}><Plus size={17} /></button>
        </span>
      ) : <button type="button" className={cx(btn("soft"), "shrink-0")} aria-label={`Add ${product.name}`} onClick={onAdd}><Plus size={17} aria-hidden="true" />Add</button>)}
    </li>
  );
}

// `book`: on the shop's tablet, where the customer also says which table.
export function Cart({ code, book = false, menu, lines, total, canOrder, guest, words, setWords, attemptRef, change, refresh, onClose, onSent }) {
  const { name, note, table = "" } = words, atCounter = book && (!menu.tables.length || table === "counter");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const gone = lines.some((line) => !line.product);
  async function send(event) {
    event.preventDefault();
    if (pending || gone || !canOrder || !lines.length) return;
    const body = { name: name.trim(), note: note.trim(), shownTotal: total, items: lines.map((line) => line.row), ...(book ? { table: atCounter ? "" : table } : {}) };
    // The same order sent again after a lost reply is taken once.
    const key = JSON.stringify(body);
    if (attemptRef.current?.key !== key) attemptRef.current = { key, requestId: crypto.randomUUID(), guest: guest || crypto.randomUUID() };
    const { requestId, guest: from } = attemptRef.current;
    setPending(true);
    setError("");
    try {
      await api(book ? "/menu-book" : `/table/${encodeURIComponent(code)}`, { method: "POST", signal: AbortSignal.timeout?.(20000), body: { ...body, requestId, guest: from } });
      if (!book) write("localStorage", "karikku:table-name", body.name);
      onSent(from);
    } catch (problem) {
      setError(problem.message);
      setPending(false);
      if (!problem.network) refresh();
    }
  }
  return (
    <Modal title="Your order" description={menu.table} closable={!pending} onClose={onClose}>
      <form id="table-order" onSubmit={send}>
        <fieldset disabled={pending} className={cx(modalBody, "m-0 min-w-0 border-0")}>
          {!lines.length && <p className="py-6 text-center text-[15px] text-fg-2">Nothing here yet. Add something from the menu.</p>}
          {lines.length > 0 && (
            <ul className="m-0 flex list-none flex-col divide-y divide-line-soft rounded-card border border-line p-0">
              {lines.map((line, i) => <CartLine key={i} line={line} notes={menu.notes} onChange={(next) => change(i, next)} />)}
            </ul>
          )}
          {book && menu.tables.length > 0 && (
            <label className={label}>Where are you sitting?<Select required value={table} onChange={(event) => setWords({ ...words, table: event.target.value })}>
              <option value="">Choose your table</option>
              {menu.tables.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}
              <option value="counter">No table, I will collect at the counter</option>
            </Select></label>
          )}
          <label className={label}>{atCounter ? "Your name, so we can call you" : "Your name (optional)"}<input className={control} maxLength={60} required={atCounter} autoComplete={book ? "off" : "given-name"} value={name} onChange={(event) => setWords({ ...words, name: event.target.value })} /></label>
          <label className={label}>Message to the shop (optional)<textarea className={textarea} maxLength={200} placeholder="Less sugar, no ice…" value={note} onChange={(event) => setWords({ ...words, note: event.target.value })} /></label>
          <div className="flex flex-col gap-1">
            <p className="flex justify-between text-[18px] font-bold"><span>Total</span><span className="tabular-nums">{formatPrice(total)}</span></p>
            <p className="text-[13px] text-fg-2">{menu.gst ? "GST is added on the bill. " : ""}{menu.payFirst ? "You pay at the counter before it is served." : "You pay at the counter."}</p>
          </div>
          {gone && <p className={alert("warning")} role="alert">Something in your order is sold out. Take it off to send the rest.</p>}
          {!canOrder && <p className={alert("warning")} role="alert">We are not taking orders right now. Please ask our staff.</p>}
          {error && <p className={alert("danger")} role="alert">{error}</p>}
        </fieldset>
      </form>
      <footer className={cx(modalFooter, "flex-nowrap")}>
        <button type="button" className={btn("secondary")} disabled={pending} onClick={onClose}>Add more</button>
        <button type="submit" form="table-order" className={cx(btn("primary"), "min-w-0 flex-1")} disabled={pending || gone || !canOrder || !lines.length}>
          {pending ? <LoaderCircle size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Send size={17} aria-hidden="true" />}{pending ? "Sending…" : "Send order"}
        </button>
      </footer>
    </Modal>
  );
}
function CartLine({ line, notes, onChange }) {
  const { row, product, variant, addons, total } = line;
  const [noting, setNoting] = useState(Boolean(row.note));
  if (!product)
    return (
      <li className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-[14.5px]">
        <span className="text-fg-2">An item that is no longer available</span>
        <button type="button" className={btn("dangerText")} onClick={() => onChange({ quantity: 0 })}><Trash2 size={16} aria-hidden="true" />Take off</button>
      </li>
    );
  const step = "grid size-11 place-items-center text-fg hover:enabled:bg-surface-3 disabled:text-disabled";
  return (
    <li className="table-cart-line flex flex-col gap-2 px-3.5 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1 wrap-anywhere">
          <strong className="block text-[15px] font-semibold">{product.name}{variant && ` (${variant.name})`}</strong>
          {addons.map((addon) => <span key={addon._id} className="block text-[13px] text-fg-2">+ {addon.name}</span>)}
          <span className="text-[14px] font-semibold tabular-nums">{formatPrice(total)}</span>
        </div>
        <span className="flex shrink-0 items-center overflow-hidden rounded-control border border-line">
          <button type="button" className={step} aria-label={`One fewer ${product.name}`} onClick={() => onChange({ quantity: row.quantity - 1 })}>{row.quantity > 1 ? <Minus size={16} /> : <Trash2 size={16} />}</button>
          <output className="w-8 text-center text-[16px] font-semibold tabular-nums">{row.quantity}</output>
          <button type="button" className={step} aria-label={`One more ${product.name}`} disabled={row.quantity >= 99} onClick={() => onChange({ quantity: row.quantity + 1 })}><Plus size={16} /></button>
        </span>
      </div>
      {notes && (noting
        ? <input className={control} aria-label={`Note for ${product.name}`} placeholder="Note for this item" maxLength={200} value={row.note} onChange={(event) => onChange({ note: event.target.value })} />
        : <button type="button" className="min-h-9 self-start text-[13px] font-semibold text-brand-fg" onClick={() => setNoting(true)}>Add a note</button>)}
    </li>
  );
}

const stages = {
  waiting: [Send, "Waiting for our staff to accept", "text-warning"],
  making: [CookingPot, "Accepted. We are making it", "text-brand-fg"],
  ready: [Check, "Ready", "text-brand-fg"],
  pay: [Wallet, "Accepted. Please pay at the counter", "text-warning"],
  payReady: [Wallet, "Ready. Please pay at the counter", "text-warning"],
  paidMaking: [CookingPot, "Paid. We are making it", "text-brand-fg"],
  paidReady: [Check, "Paid and ready", "text-brand-fg"],
  served: [HandPlatter, "Served", "text-fg-2"],
  paid: [CheckCircle2, "Paid. Thank you!", "text-fg-2"],
  declined: [XCircle, "Not accepted", "text-danger-ink"],
  cancelled: [Ban, "You cancelled this order", "text-fg-2"],
};

const calls = [["STAFF", ConciergeBell, "Call staff", "Our staff are coming"], ["BILL", ReceiptText, "Bring the bill", "The bill is coming"]];
function Calls({ code, guest, keepGuest, mine }) {
  const [asking, setAsking] = useState("");
  const [told, setTold] = useState({});
  const [error, setError] = useState("");
  async function call(kind) {
    if (asking) return;
    const from = guest || crypto.randomUUID();
    setAsking(kind);
    setError("");
    try {
      await api(`/table/${encodeURIComponent(code)}`, { method: "POST", body: { call: kind, guest: from } });
      // Shown as told until the shop's own answer is newer than this one.
      setTold((now) => ({ ...now, [kind]: { data: mine.data } }));
      keepGuest(from);
      mine.refresh();
    } catch (problem) {
      setError(problem.message);
    }
    setAsking("");
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="table-calls grid grid-cols-2 gap-2.5">
        {calls.map(([kind, Icon, text, answer]) => {
          const done = mine.data?.calls?.includes(kind) || (told[kind] && told[kind].data === mine.data);
          return (
            <button key={kind} type="button" className={cx(btn(done ? "soft" : "secondary"), "min-h-12 min-w-0 whitespace-normal px-2.5 leading-tight disabled:opacity-100")} disabled={done || Boolean(asking)} onClick={() => call(kind)}>
              {asking === kind ? <LoaderCircle size={18} className="shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : done ? <Check size={18} className="shrink-0" aria-hidden="true" /> : <Icon size={18} className="shrink-0" aria-hidden="true" />}
              <span aria-live="polite">{done ? answer : text}</span>
            </button>
          );
        })}
      </div>
      {error && <p className={alert("danger")} role="alert">{error}</p>}
    </div>
  );
}

function CancelOrder({ code, guest, order, onDone }) {
  const [state, setState] = useState("");
  const [error, setError] = useState("");
  async function cancel() {
    setState("sending");
    setError("");
    try {
      await api(`/table/${encodeURIComponent(code)}`, { method: "PATCH", body: { guest, cancel: order._id } });
    } catch (problem) {
      setError(problem.message);
    }
    await onDone();
    setState("");
  }
  return (
    <>
      {error && <p className="text-[13.5px] font-medium text-danger-ink" role="alert">{error}</p>}
      {order.status === "NEW" && (state ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="w-full text-[14px] font-semibold">Cancel this order?</span>
          <button type="button" className={btn("secondary")} disabled={state === "sending"} onClick={() => setState("")}>Keep it</button>
          <button type="button" className={btn("danger")} disabled={state === "sending"} onClick={cancel}>Yes, cancel</button>
        </div>
      ) : <button type="button" className="-mb-1.5 min-h-11 text-[14px] font-semibold text-danger-ink" onClick={() => setState("ask")}>Cancel order</button>)}
    </>
  );
}

function MyOrders({ code, guest, mine: live, sent }) {
  const { refresh } = live;
  useEffect(() => { if (sent) refresh(); }, [sent, refresh]);
  const orders = live.data?.orders || [];
  if (!orders.length) return sent ? <p className={cx(alert("brand"), "flex items-center gap-2 font-semibold")} role="status"><CheckCircle2 size={19} aria-hidden="true" />Your order is sent. Our staff will accept it soon.</p> : null;
  return (
    <section className="overflow-hidden rounded-card border border-line bg-surface" aria-label="Your orders">
      <h2 className="flex items-center gap-2 border-b border-line-soft px-4 py-2.5 text-[14px] font-semibold"><ShoppingBag size={17} aria-hidden="true" />Your orders</h2>
      <ul className="m-0 list-none divide-y divide-line-soft p-0" aria-live="polite">
        {orders.map((order) => {
          const [Icon, words, tone] = stages[orderStage(order, live.data.payFirst)];
          return (
            <li key={order._id} className="table-order px-4 py-3">
              <p className={cx("flex items-center gap-2 text-[15px] font-semibold", tone)}><Icon size={18} className="shrink-0" aria-hidden="true" />{words}</p>
              {order.reason && <p className="text-[14px] wrap-anywhere">{order.reason}</p>}
              <p className="mt-0.5 flex justify-between gap-3 text-[13.5px] text-fg-2"><span className="min-w-0 wrap-anywhere">{order.items.map((item) => `${item.quantity} × ${item.name}${item.size ? ` (${item.size})` : ""}`).join(", ")}</span><b className="shrink-0 tabular-nums text-fg">{formatPrice(order.total)}</b></p>
              <CancelOrder code={code} guest={guest} order={order} onDone={refresh} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
