"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, LayoutList, LoaderCircle, Minimize, Minus, Plus, ShoppingBag } from "lucide-react";
import Modal from "@/components/modal";
import ConfigureProduct from "@/components/pos/configure-product";
import { addRow, Cart } from "@/components/tables/table-menu";
import { btn, cx, modalBody, modalFooter } from "@/components/ui/kit";
import { lineOf } from "@/lib/table-orders";
import { ProductsIcon } from "@/components/ui/nav-icons";
import { photoTint } from "@/components/pos/product-image";
import { photoUrl } from "@/lib/photo";
import { useAwake, useLive } from "@/hooks/useLive";
import { cents, money, productOffer } from "@/lib/calculations";
import { formatPrice } from "@/lib/client";
import { comboLine } from "@/lib/combos";
import { bookPages, stripAngles } from "@/lib/menu-book";
import { Lost, ScreenOff, ScreenTools } from "./screen-bits";
import "./menu-book.css";

const STRIPS = 9, BEND = 46, TURN = 850;
// Left alone this long, the book closes for the next customer.
const IDLE = 120000;
// How long "Order sent" stays before the book is ready for the next customer.
const THANKS = 10000;

export default function MenuBook() {
  useAwake();
  const { data, error, refresh } = useLive("/menu-book", { fast: 30000, slow: 60000 });
  if (data && !data.enabled) return <ScreenOff title="The menu book is off" text="An admin can turn it on in Settings, Extra screens." />;
  if (data?.products.length) return <Order menu={data} lost={Boolean(error)} refresh={refresh} />;
  return (
    <main className="menu-book">
      <p role="status" className="mb-wait">{data ? "There is nothing on the menu yet." : error || <><LoaderCircle size={20} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />Opening the menu…</>}</p>
      <div className="mb-bar"><ScreenTools /></div>
    </main>
  );
}

