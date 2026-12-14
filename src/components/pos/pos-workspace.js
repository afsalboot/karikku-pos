"use client";
import Select from "@/components/ui/select";
import { useCallback, useRef, useState } from "react";
import ProductBrowser from "./product-browser";
import CartPanel from "./cart-panel";
import MobileCartSheet from "./mobile-cart-sheet";
import PaymentModal from "./payment-modal";
import DuplicateSaleModal from "./duplicate-sale-modal";
import { toast } from "sonner";
import { CartProvider, useCart } from "@/context/CartContext";
import { useAuth } from "@/components/layout/app-shell";
import { useOfflineProducts } from "@/hooks/useOfflineProducts";
import { api, formatCurrency } from "@/lib/client";
import { calculateTotals, cents, money, productPrice } from "@/lib/calculations";
import { ConfirmModal } from "@/components/ui/shared";
import Modal from "@/components/modal";
import { btn, checkbox, label, modalBody, modalFooter } from "@/components/ui/kit";
import { ReceiptModal, AutomaticReceiptPrint } from "@/components/sales/receipt";
import { settingsWithDefaults } from "@/lib/settings-config";
import { customerSchema } from "@/lib/validation";
export default function PosWorkspace({ duplicateId }) {
  return (
    <CartProvider>
      <Pos duplicateId={duplicateId} />
    </CartProvider>
  );
}
function Pos({ duplicateId }) {
  const { user, settings } = useAuth();
  const preferences = settingsWithDefaults(settings).checkout;
  const [printSale, setPrintSale] = useState(null);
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
  function proceed() {
    setPaymentError("");
    const filled = Boolean(customer.name.trim() || customer.phone.trim());
    if (preferences.customerPrompt === "REQUIRED" && !filled) { setCustomerError("Add the customer's name and phone"); return; }
    if (preferences.customerPrompt !== "NEVER" && filled) {
      const parsed = customerSchema.safeParse(customer);
      if (!parsed.success) { setCustomerError(parsed.error.issues[0].message); return; }
    }
    setCustomerError("");
    setPaymentOpen(true);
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
  try {
    totals = calculateTotals(
      cart.items.map((item) => ({
        lineTotal: money(cents(item.unitTotal) * item.quantity),
      })),
      cart.discount,
      settings,
      user,
    );
  } catch (error) {
    calculationError = error.message;
  }
  const addItem = cart.addItem;
  const add = useCallback((product, variant, addons = []) => {
    addItem({
      quantity: preferences.defaultQuantity,
      productId: product._id,
      name: product.name,
      imageUrl: product.imageUrl || "",
      categoryName: product.categoryId?.name || "",
      variantId: variant?._id || null,
      variantName: variant?.name || "",
      addonIds: addons.map((a) => a._id),
      addonNames: addons.map((a) => a.name),
      unitTotal: money(
        cents(productPrice(product, variant?.price ?? product.basePrice)) +
          addons.reduce((sum, a) => sum + cents(a.price), 0),
      ),
    });
    setConfigure(null);
  }, [addItem, preferences.defaultQuantity]);
  const select = useCallback((product) => {
    if (product.variantsEnabled || product.addonsEnabled) setConfigure(product);
    else add(product);
  }, [add]);
  async function checkout(paymentData) {
    if (lock.current || !cart.items.length || !paymentData || !totals) return;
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
    try {
      const sale = await api("/sales", {
        method: "POST",
        body: {
          requestId: requestId.current,
          items: cart.items.map(
            ({ productId, variantId, addonIds, quantity, note }) => ({
              productId,
              variantId,
              addonIds,
              quantity,
              note,
            }),
          ),
          discount: cart.discount,
          ...paymentData,
          ...(parsedCustomer ? { customer: parsedCustomer.data } : {}),
        },
      });
      setPaymentOpen(false);
      if (preferences.showSuccess) setSuccess(sale);
      else {
        toast.success("Sale completed successfully");
        if(preferences.autoPrint) setPrintSale(sale);
        if(preferences.returnToNewSale) reset();
        else setCustomer({name:"",phone:""});
      }
      cart.clearCart();
      requestId.current = null;
    } catch (error) {
      setPaymentError(error.message);
      toast.error(error.message);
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
    setPaymentOpen(false);
    setPaymentError("");
    requestId.current = null;
  }
  const itemCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <div className="pos-workspace w-full min-w-0 max-w-full pb-[calc(88px+env(safe-area-inset-bottom))] lg:pb-0">
      <h1 className="mb-3 font-display text-[24px] font-semibold leading-tight md:sr-only">New sale</h1>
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
          items={cart.items}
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
        customer, setCustomer: changeCustomer, customerPrompt: preferences.customerPrompt, customerError,
      }} />}
      {configure && (
        <ConfigureProduct
          product={configure}
          onClose={() => setConfigure(null)}
          onAdd={(variant, addons) => add(configure, variant, addons)}
        />
      )}
      {duplicateOpen && (
        <DuplicateSaleModal
          id={duplicateId}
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
          onClose={() => {
            if (!lock.current) setPaymentOpen(false);
          }}
        />
      )}
      {success && <ReceiptModal success sale={success} autoPrint={preferences.autoPrint} onClose={()=>{if(preferences.returnToNewSale)reset();else {setSuccess(null);setCustomer({name:"",phone:""});}}} />}
      {printSale && <AutomaticReceiptPrint sale={printSale} onDone={()=>setPrintSale(null)}/>}
      {clearing && (
        <ConfirmModal
          title="Clear the cart?"
          message="All items in this sale will be removed."
          confirmLabel="Clear"
          onClose={() => setClearing(false)}
          onConfirm={() => {
            cart.clearCart();
            setClearing(false);
          }}
        />
      )}
    </div>
  );
}
function ConfigureProduct({ product, onClose, onAdd }) {
  const [variantId, setVariantId] = useState(
    product.variants.length === 1 ? product.variants[0]._id : "",
  );
  const [addonIds, setAddonIds] = useState([]);
  const variant = product.variants.find((v) => v._id === variantId);
  const addons = product.addons.filter((a) => addonIds.includes(a._id));
  return (
    <Modal title={product.name} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onAdd(variant, addons);
        }}
      >
        <div className={modalBody}>
          {product.variantsEnabled && (
            <label className={label}>
              Choose a variant
              <Select
                required
                value={variantId}
                onChange={(e) => setVariantId(e.target.value)}
              >
                <option value="" disabled>
                  Select size or option
                </option>
                {product.variants.map((v) => (
                  <option key={v._id} value={v._id}>
                    {v.name} — {formatCurrency(productPrice(product, v.price))}
                  </option>
                ))}
              </Select>
            </label>
          )}
          {product.addonsEnabled && (
            <div className={label}>
              Optional add-ons
              {product.addons.map((a) => (
                <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-line px-3.5 font-normal text-fg transition-colors hover:bg-surface-2 has-checked:border-brand has-checked:bg-brand-soft" key={a._id}>
                  <input
                    type="checkbox"
                    className={checkbox}
                    checked={addonIds.includes(a._id)}
                    onChange={(e) =>
                      setAddonIds(
                        e.target.checked
                          ? [...addonIds, a._id]
                          : addonIds.filter((id) => id !== a._id),
                      )
                    }
                  />
                  <span className="flex-1">{a.name}</span>
                  <strong className="text-brand-fg">+{formatCurrency(a.price)}</strong>
                </label>
              ))}
            </div>
          )}
        </div>
        <footer className={modalFooter}>
          <button type="button" className={btn("secondary")} onClick={onClose}>
            Cancel
          </button>
          <button className={btn("primary")}>Add to cart</button>
        </footer>
      </form>
    </Modal>
  );
}
