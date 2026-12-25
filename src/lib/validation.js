import { z } from "zod";
import { closingSettingsSchema, checkoutSettingsSchema, receiptSettingsSchema, discountSettingsSchema, kitchenSettingsSchema, loyaltySettingsSchema, orderTypeSettingsSchema, happyHourSettingsSchema, qrMenuSettingsSchema, ownerAlertsSchema } from "./settings-validation.js";
import { normalizePhone } from "./customer.js";
import { businessDate } from "./dates.js";
import { PERMISSION_KEYS } from "./permissions.js";
export const id = z
  .string()
  .regex(/^[a-f0-9]{24}$/i, "Invalid record identifier");
const text = (max = 100) => z.string().trim().min(1).max(max);
export const amount = z
  .number()
  .finite()
  .min(0)
  .max(1000000)
  .refine(
    (n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.000001,
    "Use at most two decimal places",
  );
export const payment = z.enum([
  "Cash",
  "UPI",
  "Card",
  "Bank Transfer",
  "Other",
]);
export const loginSchema = z
  .object({
    username: text(60).toLowerCase(),
    password: z.string().min(1).max(72),
    remember: z.boolean().optional(),
  })
  .strict();
export const categorySchema = z
  .object({ name: text(60), active: z.boolean().default(true) })
  .strict();
const option = z
  .object({ _id: id.optional(), name: text(60), price: amount, cost: amount.nullish() })
  .strict();
export const productSchema = z
  .object({
    name: text(),
    categoryId: id,
    imageUrl: z
      .string()
      .max(2048)
      .refine(
        (value) =>
          !value ||
          /^https:\/\/res\.cloudinary\.com\/[a-zA-Z0-9_-]+\/image\/upload\/(?:v\d+\/)?karikku\/products\/[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)$/.test(
            value,
          ),
        "Invalid product image URL",
      )
      .optional(),
    basePrice: amount,
    // What it costs to make; null when not known.
    costPrice: amount.nullish(),
    active: z.boolean(),
    available: z.boolean().optional(),
    special: z.boolean().optional(),
    // Short words on the customer's menu: "New", "No sugar".
    labels: z.array(text(20)).max(4, "Use at most four labels").refine((v) => new Set(v.map((label) => label.toLowerCase())).size === v.length, "Each label can be used once").optional(),
    variantsEnabled: z.boolean(),
    addonsEnabled: z.boolean(),
    variants: z.array(option).max(30),
    addons: z.array(option).max(30),
    // The products inside a combo; null for a normal product.
    combo: z
      .array(z.object({ productId: id, variantId: id.nullable().default(null), quantity: z.number().int().min(1).max(20) }).strict())
      .min(1)
      .max(10)
      .nullable()
      .optional(),
    // Off each unit's item price; null removes it.
    discount: z
      .object({
        type: z.enum(["percentage", "fixed"]),
        value: z.number().positive("Enter a discount above zero").max(1000000),
        endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid end date").nullable().optional(),
      })
      .strict()
      .nullable()
      .optional(),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (p.combo) {
      if (p.combo.reduce((sum, part) => sum + part.quantity, 0) < 2) ctx.addIssue({ code: "custom", path: ["combo"], message: "Put at least two items in the combo" });
      if (new Set(p.combo.map((part) => `${part.productId}:${part.variantId}`)).size !== p.combo.length) ctx.addIssue({ code: "custom", path: ["combo"], message: "Each product can be in the combo once. Change its quantity instead" });
      if (p.variantsEnabled || p.addonsEnabled) ctx.addIssue({ code: "custom", path: ["combo"], message: "A combo has no sizes or add-ons of its own" });
    }
    if (p.discount?.type === "percentage" && p.discount.value > 100)
      ctx.addIssue({ code: "custom", path: ["discount", "value"], message: "A percentage discount cannot exceed 100%" });
    if (p.discount?.type === "fixed" && !p.variantsEnabled && p.discount.value > p.basePrice)
      ctx.addIssue({ code: "custom", path: ["discount", "value"], message: "The discount cannot be more than the price" });
    for (const key of ["variants", "addons"])
      if (p[`${key}Enabled`]) {
        if (!p[key].length)
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `Add at least one ${key === "variants" ? "variant" : "add-on"}`,
          });
        if (
          new Set(p[key].map((o) => o.name.toLowerCase())).size !==
          p[key].length
        )
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: "Option names must be unique",
          });
      }
  });
