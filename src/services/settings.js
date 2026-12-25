import { settingsWithDefaults } from "../lib/settings-config.js";
import { defaults } from "../lib/settings-defaults.js";
import { db, sql } from "../lib/db.js";
import { timed } from "../lib/request-timing.js";

export { defaults };

// The settings row keeps business settings in `data`; the invoice counter and the
// write-serialization revision are real columns.
export const settingsRow = (row) =>
  row && {
    _id: row._id,
    ...row.data,
    invoiceSequence: row.invoiceSequence,
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };

// Kept for callers that only need to confirm the database is configured.
export async function initialize() {
  db();
}

export async function getSettings(tx = sql) {
  const [current] = await timed("settings_read", () => tx`select * from pos.settings where _id = 'shop'`);
  if (current) return settingsRow(current);
  // Bootstrap only when missing. Normal reads must not contend with the
  // settings revision lock. Never cache financial settings.
  const [created] = await tx`
    insert into pos.settings (_id, data) values ('shop', ${defaults})
    on conflict (_id) do nothing returning *`;
  if (created) return settingsRow(created);
  const [row] = await tx`select * from pos.settings where _id = 'shop'`;
  return settingsRow(row);
}

// A common write serializes checkout, session close, administrative changes and refunds:
// every write transaction takes the settings row lock by bumping its revision.
export async function transaction(work) {
  const { requireUser, fail } = await import("../lib/auth.js");
  const actor = await requireUser();
  await getSettings();
  return timed("transaction", () =>
    sql.begin(async (tx) => {
      const [row] = await timed("settings_lock", () => tx`
        update pos.settings set revision = revision + 1 where _id = 'shop' returning *`);
      const settings = settingsRow(row);
      const [live] = await tx`
        select 1 from pos.users
        where _id = ${String(actor._id)} and active and role = ${actor.role}
          and token_version = ${actor.tokenVersion}`;
      if (!live) fail(401, "Your permissions changed. Sign in again.");
      return work(tx, settings);
    }),
  );
}

export async function saveSettingsData(tx, changes) {
  const [row] = await tx`
    update pos.settings set data = data || ${changes}::jsonb where _id = 'shop' returning *`;
  return settingsRow(row);
}

export function clientSettings(settings, user) {
  const {
    invoiceSequence: _sequence,
    revision: _revision,
    loyalty: _loyalty,
    ...value
  } = settingsWithDefaults(settings);
  value.paymentMethods = value.paymentMethods.filter((method) =>
    ["Cash", "UPI", "Card"].includes(method),
  );
  value.discountEnabled = value.discountEnabled !== false;
  value.invoiceNumberFormat = value.invoiceNumberFormat || "SEQUENCE";
  value.invoiceSequencePadding = value.invoiceSequencePadding || 6;
  // Checkout only needs to know whether the program is available. Keep reward
  // rules server-side, where redemption and accrual are validated.
  value.loyaltyEnabled = Boolean(settings.loyalty?.enabled);
  if (user.role === "ADMIN") return { ...value, lastIssuedSequence: settings.invoiceSequence || 0 };
  const {
    businessName,
    currency,
    paymentMethods,
    discountEnabled,
    allowCashierDiscount,
    maxCashierDiscount,
    allowCashierExpenses,
    allowCashierDayClosing,
    gstEnabled,
    taxRate,
    loyaltyEnabled,
  } = value;
  return {
    // Printed on every bill, so an offline sale can print a complete one.
    address: value.address,
    phone: value.phone,
    email: value.email,
    gstin: value.gstin,
    receiptFooter: value.receiptFooter,
    receiptSize: value.receiptSize,
    kitchen: value.kitchen,
    orderTypes: value.orderTypes,
    happyHour: value.happyHour,
    qrMenu: { ...value.qrMenu, tables: [] },
    checkout: value.checkout,
    receipt: value.receipt,
    discounts: value.discounts,
    upiId: value.upiId,
    businessName,
    currency,
    paymentMethods,
    discountEnabled,
    allowCashierDiscount,
    maxCashierDiscount,
    allowCashierExpenses,
    allowCashierDayClosing,
    gstEnabled,
    taxRate,
    loyaltyEnabled,
  };
}
