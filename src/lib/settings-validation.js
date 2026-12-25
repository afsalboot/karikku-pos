import { z } from "zod";
const amount = z.number().finite().min(0).max(1000000).refine(n => Math.abs(n * 100 - Math.round(n * 100)) < 0.000001, "Use at most two decimal places");
const percent = z.number().finite().min(0).max(100);
export const checkoutSettingsSchema = z.object({ defaultQuantity: z.number().int().min(1).max(999), allowCustomQuantity: z.boolean(), allowItemNotes: z.boolean(), customerPrompt: z.enum(["NEVER", "OPTIONAL", "REQUIRED"]), cashAmountEntry: z.boolean(), splitPayment: z.boolean(), showSuccess: z.boolean(), autoPrint: z.boolean(), returnToNewSale: z.boolean(), payLater: z.boolean().optional() }).strict();
export const receiptSettingsSchema = z.object({ showLogo: z.boolean(), showCustomer: z.boolean(), showCashier: z.boolean(), showPayment: z.boolean(), showLoyalty: z.boolean(), copies: z.number().int().min(1).max(5) }).strict();
// menuTheme: no longer used, but a shop may still have it saved.
export const kitchenSettingsSchema = z.object({ tokens: z.boolean(), ticket: z.boolean(), autoPrint: z.boolean(), screen: z.boolean().optional(), orderScreen: z.boolean().optional(), customerDisplay: z.boolean().optional(), sayTimes: z.number().int().min(1).max(3).optional(), menuBook: z.boolean().optional(), menuTheme: z.enum(["standard", "classic"]).optional(), menuOrder: z.boolean().optional() }).strict();
export const discountSettingsSchema = z.object({ types: z.array(z.enum(["percentage", "fixed"])).min(1, "Choose at least one discount type").max(2).refine(v=>new Set(v).size===v.length), maximumPercentage: percent, maximumFixed: amount, requireReason: z.boolean() }).strict();
const unique = (names) => new Set(names.map((name) => name.toLowerCase())).size === names.length;
export const orderTypeSettingsSchema = z.object({ enabled: z.boolean(), types: z.array(z.string().trim().min(1, "Type a name, or remove the empty one").max(30)).max(12).refine(unique, "Each order type needs its own name"), charges: z.array(z.object({
  type: z.string().trim().min(1).max(30), label: z.string().trim().min(1, "Give the charge a name").max(30), amount: amount.max(100000).refine(n => n > 0, "Enter the charge"), per: z.enum(["BILL", "ITEM"]),
}).strict()).max(12).refine(v => unique(v.map(c => c.type)), "Each order type can have one charge").optional() }).strict().refine(v => !v.enabled || v.types.length > 0, { message: "Add at least one order type", path: ["types"] });
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time");
export const happyHourSettingsSchema = z.object({ enabled: z.boolean(), rules: z.array(z.object({
  name: z.string().trim().min(1, "Give it a name").max(30), days: z.array(z.number().int().min(1).max(7)).min(1, "Choose at least one day").max(7).refine(v => new Set(v).size === v.length),
  from: time, to: time, type: z.enum(["percentage", "fixed"]), value: amount.refine(n => n > 0, "Enter how much to take off"),
  categories: z.array(z.string().regex(/^[a-f0-9]{24}$/i)).max(100),
}).strict().superRefine((rule, ctx) => {
  if (rule.from === rule.to) ctx.addIssue({ code: "custom", path: ["to"], message: "Choose a different end time" });
  if (rule.type === "percentage" && rule.value > 100) ctx.addIssue({ code: "custom", path: ["value"], message: "A percentage cannot be more than 100" });
})).max(10) }).strict();
export const qrMenuSettingsSchema = z.object({ enabled: z.boolean(), ordering: z.boolean(), calls: z.boolean().optional(), payFirst: z.boolean().optional(), tables: z.array(z.object({
  id: z.string().regex(/^[a-z0-9]{8}$/), name: z.string().trim().min(1, "Type a name, or remove this table").max(30), code: z.string().regex(/^[a-z0-9]{12}$/),
}).strict()).max(100).refine(v => unique(v.map(t => t.name.trim())), "Each table needs its own name").refine(v => new Set(v.map(t => t.id)).size === v.length && new Set(v.map(t => t.code)).size === v.length, "Remove the last table and add it again") }).strict().refine(v => !v.enabled || v.tables.length > 0, { message: "Add at least one table", path: ["tables"] });
export const ownerAlertsSchema = z.object({ refunds: z.boolean(), cash: z.boolean() }).strict();
export const closingSettingsSchema = z.object({ remind: z.boolean(), time }).strict();
export const loyaltySettingsSchema = z.object({
  enabled: z.boolean(), allowRewardStacking: z.boolean(),
  wallet: z.object({ enabled: z.boolean(), cashbackPercentage: percent, minimumBillAmount: amount, maximumCashbackPerSale: amount, minimumRedemption: amount, maximumRedemptionPercent: percent, allowWithOtherRewards: z.boolean(), expiryMonths: z.number().int().min(0).max(120) }).strict(),
  stamp: z.object({ enabled: z.boolean(), requiredPurchases: z.number().int().min(1).max(100), maximumFreeProductValue: amount, eligibleCategories: z.array(z.string().regex(/^[a-f0-9]{24}$/i)), eligibleProducts: z.array(z.string().regex(/^[a-f0-9]{24}$/i)), expiryDays: z.number().int().min(0).max(3650) }).strict(),
  visit: z.object({ enabled: z.boolean(), requiredVisits: z.number().int().min(1).max(100), periodDays: z.number().int().min(1).max(365), rewardType: z.literal("WALLET"), rewardAmount: amount, minimumBillAmount: amount, oneRewardPerPeriod: z.boolean(), countEverySale: z.boolean() }).strict(),
  birthday: z.object({ enabled: z.boolean(), rewardType: z.enum(["WALLET", "FIXED_DISCOUNT", "PERCENTAGE_DISCOUNT"]), rewardValue: amount, maximumFreeProductValue: amount, availability: z.enum(["DAY", "WEEK", "MONTH"]) }).strict().refine(v=>v.rewardType!=="PERCENTAGE_DISCOUNT"||v.rewardValue<=100,{message:"Percentage reward cannot exceed 100%",path:["rewardValue"]}),
  tiers: z.object({ enabled: z.boolean(), silverSpend: amount.min(1), goldSpend: amount.min(1), silverExtraCashback: percent, goldExtraCashback: percent }).strict().refine(v=>v.goldSpend>v.silverSpend,{message:"Gold must need more than Silver",path:["goldSpend"]}).optional()
}).strict();