const bulkIds = z.array(id).min(1).max(500).refine(ids => new Set(ids).size === ids.length, "Duplicate products selected");
export const productBulkSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("delete"), ids: bulkIds }).strict(),
  z.object({ action: z.literal("update"), ids: bulkIds, changes: z.object({
    categoryId: id.optional(), basePrice: amount.optional(), active: z.boolean().optional(),
    available: z.boolean().optional(), special: z.boolean().optional(),
  }).strict().refine(value => Object.keys(value).length > 0, "Choose at least one change") }).strict(),
]);
// The whole menu in the order the shop wants it.
export const menuOrderSchema = z.object({ categories: z.array(id).max(500), products: z.array(id).max(5000) }).strict();
export const customerSchema = z
  .object({
    name: z.string().trim().min(1, "Enter the customer name").max(100),
    phone: z
      .string()
      .trim()
      .max(30)
      .transform(normalizePhone)
      .pipe(
        z
          .string()
          .regex(/^\d{10,15}$/, "Enter a valid phone number (10–15 digits)"),
      ),
  })
  .passthrough();
export const birthdayProofSchema = z.object({
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the birthday shown on the proof")
    .refine(value => {
      const date = new Date(`${value}T00:00:00Z`);
      return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && value <= businessDate();
    }, "Enter a valid date of birth that is not in the future"),
  checked: z.literal(true, { error: "Confirm that you checked the birthday proof" }),
}).strict();
const loyaltyRedemptionSchema = z.object({
  walletAmount: amount.default(0),
  stampReward: z.boolean().default(false),
  birthdayReward: z.boolean().default(false),
  birthdayProof: birthdayProofSchema.optional(),
}).strict().refine(value => !value.birthdayProof || value.birthdayReward, {
  message: "Birthday proof is only used when applying a birthday reward",
  path: ["birthdayProof"],
});
const sold = z.object({ name: text(60), price: amount }).strict();
// A bill taken offline: the prices the customer was charged and the number and
// token printed on their copy (see offline-sale.js).
const offlineSaleSchema = z
  .object({
    number: z.string().regex(/^OFF-[A-Z]{2}-\d{4,8}$/),
    token: z.string().regex(/^[A-Z]{2}\d{1,5}$/).nullable(),
    soldAt: z.iso.datetime(),
    cashierId: id,
    total: z.number().finite().min(0).max(100000000),
    tax: z.object({ enabled: z.boolean(), rate: z.number().min(0).max(100) }).strict(),
    charge: z.object({ label: text(30), per: z.enum(["BILL", "ITEM"]), each: amount, amount: z.number().finite().min(0).max(100000000) }).strict().optional(),
    items: z
      .array(
        z
          .object({
            productId: id,
            productName: text(),
            categoryId: id,
            categoryName: text(60),
            variant: sold.optional(),
            combo: z.array(z.object({ name: text(), variant: text(60).optional(), quantity: z.number().int().min(1).max(20) }).strict()).max(10).optional(),
            addons: z.array(sold).max(30),
            unitPrice: amount,
            listPrice: amount.optional(),
            productDiscount: z.object({ name: text(30).optional(), type: z.enum(["percentage", "fixed"]), value: z.number().positive().max(1000000), amount }).strict().optional(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
const cartItems = z
  .array(
    z
      .object({
        productId: id,
        variantId: id.nullish(),
        addonIds: z.array(id).max(30).default([]),
        quantity: z.number().int().min(1).max(999),
        note: z.string().trim().max(200).default(""),
      })
      .strict(),
  )
  .min(1)
  .max(100);
const billDiscount = z
  .object({ type: z.enum(["fixed", "percentage"]), value: amount, reason: z.string().trim().max(200).optional() })
  .strict();
const billAmount = z.number().finite().min(0).max(100000000);
const orderType = text(30).optional();
// The person at the counter took the packing or delivery charge off.
const skipCharge = z.boolean().optional();
// When the cart was priced and what the counter showed: a sale is never saved
// at a different amount from the one the customer was told.
const shown = { pricedAt: z.iso.datetime().optional(), shownTotal: billAmount.optional() };
export const checkoutSchema = z
  .object({
    requestId: z.string().uuid(),
    ...shown,
    orderType,
    skipCharge,
    customer: customerSchema.optional(),
    items: cartItems,
    discount: billDiscount,
    paymentMethod: z.enum(["Cash", "UPI", "Card", "Split"]),
    payments: z
      .array(
        z
          .object({
            method: z.enum(["Cash", "UPI", "Card"]),
            amount: z.number().finite().min(0).max(100000000),
          })
          .strict(),
      )
      .min(2)
      .max(3)
      .optional(),
    cashReceived: z.number().finite().min(0).max(100000000).optional(),
    loyalty: loyaltyRedemptionSchema.optional(),
    offline: offlineSaleSchema.optional(),
  })
  .strict()
  .refine((sale) => !sale.offline || !sale.loyalty, { message: "Rewards cannot be used on an offline bill", path: ["loyalty"] });
export const loyaltyPreviewSchema = z
  .object({
    customerId: id,
    subtotalAfterDiscount: amount,
    loyalty: loyaltyRedemptionSchema,
  })
  .strict();
export const expenseSchema = z
  .object({
    categoryId: id,
    description: text(200),
    amount: amount.refine((n) => n > 0, "Amount must be positive"),
    paymentMethod: payment,
    expenseDate: z.iso.date(),
    note: z.string().trim().max(500).default(""),
    items: z
      .array(
        z
          .object({
            name: text(80),
            quantity: z.string().trim().max(30).default(""),
            amount: amount.refine((n) => n > 0, "Each item needs a cost"),
          })
          .strict(),
      )
      .max(50)
      .nullable()
      .optional(),
  })
  .strict()
  .refine(
    (e) => !e.items?.length || Math.abs(e.items.reduce((sum, i) => sum + i.amount, 0) - e.amount) < 0.005,
    { message: "The amount must equal the items' total", path: ["amount"] },
  );
export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(12, "Use no more than 12 characters")
  .refine(
    (s) => new TextEncoder().encode(s).length <= 72,
    "Password must not exceed 72 bytes",
  );
export const userSchema = z
  .object({
    name: text(),
    username: text(60)
      .regex(/^[a-zA-Z0-9._-]+$/)
      .toLowerCase(),
    password: passwordSchema,
    role: z.string().trim().regex(/^(ADMIN|CASHIER|[a-f0-9]{24})$/i, "Choose a role"),
    active: z.boolean().default(true),
  })
  .strict();
export const roleSchema = z
  .object({
    name: z.string().trim().min(1, "Give the role a name").max(40, "Keep the name under 40 characters"),
    description: z.string().trim().max(160).default(""),
    permissions: z.array(z.enum(PERMISSION_KEYS)).max(PERMISSION_KEYS.length).default([]),
  })
  .strict();
export const userUpdateSchema = userSchema
  .omit({ password: true })
  .extend({ password: passwordSchema.optional() });
export const settingSchema = z
  .object({
    checkout: checkoutSettingsSchema.optional(),
    receipt: receiptSettingsSchema.optional(),
    discounts: discountSettingsSchema.optional(),
    kitchen: kitchenSettingsSchema.optional(),
    orderTypes: orderTypeSettingsSchema.optional(),
    happyHour: happyHourSettingsSchema.optional(),
    qrMenu: qrMenuSettingsSchema.optional(),
    ownerAlerts: ownerAlertsSchema.optional(),
    closing: closingSettingsSchema.optional(),
    loyalty: loyaltySettingsSchema.optional(),
    upiId: z.string().trim().max(100).refine(v=>!v||/^[\w.\-]+@[\w.\-]+$/.test(v), "Enter a valid UPI ID").optional(),
    dailyTarget: z.number().int().min(0).max(100000000).optional(),
    businessName: z.string().trim().max(100).default(""),
    address: z.string().trim().max(300),
    phone: z.string().trim().max(30),
    email: z.union([z.email(), z.literal("")]),
    gstin: z.string().trim().max(30),
    logo: z
      .string()
      .refine(
        (v) =>
          !v || /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(v),
        "Use a PNG, JPEG or WebP image",
      ),
    currency: z.literal("INR"),
    invoicePrefix: text(12).regex(/^[A-Za-z0-9-]+$/, "Use letters, numbers and - only"),
    invoiceNumberFormat: z.enum([
      "SEQUENCE",
      "DATE_SEQUENCE",
      "DATETIME_SEQUENCE",
    ]),
    invoiceSequencePadding: z.number().int().min(1).max(6),
    startingNumber: z.number().int().min(1).max(999999999),
    receiptFooter: z.string().trim().max(300),
    paymentMethods: z
      .array(z.enum(["Cash", "UPI", "Card"]))
      .min(1)
      .max(3)
      .refine((v) => new Set(v).size === v.length),
    discountEnabled: z.boolean(),
    allowCashierDiscount: z.boolean(),
    maxCashierDiscount: z.number().min(0).max(100),
    allowCashierExpenses: z.boolean(),
    allowCashierDayClosing: z.boolean(),
    receiptSize: z.enum(["80mm", "58mm"]),
    gstEnabled: z.boolean(),
    taxRate: z.number().min(0).max(100),
  })
  .strict()
  .refine((value) => Boolean(value.businessName || value.logo), {
    message: "Add a business name or receipt logo",
    path: ["businessName"],
  });
export const sessionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open"), openingCash: amount, openingAdjustmentReason: z.string().trim().max(300).optional() }).strict(),
  z.object({ action: z.literal("movement"), sessionId: id, requestId: z.string().uuid(), type: z.enum(["IN", "OUT"]), category: text(80), amount: amount.refine(n => n > 0, "Enter a positive amount"), note: z.string().trim().max(500).default("") }).strict(),
  z
    .object({
      action: z.literal("close"),
      sessionId: id,
      actualCash: amount,
      expectedCash: z.number().finite().optional(),
      reviewToken: z.string().regex(/^[a-f0-9]{64}$/).optional(),
      differenceReason: z.string().trim().max(80).optional(),
      closingNote: z.string().trim().max(500).optional(),
      denominationCount: amount.optional(),
      denominationBreakdown: z.object({
        "500": z.number().int().min(0).max(100000), "200": z.number().int().min(0).max(100000),
        "100": z.number().int().min(0).max(100000), "50": z.number().int().min(0).max(100000),
        "20": z.number().int().min(0).max(100000), "10": z.number().int().min(0).max(100000), coins: amount,
      }).strict().optional(),
      cashRemovedAtClosing: amount.default(0),
      closingFloat: amount.optional(),
      differenceDescription: z.string().trim().max(300).optional(),
    })
    .strict(),
]);
export const kitchenStateSchema = z.object({ state: z.enum(["waiting", "ready", "collected"]) }).strict();
export const kitchenActionSchema = z.object({ ids: z.array(id).min(1).max(200) }).strict();
// What the customer's screen shows for one counter.
const shownAmount = z.number().finite().min(-10000000).max(10000000);
export const counterDisplaySchema = z
  .object({
    phase: z.enum(["idle", "cart", "pay", "paid"]),
    items: z.array(z.object({ name: z.string().max(200), detail: z.string().max(600), quantity: z.number().int().min(1).max(999), total: shownAmount }).strict()).max(200).optional(),
    lines: z.array(z.object({ label: z.string().max(60), amount: shownAmount }).strict()).max(8).optional(),
    total: shownAmount.optional(),
    method: z.enum(["Cash", "UPI", "Card", "Split", ""]).optional(),
    change: shownAmount.optional(),
    token: z.string().max(20).optional(),
  })
  .strict();
const payParts = {
  paymentMethod: z.enum(["Cash", "UPI", "Card", "Split"]),
  payments: z.array(z.object({ method: z.enum(["Cash", "UPI", "Card"]), amount: billAmount }).strict()).min(2).max(3).optional(),
  cashReceived: billAmount.optional(),
};
// Sent to the kitchen now, paid later.
export const counterOrderSchema = z
  .object({ requestId: z.string().uuid(), ...shown, orderType, skipCharge, customer: customerSchema.optional(), items: cartItems, discount: billDiscount })
  .strict();
export const counterOrderActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pay"), requestId: z.string().uuid(), shownTotal: billAmount, customer: customerSchema.optional(), loyalty: loyaltyRedemptionSchema.optional(), ...payParts }).strict(),
  z.object({ action: z.literal("cancel"), reason: text(300) }).strict(),
]);
const advanceMoney = z.object({ method: z.enum(["Cash", "UPI", "Card"]), amount: amount.refine((n) => n > 0, "Enter the amount paid") }).strict();
const orderDetails = {
  dueAt: z.iso.datetime(),
  customer: customerSchema.transform(({ name, phone }) => ({ name, phone })),
  orderType,
  note: z.string().trim().max(500).default(""),
};
export const advanceOrderSchema = z
  .object({ requestId: z.string().uuid(), ...shown, ...orderDetails, skipCharge, items: cartItems, discount: billDiscount, advance: advanceMoney.optional() })
  .strict();
export const advanceOrderActionSchema = z.discriminatedUnion("action", [
  // Quantities follow the order's lines; 0 takes one off the order.
  z.object({ action: z.literal("update"), ...orderDetails, quantities: z.array(z.number().int().min(0).max(999)).min(1).max(100) }).strict(),
  z.object({ action: z.literal("pay"), requestId: z.string().uuid(), ...advanceMoney.shape }).strict(),
  z.object({
    action: z.literal("bill"),
    balance: billAmount,
    paymentMethod: z.enum(["Cash", "UPI", "Card", "Split"]).optional(),
    payments: z.array(z.object({ method: z.enum(["Cash", "UPI", "Card"]), amount: billAmount }).strict()).min(2).max(3).optional(),
    cashReceived: billAmount.optional(),
  }).strict(),
  z.object({ action: z.literal("cancel"), reason: text(300), keepAdvance: z.boolean() }).strict(),
]);
// From a customer's phone, which is not signed in: small limits. The menu book
// adds the table, or "" to collect at the counter.
export const tableOrderSchema = z
  .object({
    requestId: z.string().uuid(),
    guest: z.string().uuid(),
    name: z.string().trim().max(60).default(""),
    note: z.string().trim().max(200).default(""),
    shownTotal: billAmount,
    items: cartItems.max(40),
  })
  .strict();
export const bookOrderSchema = tableOrderSchema.extend({ table: z.string().max(40) });
const guestId = z.string().uuid();
export const tableCallSchema = z.object({ call: z.enum(["STAFF", "BILL"]), guest: guestId }).strict();
export const tableCancelSchema = z.object({ guest: guestId, cancel: id }).strict();
export const tableMoveSchema = z.object({ ids: z.array(id).min(1).max(100), to: z.string().regex(/^[a-z0-9]{8}$/) }).strict();
export const pushDeviceSchema = z.object({ token: z.string().regex(/^[\w:.\-]{20,4096}$/) }).strict();
export const tableActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["accept", "ready", "served"]) }).strict(),
  z.object({ action: z.literal("decline"), reason: text(200) }).strict(),
  z.object({ action: z.literal("update"), quantities: z.array(z.number().int().min(0).max(999)).min(1).max(100) }).strict(),
]);
export const tableBillSchema = z
  .object({
    requestId: z.string().uuid(),
    ids: z.array(id).min(1).max(100),
    // When friends pay apart: how many of each item this person pays for, by order.
    quantities: z.record(id, z.array(z.number().int().min(0).max(999)).min(1).max(100)).optional(),
    shownTotal: billAmount,
    orderType,
    skipCharge,
    customer: customerSchema.optional(),
    paymentMethod: z.enum(["Cash", "UPI", "Card", "Split"]),
    payments: z.array(z.object({ method: z.enum(["Cash", "UPI", "Card"]), amount: billAmount }).strict()).min(2).max(3).optional(),
    cashReceived: billAmount.optional(),
  })
  .strict();
export const itemRefundSchema = z
  .object({
    requestId: z.string().uuid(),
    items: z.array(z.object({ line: z.number().int().min(0).max(99), quantity: z.number().int().min(1).max(999) }).strict()).min(1).max(100),
    reason: text(300),
    method: z.enum(["Cash", "UPI", "Card", "Other"]).optional(),
    // The bill as the person saw it, in case someone else changed it.
    billTotal: billAmount,
  })
  .strict();
export const statusSchema = z
  .object({ status: z.enum(["CANCELLED", "REFUNDED"]), reason: text(300) })
  .strict();