const noWords = { name: "", note: "", table: "" };
// What this customer chose. Nothing of it stays for the next one.
function Order({ menu, lost, refresh }) {
  const [cart, setCart] = useState([]), [words, setWords] = useState(noWords);
  const [choosing, setChoosing] = useState(null), [open, setOpen] = useState(false), [sent, setSent] = useState(null), [visit, setVisit] = useState(0);
  const attemptRef = useRef(null);
  const canOrder = menu.ordering && menu.open;
  const lines = cart.map((row) => ({ row, ...lineOf(row, menu.products, menu) }));
  const count = cart.reduce((sum, row) => sum + row.quantity, 0), total = money(lines.reduce((sum, line) => sum + cents(line.total || 0), 0));
  const add = (product, variant, addons = [], quantity = 1) => {
    setCart((now) => addRow(now, product, variant, addons, quantity));
    setChoosing(null);
  };
  const pick = (product) => (product.variantsEnabled || (product.addonsEnabled && product.addons.length) ? setChoosing(product) : add(product));
  const change = (at, next) => setCart((now) => now.flatMap((row, i) => (i !== at ? [row] : next.quantity === 0 ? [] : [{ ...row, ...next }])));
  // The last line of this product: its − in the book takes that one off.
  const takeOne = (product) => { const at = cart.findLastIndex((row) => row.productId === product._id); if (at >= 0) change(at, { quantity: cart[at].quantity - 1 }); };
  const clear = () => { setCart([]); setWords(noWords); setChoosing(null); setOpen(false); setSent(null); attemptRef.current = null; };
  const next = () => { clear(); setVisit((n) => n + 1); };
  const onThanked = useEffectEvent(next);
  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => onThanked(), THANKS);
    return () => clearTimeout(timer);
  }, [sent]);

  // Full screen: only the book, without the bar and the way back to New sale.
  // Where the browser keeps its own bars (iPhone), the page still does its part.
  const [full, setFull] = useState(false);
  const expand = () => { setFull(true); if (!document.fullscreenElement) document.documentElement.requestFullscreen?.()?.catch(() => {}); };
  const shrink = () => { setFull(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  useEffect(() => {
    // Left with Esc or the phone's Back button.
    const left = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener("fullscreenchange", left);
    return () => { document.removeEventListener("fullscreenchange", left); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  }, []);

  const countOf = (id) => cart.reduce((sum, row) => sum + (row.productId === id ? row.quantity : 0), 0);
  return (
    <>
      <main className="menu-book" data-full={full || undefined}>
        <Book key={visit} menu={menu} full={full} expand={expand} shrink={shrink} pick={canOrder ? pick : null} less={takeOne} countOf={countOf} onIdle={clear}>
          <div className="mb-order">
            <Lost show={lost} />
            {count > 0 ? (
              <button type="button" className="mb-send" aria-haspopup="dialog" aria-label={`View your order, ${count} ${count === 1 ? "item" : "items"}, ${formatPrice(total)}`} onClick={() => { refresh(); setOpen(true); }}>
                <ShoppingBag size={20} aria-hidden="true" /><b>{count}</b><span>View order · {formatPrice(total)}</span>
              </button>
            ) : !full && <p>{canOrder ? "Tap an item to order it" : menu.ordering ? "Not taking orders right now" : "Order at the counter"}</p>}
          </div>
        </Book>
      </main>
      {choosing && <ConfigureProduct product={choosing} moment={menu} onClose={() => setChoosing(null)} onAdd={(variant, addons, quantity) => add(choosing, variant, addons, quantity)} />}
      {open && <Cart book menu={menu} lines={lines} total={total} canOrder={canOrder} words={words} setWords={setWords} attemptRef={attemptRef} change={change} refresh={refresh} onClose={() => setOpen(false)} onSent={() => {
        setOpen(false);
        setSent({ name: words.name.trim(), table: menu.tables.find((one) => one.id === words.table)?.name });
      }} />}
      {sent && (
        <Modal title="Order sent" onClose={next}>
          <div className={cx(modalBody, "items-center py-8 text-center")} role="status">
            <CheckCircle2 size={56} className="text-brand-fg" aria-hidden="true" />
            <p className="font-display text-[22px] font-semibold">Thank you{sent.name && `, ${sent.name}`}!</p>
            <p className="text-[16px] text-fg-2">{sent.table ? `Our staff will accept it soon, for ${sent.table}.` : "Our staff will accept it soon and call your name at the counter."}{menu.payFirst && " Please pay at the counter first."}</p>
          </div>
          <footer className={modalFooter}><button type="button" className={cx(btn("primary", "lg"), "flex-1")} onClick={next}>Done</button></footer>
        </Modal>
      )}
    </>
  );
}

// The pages fill the screen, but for the edges of the other pages: two side by
// side on a wide screen, one on a tall one.
function sizeOf(width, height, full) {
  const spread = width >= 640 && width > height * 1.05;
  const w = Math.floor((width - (full ? 0 : 14)) / (spread ? 2 : 1)), h = Math.floor(height - (full ? 0 : 6));
  const em = Math.max(Math.min(w / 25, h / 36), Math.min(16, w / 23, h / 24));
  // Full screen, the buttons lie on the foot of the page.
  const foot = full ? Math.max(62, em * 3) : em * 3;
  return { spread, w, h, em, foot, room: (h - foot) / em - 1.9 };
}

function Book({ children, full, ...props }) {
  const stage = useRef(null), [size, setSize] = useState(null);
  useLayoutEffect(() => {
    const measure = () => { const { clientWidth, clientHeight } = stage.current; setSize((old) => { const next = sizeOf(clientWidth, clientHeight, full); return old && old.w === next.w && old.h === next.h && old.foot === next.foot ? old : next; }); };
    const watch = new ResizeObserver(measure);
    watch.observe(stage.current);
    measure();
    return () => watch.disconnect();
  }, [full]);
  return <><div ref={stage} className="mb-stage" />{size && <Pages size={size} full={full} {...props}>{children}</Pages>}</>;
}

function Pages({ menu, size, full, expand, shrink, pick, less, countOf, onIdle: onRest, children }) {
  const { spread, w, h, em, foot, room } = size;
  const pages = useMemo(() => bookPages(menu, room), [menu, room]);
  const last = pages.length - 1;
  // The page on view; with two side by side, the one on the left.
  const [at, setAt] = useState(0);
  const [turning, setTurn] = useState(null);
  // A screen that changed its size mid-turn laid the pages out again.
  const turn = turning?.pages === pages.length ? turning : null;
  // One step is a pair of pages or a single page.
  const stepOf = useCallback((page) => (spread ? Math.ceil(page / 2) : page), [spread]);
  const lastStep = stepOf(last), step = Math.min(stepOf(at), lastStep);
  const pageOf = (one) => (spread ? Math.max(0, one * 2 - 1) : one);
  const scene = useRef(null), strips = useRef([]), painter = useRef(null), under = useRef([]), progress = useRef(0), frame = useRef(0), drag = useRef(null), moved = useRef(false);

  // What lies still, and the leaf that turns between two steps.
  const low = turn ? Math.min(turn.from, turn.to) : step, high = turn ? Math.max(turn.from, turn.to) : step;
  const left = spread && low > 0 ? low * 2 - 1 : null, right = spread ? (high < lastStep ? high * 2 : null) : high;
  const leaf = turn && (spread ? { front: low * 2, back: high * 2 - 1 } : { front: low, back: null });
  const hard = turn && (leaf.front === 0 || leaf.back === last);
  // A cover is board: one stiff piece.
  const count = hard ? 1 : STRIPS;

  const paint = useCallback((p) => {
    progress.current = p;
    const angles = stripAngles(p, count, hard ? 0 : BEND);
    strips.current.forEach((strip, i) => {
      const turnBy = angles[i] - (i ? angles[i - 1] : 0), lift = Math.sin((-angles[i] * Math.PI) / 180);
      strip.style.transform = `translateX(${i ? w / count : 0}px) rotateY(${turnBy}deg)`;
      strip.style.setProperty("--mb-front", (lift * 0.42).toFixed(3));
      strip.style.setProperty("--mb-back", (lift * 0.3).toFixed(3));
    });
    // The leaf's shadow leaves one side and reaches the other.
    const rise = Math.sin(Math.PI * p);
    if (under.current[0]) under.current[0].style.opacity = String(p > 0.5 ? rise * 0.55 : 0);
    if (under.current[1]) under.current[1].style.opacity = String(p < 0.5 ? 0.18 + rise * 0.4 : (1 - p) * 1.1);
    // A closed book lies in the middle of the screen, an open one around its spine.
    if (scene.current && spread) {
      const rest = (one) => (one === 0 ? -w / 2 : one === lastStep ? w / 2 : 0);
      scene.current.style.transform = `translateX(${turn ? rest(low) + (rest(high) - rest(low)) * p : rest(step)}px)`;
    }
  }, [hard, count, w, spread, turn, low, high, step, lastStep]);
  useLayoutEffect(() => {
    strips.current = [...scene.current.querySelectorAll(".mb-strip")];
    painter.current = paint;
    paint(turn ? progress.current : 0);
  }, [paint, turn]);

  const finish = (target, one) => {
    cancelAnimationFrame(frame.current);
    const from = progress.current, time = Math.max(220, TURN * Math.abs(target - from));
    const eased = from > 0.02 && from < 0.98 ? (t) => 1 - (1 - t) ** 3 : (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
    let began = null;
    const tick = (now) => {
      began ??= now;
      const t = Math.min(1, (now - began) / time);
      painter.current(from + (target - from) * eased(t));
      if (t < 1) frame.current = requestAnimationFrame(tick);
      else {
        setAt(pageOf(target ? Math.max(one.from, one.to) : Math.min(one.from, one.to)));
        setTurn(null);
      }
    };
    frame.current = requestAnimationFrame(tick);
  };
  const begin = (to) => {
    const one = { from: step, to, pages: pages.length };
    progress.current = to > step ? 0 : 1;
    setTurn(one);
    return one;
  };
  function goTo(to) {
    if (turning || to === step || to < 0 || to > lastStep) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setAt(pageOf(to));
    finish(to > step ? 1 : 0, begin(to));
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const onKey = useEffectEvent((event) => {
    if (document.querySelector("dialog[open]")) return;
    if (event.key === "ArrowRight" || event.key === "PageDown") goTo(step + 1);
    if (event.key === "ArrowLeft" || event.key === "PageUp") goTo(step - 1);
  });
  const onIdle = useEffectEvent(() => { onRest(); goTo(0); });
  useEffect(() => {
    let timer;
    const wake = () => { clearTimeout(timer); timer = setTimeout(() => onIdle(), IDLE); };
    const key = (event) => { wake(); onKey(event); };
    wake();
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", key);
    return () => { clearTimeout(timer); window.removeEventListener("pointerdown", wake); window.removeEventListener("keydown", key); };
  }, []);
  // Photos of the next and last pages are ready before a page turns.
  useEffect(() => {
    const here = pageOf(step);
    for (const page of pages.slice(Math.max(0, here - 2), here + 5)) for (const block of page.blocks || []) for (const item of block.items) if (item.imageUrl) new Image().src = photoUrl(item.imageUrl);
  });

  // The edge of the page follows the finger.
  const progressAt = (event) => {
    const { x, one } = drag.current, pull = (event.clientX - x) * (spread ? 1 : 1.7);
    const edge = one.to > one.from ? 1 + Math.min(0, pull) / w : -1 + Math.max(0, pull) / w;
    return Math.acos(Math.min(1, Math.max(-1, edge))) / Math.PI;
  };
  const onPointerDown = (event) => {
    moved.current = false;
    if (turning || (event.pointerType === "mouse" && event.button)) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, one: null, last: event.clientX, speed: 0, when: event.timeStamp };
  };
  const onPointerMove = (event) => {
    const now = drag.current;
    if (!now || now.id !== event.pointerId) return;
    if (!now.one) {
      const dx = event.clientX - now.x;
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(event.clientY - now.y)) return;
      const to = step + (dx < 0 ? 1 : -1);
      moved.current = true;
      if (to < 0 || to > lastStep || matchMedia("(prefers-reduced-motion: reduce)").matches) { drag.current = null; if (to >= 0 && to <= lastStep) goTo(to); return; }
      event.currentTarget.setPointerCapture(event.pointerId);
      now.x = event.clientX;
      now.one = begin(to);
      return;
    }
    const elapsed = Math.max(1, event.timeStamp - now.when);
    now.speed = now.speed * 0.6 + ((event.clientX - now.last) / elapsed) * 0.4;
    now.last = event.clientX;
    now.when = event.timeStamp;
    painter.current(progressAt(event));
  };
  const onPointerUp = (event) => {
    const now = drag.current;
    if (!now || now.id !== event.pointerId) return;
    drag.current = null;
    if (!now.one) return;
    const forward = now.one.to > now.one.from, p = progress.current, speed = event.timeStamp - now.when > 120 ? 0 : now.speed;
    const done = event.type === "pointercancel" ? false : forward ? speed < -0.25 || (p > 0.3 && speed < 0.25) : speed > 0.25 || (p < 0.7 && speed > -0.25);
    finish(done === forward ? 1 : 0, now.one);
  };
  // Lifting the finger after a swipe is not a tap on what lies under it.
  const onClickCapture = (event) => { if (moved.current && event.detail) { moved.current = false; event.stopPropagation(); } };
  // A tap turns towards the side it lands on; links in the contents do their own.
  const onClick = (event) => {
    if (event.target.closest("button")) return;
    const box = event.currentTarget.getBoundingClientRect();
    goTo(step + (event.clientX > box.left + box.width / 2 ? 1 : -1));
  };

  const page = (index, side) => <Page page={pages[index]} number={index} side={side} menu={menu} pick={pick} less={less} countOf={countOf} goTo={(to) => goTo(stepOf(to))} />;
  const label = step === 0 ? "Cover" : step === lastStep ? "Back cover" : spread ? `Pages ${pageOf(step)} and ${pageOf(step) + 1} of ${last - 1}` : `Page ${step} of ${last - 1}`;
  const depth = (share) => `${Math.round(share * Math.min(12, 2 + pages.length / 2))}px`;
  return (
    <>
      <div className="mb-table" style={{ perspective: w * (spread ? 4.2 : 3.4) }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onClickCapture={onClickCapture} onClick={onClick}>
        <div ref={scene} className="mb-scene" style={{ width: spread ? w * 2 : w, height: h, fontSize: em, "--mb-foot": `${foot}px` }} role="group" aria-roledescription="book" aria-label={`${menu.name} menu`}>
          {spread && <div className="mb-side" style={{ left: 0, width: w }}>
            {left !== null && <>
              <i className="mb-edge mb-edge-left" style={{ width: depth(low / lastStep) }} />
              {page(left, "left")}
              <i ref={(el) => { under.current[0] = el; }} className="mb-under mb-under-left" />
            </>}
          </div>}
          <div className="mb-side" style={{ left: spread ? w : 0, width: w }}>
            {right !== null && right <= last && <>
              <i className="mb-edge mb-edge-right" style={{ width: depth(1 - high / lastStep) }} />
              {page(right, "right")}
              {turn && <i ref={(el) => { under.current[1] = el; }} className="mb-under mb-under-right" />}
            </>}
          </div>
          {turn && (
            <div className="mb-leaf" style={{ left: spread ? w : 0, width: w }} aria-hidden="true" inert>
              <Strip index={0} count={count} width={w / count} pageWidth={w} front={page(leaf.front, "right")} back={leaf.back === null ? <article className="mb-page mb-blank" /> : page(leaf.back, "left")} />
            </div>
          )}
        </div>
      </div>
      {full && <button type="button" className="mb-shrink" aria-label="Leave full screen" title="Leave full screen" onClick={shrink}><Minimize size={20} aria-hidden="true" /></button>}
      <div className="mb-bar">
      <div className="mb-tools">
        {!full && <ScreenTools onFull={expand} />}
      </div>
      <nav className="mb-nav" aria-label="Turn the pages">
        <button type="button" className="mb-list" aria-label="All categories" title="All categories" disabled={step === stepOf(1)} onClick={() => goTo(stepOf(1))}><LayoutList size={22} aria-hidden="true" /></button>
        <button type="button" aria-label="Previous page" disabled={step === 0} onClick={() => goTo(step - 1)}><ChevronLeft size={24} aria-hidden="true" /></button>
        <p aria-live="polite">{label}</p>
        <button type="button" aria-label="Next page" disabled={step === lastStep} onClick={() => goTo(step + 1)}><ChevronRight size={24} aria-hidden="true" /></button>
      </nav>
      {children}
      </div>
    </>
  );
}

// The turning leaf is cut into upright strips, each hinged on the one before
// it, so the paper bends. Every strip shows its own part of the page.
function Strip({ index, count, width, pageWidth, front, back }) {
  const wide = width + (index < count - 1 ? 0.6 : 0);
  return (
    <div className="mb-strip" style={{ width }}>
      <div className="mb-face" style={{ width: wide }}><div style={{ width: pageWidth, transform: `translateX(${-index * width}px)` }}>{front}</div><i className="mb-shade-front" /></div>
      <div className="mb-face mb-face-back" style={{ width: wide, left: width - wide }}><div style={{ width: pageWidth, transform: `translateX(${-(pageWidth - (index + 1) * width)}px)` }}>{back}</div><i className="mb-shade-back" /></div>
      {index < count - 1 && <Strip index={index + 1} count={count} width={width} pageWidth={pageWidth} front={front} back={back} />}
    </div>
  );
}

function Page({ page, number, side, menu, pick, less, countOf, goTo }) {
  if (page.kind === "cover" || page.kind === "back") {
    const front = page.kind === "cover";
    return (
      <article className={`mb-page mb-cover mb-${side}`} aria-label={front ? "Cover" : "Back cover"}>
        <div className="mb-frame">
          <img src="/logo.png" alt="" className="mb-logo" draggable="false" />
          {front ? <><h1>{menu.name}</h1><p className="mb-word">Menu</p><p className="mb-hint">Tap or swipe to open</p></> : <p className="mb-word">Thank you</p>}
        </div>
      </article>
    );
  }
  return (
    <article className={`mb-page mb-${side}`} aria-label={`Page ${number}`}>
      <div className="mb-inner">
        {page.kind === "contents" && <>
          <h2 className="mb-heading"><span>{page.more ? "More on the menu" : "On the menu"}</span></h2>
          <ul className="mb-contents">{page.entries.map((entry) => <li key={entry.id}><button type="button" onClick={() => goTo(entry.page)}><span>{entry.name}</span><i /><b>{entry.page}</b></button></li>)}</ul>
        </>}
        {page.kind === "menu" && page.blocks.map((block, i) => (
          <section key={i} aria-label={block.name}>
            <h2 className="mb-heading"><span>{block.name}</span>{block.more && <small>continued</small>}</h2>
            <ul className="mb-items">{block.items.map((item) => <Item key={item._id} item={item} menu={menu} pick={pick} less={less} count={countOf(item._id)} />)}</ul>
          </section>
        ))}
        {page.kind === "end" && <div className="mb-end"><img src="/logo.png" alt="" draggable="false" /><p>Order at the counter</p></div>}
      </div>
      <footer className="mb-number">{number}</footer>
    </article>
  );
}

function Item({ item, menu, pick, less, count }) {
  const [broken, setBroken] = useState(false);
  const soldOut = item.available === false, sizes = item.variantsEnabled ? item.variants : [];
  const now = (list) => money(cents(list) - (productOffer(item, cents(list), menu.today, menu.happy)?.cents || 0));
  const list = sizes.length ? Math.min(...sizes.map((size) => size.price)) : item.basePrice, price = now(list);
  const about = sizes.length > 1 ? sizes.map((size) => `${size.name} ${formatPrice(now(size.price))}`).join(" · ")
    : item.comboItems?.length ? item.comboItems.map(comboLine).join(" + ") : sizes[0]?.name || "";
  const extra = [...(item.special ? ["Special"] : []), ...(item.labels || [])].join(" · ");
  const inside = (
    <>
      <span className="mb-photo" style={{ background: photoTint(item.name) }}>
        {item.imageUrl && !broken ? <img src={photoUrl(item.imageUrl)} alt="" decoding="sync" draggable="false" onError={() => setBroken(true)} /> : <ProductsIcon size="1.7em" strokeWidth={1.5} aria-hidden="true" />}
      </span>
      <span className="mb-about">
        <strong>{item.name}</strong>
        <span className="mb-price">{soldOut ? <em>Sold out</em> : <b>{sizes.length > 1 && <small>from </small>}{price < list && <s>{formatPrice(list)}</s>}{formatPrice(price)}</b>}</span>
        {(about || extra) && <small className="mb-more">{extra && <u>{extra}</u>}{extra && about && " · "}{about}</small>}
      </span>
    </>
  );
  return (
    <li className="mb-item" data-sold={soldOut || undefined} data-chosen={count > 0 || undefined}>
      {pick && !soldOut ? <button type="button" className="mb-row" aria-label={`Add ${item.name}${count ? `, ${count} in your order` : ""}`} onClick={() => pick(item)}>{inside}{!count && <span className="mb-add"><Plus size="1.1em" strokeWidth={2.5} aria-hidden="true" />Add</span>}</button> : <div className="mb-row">{inside}</div>}
      {pick && count > 0 && (
        <span className="mb-step">
          <button type="button" aria-label={`One fewer ${item.name}`} onClick={() => less(item)}><Minus size="1.2em" strokeWidth={2.5} aria-hidden="true" /></button>
          <output key={count}>{count}</output>
          <button type="button" aria-label={`One more ${item.name}`} onClick={() => pick(item)}><Plus size="1.2em" strokeWidth={2.5} aria-hidden="true" /></button>
        </span>
      )}
    </li>
  );
}
