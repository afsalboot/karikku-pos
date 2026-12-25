"use client";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import ProductBrowser from "./product-browser";
import CartPanel from "./cart-panel";
import MobileCartSheet from "./mobile-cart-sheet";
import PaymentModal from "./payment-modal";
import DuplicateSaleModal from "./duplicate-sale-modal";
import ConfigureProduct from "./configure-product";
import { toast } from "sonner";
import { CartProvider, useCart } from "@/context/CartContext";
import { useAuth } from "@/components/layout/app-shell";
import { useOfflineProducts } from "@/hooks/useOfflineProducts";
import { api, formatCurrency, isUnreachable } from "@/lib/client";
import { saveOfflineSale } from "@/lib/offline/offline-sales";
import OfflineBar from "@/components/offline/offline-bills";
import AdvanceOrderModal from "./advance-order-modal";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, Clock, Wallet } from "lucide-react";
import { useData } from "@/hooks/useData";
import { useLive } from "@/hooks/useLive";
import { connection } from "@/lib/connection";
import { PayOrder, SentModal, UnpaidOrdersModal, lateTicket, orderLines } from "./unpaid-orders";
import { orderName } from "@/lib/counter-orders";
import { usePriceMoment } from "@/hooks/usePriceMoment";
import { clock12 } from "@/lib/happy-hour";
import { comboLine } from "@/lib/combos";
import { calculateTotals, cents, money, productPrice } from "@/lib/calculations";
import { ConfirmModal } from "@/components/ui/shared";
import { ReceiptModal, AutomaticReceiptPrint } from "@/components/sales/receipt";
import { orderTypesOf, screensOn, settingsWithDefaults } from "@/lib/settings-config";
import { clearCustomer, counterState, showCustomer } from "@/lib/customer-display";
import { tokenOf } from "@/lib/offline-sale";
import { customerSchema } from "@/lib/validation";
import { cx } from "@/components/ui/kit";
import SplitBillModal from "./split-picker";
import { chargeFor } from "@/lib/charges";
import HeldBillsModal, { billName } from "./held-bills-modal";
import { useHeldBills } from "@/hooks/useHeldBills";
import { billSnapshot, joinBills, readDraft, refreshItems, refreshMessage, saveDraft, splitBill } from "@/lib/held-bills";
import { holdBill, menuProducts, removeHeldBill, takeHeldBill } from "@/lib/offline/held-bills";
// Past this, a payment counts as not delivered and the bill is saved offline.
// Sooner when the server was already not answering: the customer is waiting, and
// a bill sent twice is only taken once.
const CHECKOUT_TIMEOUT = 15000, LOST_TIMEOUT = 5000;
export default function PosWorkspace({ duplicateId }) {
  return (
    <CartProvider>
      <Pos duplicateId={duplicateId} />
    </CartProvider>
  );
}
function Pos({ duplicateId }) {
  const { user, settings } = useAuth();
  const { checkout: preferences, kitchen, happyHour } = useMemo(() => settingsWithDefaults(settings), [settings]);
  const router = useRouter();
  const orderTypes = orderTypesOf(settings);
  const [chosenType, chooseType] = useState("");
  // The packing or delivery charge was taken off this bill.
  const [skipCharge, setSkipCharge] = useState(false);
  const setOrderType = (type) => { chooseType(type); setSkipCharge(false); };
  const orderType = orderTypes.includes(chosenType) ? chosenType : orderTypes[0] || "";
  const [laterOpen, setLaterOpen] = useState(false);
  const dueOrders = useData("/advance-orders?view=due").data;
  // Orders the kitchen has but nobody has paid for. Still asked for now and then
  // with the setting off, so ones from before it was turned off are not lost.
  const unpaid = useLive("/counter-orders", preferences.payLater ? { fast: 8000, slow: 20000 } : { fast: 60000, slow: 60000 });
  const unpaidOrders = unpaid.data?.orders || [];
  const [unpaidOpen, setUnpaidOpen] = useState(false);
  const [payOrder, setPayOrder] = useState(null);
  const [settled, setSettled] = useState(null);
  const [sent, setSent] = useState(null);
  const autoTicket = kitchen.ticket && kitchen.autoPrint;
  const customerScreen = screensOn(kitchen).customer;
  const [printJob, setPrintJob] = useState(null);
  const cart = useCart();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [configure, setConfigure] = useState(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [customer, setCustomer] = useState({ name: "", phone: "" });
  const [customerError, setCustomerError] = useState("");
  const changeCustomer = (value) => { setCustomerError(""); setCustomer(value); };
  // Customer details are typed in the cart, so check them before payment opens.
  function customerFilled() {
    const filled = Boolean(customer.name.trim() || customer.phone.trim());
    if (preferences.customerPrompt === "REQUIRED" && !filled) { setCustomerError("Add the customer's name and phone"); return false; }
    if (preferences.customerPrompt !== "NEVER" && filled) {
      const parsed = customerSchema.safeParse(customer);
      if (!parsed.success) { setCustomerError(parsed.error.issues[0].message); return false; }
    }
    setCustomerError("");
    return true;
  }
  async function proceed() {
    setPaymentError("");
    if (await pricesMoved()) return;
    if (customerFilled()) setPaymentOpen(true);
  }
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(null);
  const [clearing, setClearing] = useState(false);
  const [duplicateOpen, setDuplicateOpen] = useState(Boolean(duplicateId));
  const requestId = useRef(null);
  const lock = useRef(false);
  const products = useOfflineProducts({
    query,
    category,
    page,
    limit: 40,
  });
  const categories = products.categories;
  let totals = null,
    calculationError = "";
  const charge = chargeFor(settings, orderType, cart.items);
  const totalsOf = (items, discount, skip = skipCharge) => calculateTotals(
    items.map((item) => ({ lineTotal: money(cents(item.unitTotal) * item.quantity) })),
    discount, settings, user, 0, chargeFor(settings, orderType, items, skip),
  );
  try {
    totals = totalsOf(cart.items, cart.discount);
  } catch (error) {
    calculationError = error.message;
  }
  // The customer's screen follows the cart, the payment and the thank-you.
  const [paying, setPaying] = useState(null);
  const [paid, setPaid] = useState(null);
  if (paid && cart.items.length) setPaid(null);
  const shown = customerScreen ? JSON.stringify(counterState(payOrder ? { items: orderLines(payOrder), totals: payOrder, paying } : { items: cart.items, totals, paying: paymentOpen ? paying : null, paid })) : "";
  useEffect(() => {
    if (!shown) return;
    const state = JSON.parse(shown);
    showCustomer(state);
    if (!["cart", "pay"].includes(state.phase)) return;
    // Still here: without this the server empties the customer's screen.
    const timer = setInterval(() => showCustomer(state), 60000);
    return () => clearInterval(timer);
  }, [shown]);
  useEffect(() => {
    if (customerScreen) return clearCustomer;
  }, [customerScreen]);
  const addItem = cart.addItem;
  const { moment, at: pricedAt, checkNow } = usePriceMoment(happyHour, paymentOpen || laterOpen);
  // Prices the cart again: an offer started or ended, or the menu changed.
  const pricing = useRef(moment);
  async function reprice(at) {
    pricing.current = at;
    if (!cart.items.length) return;
    const menu = await menuProducts().catch(() => []);
    if (!menu.length) return;
    const { items, ...changes } = refreshItems(cart.items, menu, at);
    if (!changes.repriced && !changes.removed.length) return;
    cart.loadCart({ items, discount: cart.discount });
    toast.info(refreshMessage(changes));
  }
  // An offer may have ended seconds ago: the customer is told before paying.
  async function pricesMoved() {
    const next = checkNow();
    if (!next || !cart.items.length) return false;
    await reprice(next);
    return true;
  }
  // The server priced this sale differently: fetch the menu and settings again.
  async function pricesRefused() {
    setPaymentOpen(false);
    setLaterOpen(false);
    router.refresh();
    await products.refresh();
    await reprice(checkNow() || moment);
  }
  const onMoment = useEffectEvent((next) => { if (JSON.stringify(pricing.current) !== JSON.stringify(next)) reprice(next); });
  useEffect(() => { onMoment(moment); }, [moment]);
  // Keep the cart through a refresh. Wait until the stored one is back before
  // saving, so an empty first render does not wipe it.
  const { items: draftItems, discount: draftDiscount, setDiscount: restoreDiscount } = cart;
  const [restored, setRestored] = useState(false);
  // While one of several friends pays: the held bill with everyone else's part.
  const [restId, setRestId] = useState(null);
  const userId = user._id;
  useEffect(() => {
    let active = true;
    async function restore() {
      const draft = readDraft(userId);
      if (draft) {
        const fresh = await menuProducts()
          .then((menu) => (menu.length ? refreshItems(draft.items, menu, pricing.current) : null))
          .catch(() => null);
        if (!active) return;
        const { items, ...changes } = fresh || { items: draft.items, removed: [], repriced: false };
        items.forEach((item) => addItem(item));
        if (items.length) {
          restoreDiscount(draft.discount);
          setCustomer((now) => (now.name || now.phone ? now : draft.customer));
          requestId.current = draft.requestId;
          chooseType((now) => now || draft.orderType || "");
          setSkipCharge(Boolean(draft.skipCharge));
          setRestId(draft.restId || null);
        }
        const message = refreshMessage(changes);
        if (message) toast.info(message);
      }
      if (active) setRestored(true);
    }
    restore();
    return () => { active = false; };
    // Once per visit: addItem changes on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  useEffect(() => {
    if (restored) saveDraft(userId, billSnapshot({ items: draftItems, discount: draftDiscount, customer, requestId: requestId.current, orderType, skipCharge, restId }));
  }, [restored, userId, draftItems, draftDiscount, customer, orderType, skipCharge, restId]);

  const held = useHeldBills();
  const [heldOpen, setHeldOpen] = useState(false);
  const [holding, setHolding] = useState(false);
  const currentBill = () => ({
    id: crypto.randomUUID(),
    heldBy: user.name,
    ...billSnapshot({ items: cart.items, discount: cart.discount, customer, requestId: requestId.current, orderType, skipCharge, restId, total: totals?.total ?? cart.calculateSubtotal() }),
  });
  async function hold() {
    if (holding || !cart.items.length) return;
    setHolding(true);
    try {
      const bill = currentBill();
      await holdBill(bill);
      reset();
      toast.success("Sale put on hold", { description: `${billName(bill)} · ${formatCurrency(bill.total)}` });
    } catch {
      toast.error("This device could not save the bill. The sale is still open.");
    } finally {
      setHolding(false);
    }
  }
  function loadBill(bill, items) {
    cart.loadCart({ items, discount: bill.discount });
    setCustomerError("");
    setPaymentError("");
    setCustomer(bill.customer);
    requestId.current = bill.requestId;
    chooseType(bill.orderType || "");
    setSkipCharge(Boolean(bill.skipCharge));
    setRestId(bill.restId || null);
  }
  const [splitOpen, setSplitOpen] = useState(false);
  const rest = restId && held.find((bill) => bill.id === restId);
  // Everyone else's part goes on hold, so it is safe if the page closes.
  async function split(quantities) {
    if (holding) return;
    setHolding(true);
    try {
      const parts = splitBill(cart, quantities), id = crypto.randomUUID();
      // A charge for the whole bill is paid once, by the first person.
      const skip = skipCharge || charge?.per === "BILL";
      await holdBill({ id, heldBy: user.name, rest: true, ...billSnapshot({ ...parts.rest, customer: { name: "", phone: "" }, requestId: null, orderType, skipCharge: skip, restId, total: totalsOf(parts.rest.items, parts.rest.discount, skip).total }) });
      cart.loadCart(parts.mine);
      setRestId(id);
      setSplitOpen(false);
    } catch {
      toast.error("This device could not split the bill. Nothing has changed.");
    } finally {
      setHolding(false);
    }
  }
  async function joinRest() {
    if (holding || !rest) return;
    setHolding(true);
    try {
      if (!(await takeHeldBill(rest.id))) return;
      cart.loadCart(joinBills(cart, rest));
      setRestId(rest.restId || null);
    } catch {
      toast.error("The other part could not be opened. It is under Bills on hold.");
    } finally {
      setHolding(false);
    }
  }
  // One friend has paid: the others' part is next.
  async function openRest() {
    if (!rest) return;
    try {
      const { items, ...changes } = refreshItems(rest.items, await menuProducts(), moment);
      if (!items.length || !(await takeHeldBill(rest.id))) return;
      loadBill(rest, items);
      if (refreshMessage(changes)) toast.info(refreshMessage(changes));
    } catch {
      toast.error("The rest of the bill could not be opened. It is under Bills on hold.");
    }
  }
  async function openHeld(bill) {
    if (holding) return;
    setHolding(true);
    try {
      const { items, ...changes } = refreshItems(bill.items, await menuProducts(), moment);
      if (!items.length) {
        toast.error("Nothing on this bill can be sold right now", { description: "It stays on hold. Check the menu, or remove the bill." });
        return;
      }
      const parked = cart.items.length ? currentBill() : null;
      if (!(await takeHeldBill(bill.id, parked))) {
        toast.error("This bill was already opened in another tab");
        return;
      }
      loadBill(bill, items);
      setHeldOpen(false);
      const message = [parked && "The other sale is now on hold.", refreshMessage(changes)].filter(Boolean).join(" ");
      if (message) toast.info(message);
    } catch {
      toast.error("The held bill could not be opened. Try again.");
    } finally {
      setHolding(false);
    }
  }
  async function removeHeld(bill) {
    try {
      await removeHeldBill(bill.id);
      toast(`Removed ${billName(bill)}`, { action: { label: "Undo", onClick: () => holdBill(bill).catch(() => toast.error("The bill could not be put back")) } });
    } catch {
      toast.error("The held bill could not be removed. Try again.");
    }
  }
  const add = useCallback((product, variant, addons = [], quantity = preferences.defaultQuantity) => {
    addItem({
      quantity,
      productId: product._id,
      name: product.name,
      imageUrl: product.imageUrl || "",
      categoryName: product.categoryId?.name || "",
      variantId: variant?._id || null,
      variantName: variant?.name || "",
      addonIds: addons.map((a) => a._id),
      addonNames: addons.map((a) => a.name),
      comboNames: (product.comboItems || []).map(comboLine),
      unitTotal: money(
        cents(productPrice(product, variant?.price ?? product.basePrice, moment.today, moment.happy)) +
          addons.reduce((sum, a) => sum + cents(a.price), 0),
      ),
    });
    setConfigure(null);
  }, [addItem, preferences.defaultQuantity, moment]);
  const select = useCallback((product) => {
    if (product.variantsEnabled || product.addonsEnabled) setConfigure(product);
    else add(product);
  }, [add]);
  // The − on a menu tile: one fewer of that product, newest line first.
  const { items: cartItems, decreaseQuantity, removeItem } = cart;
  const takeOne = useCallback((productId) => {
    const line = cartItems.findLast((item) => item.productId === productId);
    if (!line) return;
    if (line.quantity > 1) decreaseQuantity(line.key);
    else removeItem(line.key);
  }, [cartItems, decreaseQuantity, removeItem]);
  const billLines = () => ({
    items: cart.items.map(({ productId, variantId, addonIds, quantity, note }) => ({ productId, variantId, addonIds, quantity, note })),
    discount: cart.discount,
    ...(orderType ? { orderType } : {}),
    ...(skipCharge && charge ? { skipCharge: true } : {}),
    pricedAt: new Date(pricedAt).toISOString(),
  });
  async function orderForLater() {
    if (!cart.items.length || !totals || (await pricesMoved())) return;
    setLaterOpen(true);
  }
  // The kitchen starts now, and the customer pays when they are done.
  async function sendLater() {
    if (lock.current || !cart.items.length || !totals || (await pricesMoved())) return;
    if (!customerFilled()) return;
    if (!navigator.onLine) return void toast.error("Sending to the kitchen needs a connection", { description: "The sale is still open. You can take the payment now instead." });
    const named = preferences.customerPrompt !== "NEVER" ? customerSchema.safeParse(customer) : null;
    lock.current = true;
    setPending(true);
    requestId.current ||= crypto.randomUUID();
    saveDraft(userId, billSnapshot({ items: cart.items, discount: cart.discount, customer, requestId: requestId.current, orderType, skipCharge, restId }));
    try {
      const order = await api("/counter-orders", { method: "POST", signal: AbortSignal.timeout?.(CHECKOUT_TIMEOUT), body: {
        requestId: requestId.current, ...billLines(), shownTotal: totals.total, ...(named?.success ? { customer: { name: named.data.name, phone: named.data.phone } } : {}),
      } });
      if (preferences.showSuccess) setSent(order);
      else toast.success(`${orderName(order)} sent to the kitchen`, { description: `${formatCurrency(order.total)} to pay later` });
      if (autoTicket) setPrintJob({ sale: lateTicket(order, settings), ticket: true });
      reset();
      openRest();
      unpaid.refresh();
    } catch (error) {
      if (isUnreachable(error)) toast.error("No answer from the server", { description: "The kitchen may already have this order. Tap Send again: it is only sent once." });
      else {
        toast.error(error.message);
        unpaid.refresh();
        if (error.reason === "PRICES_CHANGED") await pricesRefused();
      }
    } finally {
      setPending(false);
      lock.current = false;
    }
  }
  // Paid from the list. A sale being rung up at the same time stays as it is.
  function orderPaid(sale) {
    setPayOrder(null);
    setPaid({ phase: "paid", total: sale.total, change: Number(sale.changeGiven) || 0, token: tokenOf(sale) });
    unpaid.refresh();
    if (preferences.showSuccess) setSettled(sale);
    else {
      toast.success("Sale completed successfully", { description: tokenOf(sale) ? `Token ${tokenOf(sale)}` : undefined });
      if (preferences.autoPrint) setPrintJob({ sale, receipt: true });
    }
  }
  async function checkout({ shownTotal, ...paymentData }) {
    if (lock.current || !cart.items.length || !totals) return;
    const hasCustomer = preferences.customerPrompt !== "NEVER" && Boolean(customer.name.trim() || customer.phone.trim());
    if (preferences.customerPrompt === "REQUIRED" && !hasCustomer) {setPaymentError("Customer details are required at checkout");return;}
    const parsedCustomer = hasCustomer
      ? customerSchema.safeParse(customer)
      : null;
    if (parsedCustomer && !parsedCustomer.success) {
      setPaymentError(parsedCustomer.error.issues[0].message);
      return;
    }
    lock.current = true;
    setPending(true);
    setPaymentError("");
    requestId.current ||= crypto.randomUUID();
    saveDraft(userId, billSnapshot({ items: cart.items, discount: cart.discount, customer, requestId: requestId.current, orderType, skipCharge, restId }));
    const input = {
      requestId: requestId.current,
      ...billLines(),
      shownTotal,
      ...paymentData,
      ...(parsedCustomer ? { customer: parsedCustomer.data } : {}),
    };
    try {
      let sale = null;
      if (navigator.onLine)
        try {
          sale = await api("/sales", { method: "POST", body: input, signal: AbortSignal.timeout?.(connection() === "lost" && !input.loyalty ? LOST_TIMEOUT : CHECKOUT_TIMEOUT) });
        } catch (error) {
          if (!isUnreachable(error)) throw error;
        }
      if (!sale) {
        // Reward balances live on the server, so they cannot be checked here.
        if (input.loyalty) throw new Error("Rewards need a connection. Remove the reward to save this bill offline, or try again when you're back online.");
        sale = await saveOfflineSale({ input, shownTotal, settings, user });
      }
      setPaymentOpen(false);
      setPaid({ phase: "paid", total: sale.total, change: Number(sale.changeGiven) || 0, token: tokenOf(sale) });
      if (preferences.showSuccess) setSuccess(sale);
      else {
        const token = tokenOf(sale);
        toast.success(sale.unsent ? "Saved on this device" : "Sale completed successfully", { description: [token && `Token ${token}`, sale.unsent && "Sent when the connection returns"].filter(Boolean).join(" · ") || undefined });
        if(preferences.autoPrint || autoTicket) setPrintJob({ sale, receipt: preferences.autoPrint, ticket: autoTicket });
        if(preferences.returnToNewSale) reset();
        else setCustomer({name:"",phone:""});
        openRest();
      }
      setOrderType("");
      cart.clearCart();
      requestId.current = null;
    } catch (error) {
      setPaymentError(error.message);
      toast.error(error.message);
      if (error.reason === "PRICES_CHANGED") await pricesRefused();
    } finally {
      setPending(false);
      lock.current = false;
    }
  }
  function reset() {
    cart.clearCart();
    setSuccess(null);
    setQuery("");
    setCategory("");
    setPage(1);

    setCustomer({ name: "", phone: "" });
    setOrderType("");
    setRestId(null);
    setPaymentOpen(false);
    setPaymentError("");
    requestId.current = null;
  }
  const parts = { onSendLater: preferences.payLater ? sendLater : undefined, onSplit: () => setSplitOpen(true), rest, onJoin: joinRest, charge, skipCharge, setSkipCharge };
  const itemCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <div className="pos-workspace w-full min-w-0 max-w-full pb-[calc(88px+env(safe-area-inset-bottom))] lg:pb-0">
      <h1 className="mb-3 font-display text-[24px] font-semibold leading-tight md:sr-only">New sale</h1>
      <OfflineBar />
      {dueOrders?.today > 0 && (
        <Link href="/orders" className={cx("due-orders mb-3 flex min-h-11 items-center gap-2.5 rounded-control px-3.5 text-[14px] font-semibold", dueOrders.late ? "bg-warning-soft text-warning hover:text-warning" : "bg-info-soft text-info hover:text-info")}>
          <CalendarClock size={17} aria-hidden="true" />
          {dueOrders.today} advance {dueOrders.today === 1 ? "order" : "orders"} due today{dueOrders.late > 0 && `, ${dueOrders.late} late`}
        </Link>
      )}
      {unpaidOrders.length > 0 && (
        <button type="button" className="unpaid-orders mb-3 flex min-h-11 w-full items-center gap-2.5 rounded-control bg-warning-soft px-3.5 text-left text-[14px] font-semibold text-warning" onClick={() => setUnpaidOpen(true)}>
          <Wallet size={17} className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{unpaidOrders.length} {unpaidOrders.length === 1 ? "order" : "orders"} not paid · {formatCurrency(money(unpaidOrders.reduce((sum, order) => sum + cents(order.total), 0)))}</span>
          <span className="shrink-0 underline underline-offset-4">Open</span>
        </button>
      )}
      {moment.happy.length > 0 && (
        <p className="happy-hour mb-3 flex min-h-11 flex-wrap items-center gap-x-2.5 rounded-control bg-accent px-3.5 py-2 text-[14px] font-semibold text-on-accent" role="status">
          <Clock size={17} aria-hidden="true" />
          {moment.happy.map((rule) => `${rule.name} until ${clock12(rule.to)}`).join(" · ")}
        </p>
      )}
      <div className="pos-layout grid w-full min-w-0 grid-cols-1 items-start gap-6">
        <ProductBrowser
          products={products}
          categories={categories}
          query={query}
          setQuery={setQuery}
          category={category}
          setCategory={setCategory}
          page={page}
          setPage={setPage}
          pending={pending}
          select={select}
          takeOne={takeOne}
          items={cart.items}
          moment={moment}
          heldCount={held.length}
          onShowHeld={() => setHeldOpen(true)}
        />
        <CartPanel
          cart={cart}
          user={user}
          settings={settings}
          pending={pending}
          totals={totals}
          calculationError={calculationError}
          onProceed={proceed}
          onClear={() => setClearing(true)}
          onHold={hold}
          onLater={orderForLater}
          {...parts}
          orderTypes={orderTypes}
          orderType={orderType}
          setOrderType={setOrderType}
          customer={customer}
          setCustomer={changeCustomer}
          customerPrompt={preferences.customerPrompt}
          customerError={customerError}
        />
      </div>
      <button
        type="button"
        className="pos-mobile-summary fixed bottom-[calc(88px+env(safe-area-inset-bottom))] left-3 right-3 z-20 flex min-h-15 items-center gap-3 rounded-card bg-brand px-4 text-on-brand shadow-cart transition-transform duration-[120ms] active:scale-[.98] md:bottom-[calc(12px+env(safe-area-inset-bottom))] md:max-lg:left-28 lg:hidden"
        aria-haspopup="dialog"
        aria-expanded={cartOpen}
        aria-label={`View cart, ${itemCount} items, ${formatCurrency(totals?.total)}`}
        onClick={() => setCartOpen(true)}
      >
        <span key={itemCount} className="grid h-7.5 min-w-7.5 place-items-center rounded-full bg-accent px-2 text-[14px] font-bold text-on-accent animate-badge-pop">
          {itemCount}
        </span>
        <span className="flex-1 text-left text-[15px] font-semibold">View cart</span>
        <span className="font-display text-[19px] font-bold tabular-nums">{formatCurrency(totals?.total)}</span>
      </button>
      {cartOpen && <MobileCartSheet onClose={() => setCartOpen(false)} cartProps={{
        cart, user, settings, pending, totals, calculationError,
        onProceed: proceed,
        onClear: () => setClearing(true),
        onHold: hold,
        onLater: orderForLater,
        ...parts,
        orderTypes, orderType, setOrderType,
        customer, setCustomer: changeCustomer, customerPrompt: preferences.customerPrompt, customerError,
      }} />}
      {heldOpen && (
        <HeldBillsModal
          bills={held}
          busy={holding}
          cartInUse={cart.items.length > 0}
          onOpen={openHeld}
          onRemove={removeHeld}
          onClose={() => setHeldOpen(false)}
        />
      )}
      {splitOpen && cart.items.length > 0 && (
        <SplitBillModal
          items={cart.items}
          by={preferences.allowCustomQuantity === false ? preferences.defaultQuantity : 1}
          busy={holding}
          totalOf={(quantities) => { const { mine } = splitBill(cart, quantities); return totalsOf(mine.items, mine.discount).total; }}
          onSplit={split}
          onClose={() => setSplitOpen(false)}
        />
      )}
      {configure && (
        <ConfigureProduct
          product={configure}
          moment={moment}
          defaultQuantity={preferences.defaultQuantity}
          allowQuantity={preferences.allowCustomQuantity !== false}
          onClose={() => setConfigure(null)}
          onAdd={(variant, addons, quantity) => add(configure, variant, addons, quantity)}
        />
      )}
      {duplicateOpen && (
        <DuplicateSaleModal
          id={duplicateId}
          moment={moment}
          onClose={() => setDuplicateOpen(false)}
          onUse={({ sale, items }) => {
            cart.clearCart();
            items.forEach((item) => cart.addItem(item));
            setCustomer(
              sale.customer
                ? { name: sale.customer.name, phone: sale.customer.phone }
                : { name: "", phone: "" },
            );

            requestId.current = null;
            setDuplicateOpen(false);
          }}
        />
      )}
      {paymentOpen && (
        <PaymentModal
          checkoutSettings={{...preferences,upiId:settings.upiId,businessName:settings.businessName}}
          customer={customer}
          setCustomer={setCustomer}
          cart={cart}
          totals={totals}
          methods={settings.paymentMethods}
          loyaltyEnabled={settings.loyaltyEnabled && preferences.customerPrompt !== "NEVER"}
          pending={pending}
          error={paymentError || calculationError}
          onPay={checkout}
          onStage={customerScreen ? setPaying : undefined}
          onClose={() => {
            if (!lock.current) setPaymentOpen(false);
          }}
        />
      )}
      {laterOpen && totals && (
        <AdvanceOrderModal
          bill={{ ...billLines(), shownTotal: totals.total }}
          total={totals.total}
          count={itemCount}
          methods={settings.paymentMethods}
          orderTypes={orderTypes}
          orderType={orderType}
          setOrderType={setOrderType}
          customer={customer}
          setCustomer={setCustomer}
          onClose={() => setLaterOpen(false)}
          onError={(error) => {
            if (error.reason !== "PRICES_CHANGED") return;
            toast.error(error.message);
            pricesRefused();
          }}
          onSaved={(order) => {
            reset();
            setLaterOpen(false);
            toast.success(`Order #${order.orderNumber} saved`, { action: { label: "Open", onClick: () => router.push(`/orders?open=${order._id}`) } });
          }}
        />
      )}
      {success && <ReceiptModal success sale={success} doneLabel={rest ? "Next person" : undefined} autoPrint={preferences.autoPrint} autoTicket={autoTicket} onClose={()=>{if(preferences.returnToNewSale)reset();else {setSuccess(null);setCustomer({name:"",phone:""});}openRest();}} />}
      {settled && <ReceiptModal success sale={settled} doneLabel="Done" autoPrint={preferences.autoPrint} onClose={() => setSettled(null)} />}
      {sent && <SentModal order={sent} settings={settings} onClose={() => setSent(null)} />}
      {unpaidOpen && !payOrder && <UnpaidOrdersModal orders={unpaidOrders} clock={unpaid.clock} settings={settings} onPay={(order) => { setPaying(null); setPayOrder(order); }} onChanged={() => { toast.success("Order cancelled"); unpaid.refresh(); }} onClose={() => setUnpaidOpen(false)} />}
      {payOrder && <PayOrder key={payOrder._id} order={payOrder} settings={settings} onStage={customerScreen ? setPaying : undefined} onPaid={(sale) => { setUnpaidOpen(false); orderPaid(sale); }} onGone={unpaid.refresh} onClose={() => setPayOrder(null)} />}
      {printJob && <AutomaticReceiptPrint key={printJob.sale._id || printJob.sale.createdAt} sale={printJob.sale} receipt={Boolean(printJob.receipt)} ticket={Boolean(printJob.ticket)} onDone={() => setPrintJob(null)} />}
      {clearing && (
        <ConfirmModal
          title="Clear the cart?"
          message="All items in this sale will be removed."
          confirmLabel="Clear"
          onClose={() => setClearing(false)}
          onConfirm={() => {
            cart.clearCart();
            setOrderType("");
            setRestId(null);
            requestId.current = null;
            setClearing(false);
          }}
        />
      )}
    </div>
  );
}
