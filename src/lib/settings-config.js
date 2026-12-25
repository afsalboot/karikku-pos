export const checkoutDefaults = { defaultQuantity: 1, allowCustomQuantity: true, allowItemNotes: true, customerPrompt: "OPTIONAL", cashAmountEntry: true, splitPayment: true, showSuccess: true, autoPrint: false, returnToNewSale: true, payLater: false };
export const receiptDefaults = { showLogo: true, showCustomer: true, showCashier: true, showPayment: true, showLoyalty: true, copies: 1 };
export const discountDefaults = { types: ["percentage", "fixed"], maximumPercentage: 100, maximumFixed: 1000000, requireReason: false };
// Order tokens and the ticket for whoever makes the drinks; both off until chosen.
export const kitchenDefaults = { tokens: false, ticket: false, autoPrint: true, screen: false, orderScreen: false, customerDisplay: false, sayTimes: 1, menuBook: false, menuOrder: true };
// The shop's own names for how an order leaves: typed in Settings.
// `charges`: packing or delivery added by itself, [{ type, label, amount, per: "BILL" | "ITEM" }].
export const orderTypeDefaults = { enabled: false, types: ["Counter", "Takeaway", "Delivery"], charges: [] };
export const happyHourDefaults = { enabled: false, rules: [] };
// A QR code on each table opens the menu; `ordering` lets customers order from it
// and `calls` lets them ask for staff or the bill.
export const qrMenuDefaults = { enabled: false, ordering: true, calls: false, payFirst: false, tables: [] };
// What an admin's phone is told about.
export const ownerAlertDefaults = { refunds: false, cash: false };
export const ownerAlertsOn = (settings) => Object.values({ ...ownerAlertDefaults, ...settings?.ownerAlerts }).some(Boolean);
// From this time every staff screen shows a reminder while the register is open.
export const closingDefaults = { remind: false, time: "22:00" };
export const qrMenuOf = (settings) => ({ ...qrMenuDefaults, ...settings?.qrMenu });
// Customers can choose in the menu book and send it to the same place.
export const bookOrdersOn = (settings) => { const { menuBook, menuOrder } = { ...kitchenDefaults, ...settings?.kitchen }; return menuBook && menuOrder; };
export const tableOrdersOn = (settings) => { const { enabled, ordering } = qrMenuOf(settings); return (enabled && ordering) || bookOrdersOn(settings); };
// Anything for staff to answer on the Orders page.
export const tablesOn = (settings) => { const { enabled, ordering, calls } = qrMenuOf(settings); return (enabled && (ordering || calls)) || bookOrdersOn(settings); };
export const orderTypesOf = (settings) => (settings?.orderTypes?.enabled ? settings.orderTypes.types : []);
// Which extra screens work now. "Order ready" calls token numbers that the
// kitchen screen marks as ready, so it needs both.
export function screensOn(kitchen) {
  const { tokens, screen, orderScreen, customerDisplay, menuBook } = { ...kitchenDefaults, ...kitchen };
  return { kitchen: screen, orders: screen && tokens && orderScreen, customer: customerDisplay, menu: menuBook };
}
// The shop's details as printed on a bill, kept with every sale.
export const businessSnapshot = (settings) => ({
  name: settings.businessName,
  address: settings.address,
  phone: settings.phone,
  email: settings.email,
  gstin: settings.gstin,
  logo: settings.logo,
  footer: settings.receiptFooter,
  receiptSize: settings.receiptSize,
  currency: settings.currency,
  receipt: settings.receipt,
});
export function settingsWithDefaults(settings) {
  return { ...settings, upiId: settings.upiId || "", dailyTarget: Number(settings.dailyTarget) || 0, checkout: { ...checkoutDefaults, ...settings.checkout }, receipt: { ...receiptDefaults, ...settings.receipt }, discounts: { ...discountDefaults, ...settings.discounts }, kitchen: { ...kitchenDefaults, ...settings.kitchen }, orderTypes: { ...orderTypeDefaults, ...settings.orderTypes }, happyHour: { ...happyHourDefaults, ...settings.happyHour }, qrMenu: qrMenuOf(settings), ownerAlerts: { ...ownerAlertDefaults, ...settings.ownerAlerts }, closing: { ...closingDefaults, ...settings.closing } };
}
export function validateCheckoutSettings(input, settings) {
  const { checkout } = settingsWithDefaults(settings);
  if (input.orderType && !orderTypesOf(settings).includes(input.orderType)) throw new Error("The order types changed in Settings. Refresh the page and choose again");
  if (checkout.customerPrompt === "REQUIRED" && !input.customer) throw new Error("Customer details are required at checkout");
  if (checkout.customerPrompt === "NEVER" && input.customer) throw new Error("Customer collection is disabled at checkout");
  if (!checkout.splitPayment && input.paymentMethod === "Split") throw new Error("Split payment is disabled");
  if (!checkout.allowItemNotes && input.items.some(item => item.note)) throw new Error("Item notes are disabled");
  if (!checkout.allowCustomQuantity && input.items.some(item => item.quantity % checkout.defaultQuantity !== 0)) throw new Error(`Use quantities in multiples of ${checkout.defaultQuantity}`);
  if (!checkout.cashAmountEntry && input.cashReceived !== undefined) throw new Error("Cash amount entry is disabled");
}
