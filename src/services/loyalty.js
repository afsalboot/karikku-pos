import { loyaltySettingsSchema } from "../lib/settings-validation.js";
import { birthdayEligible } from "../lib/reward-periods.js";
import { sql, defined } from "../lib/db.js";
import { defaults } from "../lib/settings-defaults.js";
import { admin, fail, requireUser } from "../lib/auth.js";
import { body, ok, pagination } from "../lib/http.js";
import { id, loyaltyPreviewSchema, birthdayProofSchema } from "../lib/validation.js";
import { businessDate } from "../lib/dates.js";
import { transaction, saveSettingsData } from "./settings.js";

export const loyaltyConfig = (settings) => ({ ...defaults.loyalty, ...(settings.loyalty || {}), wallet: { ...defaults.loyalty.wallet, ...(settings.loyalty?.wallet || {}) }, stamp: { ...defaults.loyalty.stamp, ...(settings.loyalty?.stamp || {}) }, visit: { ...defaults.loyalty.visit, ...(settings.loyalty?.visit || {}) }, birthday: { ...defaults.loyalty.birthday, ...(settings.loyalty?.birthday || {}) } });
const round = (n) => Math.round((Number(n) || 0) * 100) / 100;
const sameDay = (a, b) => a && new Date(a).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) === new Date(b).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const birthdayAvailable = (customer, config) => {
  if (!config.enabled || !config.birthday.enabled || !customer.dateOfBirth) return false;
  return birthdayEligible(customer, config.birthday);
};
export function rewardsFor(customer, settings) {
  const config = loyaltyConfig(settings); const loyalty = customer.loyalty || {};
  if (!config.enabled || loyalty.enabled === false) return { enabled: false, wallet: 0, stamp: null, birthday: null };
  return { enabled: true, wallet: loyalty.walletBalance || 0, stamp: config.stamp.enabled && loyalty.availableStampRewards ? { available: loyalty.availableStampRewards, maximumValue: config.stamp.maximumFreeProductValue, required: config.stamp.requiredPurchases, progress: loyalty.stampCount || 0 } : null, birthday: birthdayAvailable(customer, config) ? config.birthday : null, tier: loyalty.tier || "Bronze" };
}
export function redemptionFor({ customer, settings, subtotalAfterDiscount, requested = {} }) {
  const config = loyaltyConfig(settings); const rewards = rewardsFor(customer, settings);
  if (!rewards.enabled) return { wallet: 0, promotional: 0, used: [] };
  if (requested.birthdayReward && requested.birthdayProof) {
    const proof = birthdayProofSchema.parse(requested.birthdayProof);
    if (customer.dateOfBirth && new Date(customer.dateOfBirth).toISOString().slice(0, 10) !== proof.dateOfBirth)
      fail(400, "The proof date does not match the customer's saved birthday");
    if (!config.birthday.enabled) fail(400, "Birthday rewards are disabled");
    if (customer.loyalty?.birthdayRewardUsedYear === Number(businessDate().slice(0, 4)))
      fail(400, "This customer has already used their birthday reward this year");
    if (!birthdayEligible({ ...customer, dateOfBirth: proof.dateOfBirth, loyalty: customer.loyalty }, config.birthday))
      fail(400, "The verified birthday is outside the configured birthday reward period");
    rewards.birthday = config.birthday;
  }
  const walletRequest = round(requested.walletAmount);
  let wallet = 0;
  if (walletRequest) {
    if (!config.wallet.enabled) fail(400, "Loyalty wallet is disabled");
    const cap = round(subtotalAfterDiscount * config.wallet.maximumRedemptionPercent / 100);
    if (walletRequest < config.wallet.minimumRedemption || walletRequest > cap || walletRequest > rewards.wallet) fail(400, "Wallet redemption is outside the allowed limit");
    wallet = walletRequest;
  }
  const choices = [requested.stampReward && "STAMP", requested.birthdayReward && "BIRTHDAY"].filter(Boolean);
  if (choices.length > 1 || (!config.allowRewardStacking && choices.length && wallet && !config.wallet.allowWithOtherRewards)) fail(400, "These rewards cannot be combined");
  let promotional = 0;
  if (requested.stampReward) { if (!rewards.stamp?.available) fail(400, "No stamp reward is available"); promotional = Math.min(config.stamp.maximumFreeProductValue, subtotalAfterDiscount - wallet); }
  if (requested.birthdayReward) { if (!rewards.birthday) fail(400, "Birthday reward is unavailable"); promotional = rewards.birthday.rewardType === "WALLET" ? 0 : rewards.birthday.rewardType === "PERCENTAGE_DISCOUNT" ? round(subtotalAfterDiscount * rewards.birthday.rewardValue / 100) : Math.min(rewards.birthday.rewardValue, subtotalAfterDiscount - wallet); }
  if (wallet + promotional > subtotalAfterDiscount) fail(400, "Rewards exceed the sale amount");
  return { wallet, promotional: round(promotional), used: choices };
}
async function record(tx, fields) {
  await tx`insert into pos.loyalty_transactions ${tx(defined({ ...fields, createdBy: fields.createdBy ? String(fields.createdBy) : undefined }))}`;
}
const saveLoyalty = (tx, customerId, loyalty) =>
  tx`update pos.customers set loyalty = ${loyalty}::jsonb where _id = ${customerId}`;
const saveSaleLoyalty = (tx, sale) =>
  tx`update pos.sales set loyalty_processed = ${sale.loyaltyProcessed}, loyalty_summary = ${sale.loyaltySummary}::jsonb where _id = ${sale._id}`;
// Applies redemption and accrual for a sale inside the checkout transaction. Mutates `sale`.
export async function processLoyaltySale({ customerId, sale, settings, rewardsUsed, actor, tx }) {
  if (!customerId || sale.loyaltyProcessed) return;
  const [customer] = await tx`select * from pos.customers where _id = ${customerId} for update`; if (!customer) return;
  const config = loyaltyConfig(settings); const loyalty = { ...(customer.loyalty || {}) }; if (!config.enabled || loyalty.enabled === false) { sale.loyaltyProcessed = true; await saveSaleLoyalty(tx, sale); return; }
  const summary = { walletRedeemed: 0, cashbackEarned: 0, stampEarned: 0, rewardsRedeemed: [], rewardsUnlocked: [] };
  const redemption = redemptionFor({ customer, settings, subtotalAfterDiscount: sale.subtotal - sale.discount.amount, requested: rewardsUsed });
  if (redemption.wallet) { const before = loyalty.walletBalance || 0; loyalty.walletBalance = round(before - redemption.wallet); loyalty.lifetimeRedeemed = round((loyalty.lifetimeRedeemed || 0) + redemption.wallet); summary.walletRedeemed = redemption.wallet; await record(tx, { customerId, saleId: sale._id, transactionType: "REDEEM", programType: "WALLET", amount: -redemption.wallet, balanceBefore: before, balanceAfter: loyalty.walletBalance, description: `Wallet redeemed on ${sale.invoiceNumber}`, status: "REDEEMED", createdBy: actor._id }); }
  if (redemption.used.includes("STAMP")) { loyalty.availableStampRewards = Math.max(0, (loyalty.availableStampRewards || 0) - 1); loyalty.stampCount = 0; summary.rewardsRedeemed.push("STAMP"); await record(tx, { customerId, saleId: sale._id, transactionType: "STAMP_REWARD", programType: "STAMP", description: `Free drink reward redeemed on ${sale.invoiceNumber}`, status: "REDEEMED", createdBy: actor._id }); }
  if (redemption.used.includes("BIRTHDAY")) { loyalty.birthdayRewardUsedYear = Number(businessDate().slice(0,4)); const birthdayCredit = config.birthday.rewardType === "WALLET" ? config.birthday.rewardValue : 0; if(birthdayCredit) {loyalty.walletBalance=round((loyalty.walletBalance||0)+birthdayCredit);loyalty.lifetimeEarned=round((loyalty.lifetimeEarned||0)+birthdayCredit);summary.rewardsUnlocked.push("BIRTHDAY_WALLET");} summary.rewardsRedeemed.push("BIRTHDAY"); await record(tx, { customerId, saleId: sale._id, transactionType: "BIRTHDAY_REWARD", programType: "BIRTHDAY", amount: birthdayCredit || -redemption.promotional, description: `Birthday reward redeemed on ${sale.invoiceNumber}${rewardsUsed?.birthdayProof ? `; birthday proof checked (${rewardsUsed.birthdayProof.dateOfBirth})` : ""}`, status: "REDEEMED", createdBy: actor._id }); }
  const eligibleAmount = Math.max(0, sale.subtotal - sale.discount.amount - redemption.wallet - redemption.promotional);
  if (config.wallet.enabled && eligibleAmount >= config.wallet.minimumBillAmount) { const earned = Math.min(config.wallet.maximumCashbackPerSale, round(eligibleAmount * config.wallet.cashbackPercentage / 100)); if (earned) { const before = loyalty.walletBalance || 0; loyalty.walletBalance = round(before + earned); loyalty.lifetimeEarned = round((loyalty.lifetimeEarned || 0) + earned); summary.cashbackEarned = earned; const expiryDate = config.wallet.expiryMonths ? new Date(new Date().setMonth(new Date().getMonth() + config.wallet.expiryMonths)) : undefined; await record(tx, { customerId, saleId: sale._id, transactionType: "EARN", programType: "WALLET", amount: earned, balanceBefore: before, balanceAfter: loyalty.walletBalance, description: `Cashback earned on ${sale.invoiceNumber}`, expiryDate, createdBy: actor._id }); } }
  const eligibleStamp = config.stamp.enabled && sale.items.some((item) => !config.stamp.eligibleCategories.length && !config.stamp.eligibleProducts.length || config.stamp.eligibleCategories.map(String).includes(String(item.categoryId)) || config.stamp.eligibleProducts.map(String).includes(String(item.productId)));
  if (eligibleStamp && !loyalty.availableStampRewards) { loyalty.stampCount = (loyalty.stampCount || 0) + 1; summary.stampEarned = 1; if (loyalty.stampCount >= config.stamp.requiredPurchases) { loyalty.stampCount = config.stamp.requiredPurchases; loyalty.availableStampRewards = (loyalty.availableStampRewards || 0) + 1; summary.rewardsUnlocked.push("STAMP"); } await record(tx, { customerId, saleId: sale._id, transactionType: "STAMP_EARNED", programType: "STAMP", points: 1, description: `Stamp earned on ${sale.invoiceNumber}`, createdBy: actor._id }); }
  if (config.visit.enabled && sale.total >= config.visit.minimumBillAmount && (config.visit.countEverySale || !sameDay(loyalty.lastVisitDate, sale.createdAt))) { const periodMs=config.visit.periodDays*86400000; if(!loyalty.visitPeriodStart || new Date(sale.createdAt)-new Date(loyalty.visitPeriodStart)>=periodMs){loyalty.visitCount=0;loyalty.visitPeriodStart=sale.createdAt;} loyalty.visitCount = (loyalty.visitCount || 0) + 1; loyalty.lastVisitDate = sale.createdAt; if (loyalty.visitCount >= config.visit.requiredVisits && (!config.visit.oneRewardPerPeriod || !loyalty.lastVisitRewardAt || new Date(sale.createdAt)-new Date(loyalty.lastVisitRewardAt)>=periodMs)) { loyalty.lastVisitRewardAt=sale.createdAt; const before = loyalty.walletBalance || 0; loyalty.walletBalance = round(before + config.visit.rewardAmount); loyalty.lifetimeEarned = round((loyalty.lifetimeEarned || 0) + config.visit.rewardAmount); loyalty.visitCount = 0; summary.rewardsUnlocked.push("VISIT_STREAK"); await record(tx, { customerId, saleId: sale._id, transactionType: "VISIT_REWARD", programType: "VISIT_STREAK", amount: config.visit.rewardAmount, balanceBefore: before, balanceAfter: loyalty.walletBalance, description: `Visit streak reward on ${sale.invoiceNumber}`, createdBy: actor._id }); } }
  // Balances after this sale, so the receipt can print where the customer stands.
  summary.walletBalance = round(loyalty.walletBalance || 0);
  if (config.stamp.enabled) { summary.stampCount = loyalty.stampCount || 0; summary.stampRequired = config.stamp.requiredPurchases; }
  if (config.visit.enabled && loyalty.visitPeriodStart) { summary.visitCount = loyalty.visitCount || 0; summary.visitRequired = config.visit.requiredVisits; summary.visitDeadline = new Date(new Date(loyalty.visitPeriodStart).getTime() + config.visit.periodDays * 86400000).toISOString(); }
  sale.loyaltySummary = summary; sale.loyaltyProcessed = true; await saveLoyalty(tx, customerId, loyalty); await saveSaleLoyalty(tx, sale);
}
export async function reverseLoyaltyForSale({ sale, actor, tx }) {
  if (!sale.customer?.customerId || !sale.loyaltyProcessed || !sale.loyaltySummary?.cashbackEarned) return;
  const [customer] = await tx`select * from pos.customers where _id = ${sale.customer.customerId} for update`; if (!customer) return;
  const before = customer.loyalty?.walletBalance || 0; const amount = Math.min(before, sale.loyaltySummary.cashbackEarned);
  customer.loyalty = { ...(customer.loyalty || {}), walletBalance: round(before - amount), lifetimeEarned: Math.max(0, round((customer.loyalty?.lifetimeEarned || 0) - amount)) };
  await saveLoyalty(tx, customer._id, customer.loyalty);
  await record(tx, { customerId: customer._id, saleId: sale._id, transactionType: "REFUND", programType: "WALLET", amount: -amount, balanceBefore: before, balanceAfter: customer.loyalty.walletBalance, description: `Cashback reversed for ${sale.invoiceNumber}`, status: amount < sale.loyaltySummary.cashbackEarned ? "PENDING" : "REVERSED", createdBy: actor._id });
}
export async function loyalty(request, action) {
  const user = await requireUser(); const url = new URL(request.url);
  if (action === "settings") { if (request.method === "GET") { const { getSettings } = await import("./settings.js"); return ok(loyaltyConfig(await getSettings())); } admin(user); const input = await body(request); const saved = await transaction((tx, current) => saveSettingsData(tx, { loyalty: loyaltySettingsSchema.parse({ ...loyaltyConfig(current), ...input }) })); return ok(loyaltyConfig(saved), "Loyalty settings saved"); }
  const customerId = url.searchParams.get("customerId"); if (["customer", "history", "rewards", "adjust"].includes(action) && customerId) id.parse(customerId);
  if (action === "preview" && request.method === "POST") {
    const input = loyaltyPreviewSchema.parse(await body(request));
    const [customer] = await sql`select * from pos.customers where _id = ${input.customerId}`;
    if (!customer) fail(404, "Customer not found");
    const { getSettings } = await import("./settings.js");
    return ok(redemptionFor({
      customer,
      settings: await getSettings(),
      subtotalAfterDiscount: input.subtotalAfterDiscount,
      requested: input.loyalty,
    }));
  }
  if (action === "customer" && request.method === "GET") { const [customer] = await sql`select * from pos.customers where _id = ${customerId}`; if (!customer) fail(404, "Customer not found"); const { getSettings } = await import("./settings.js"); return ok({ customer, rewards: rewardsFor(customer, await getSettings()) }); }
  if (action === "rewards" && request.method === "GET") { const [customer] = await sql`select * from pos.customers where _id = ${customerId}`; if (!customer) fail(404, "Customer not found"); const { getSettings } = await import("./settings.js"); return ok(rewardsFor(customer, await getSettings())); }
  if (action === "history" && request.method === "GET") {
    const { page, limit, skip } = pagination(url); const type = url.searchParams.get("type");
    const where = sql`where t.customer_id = ${customerId} ${type ? sql`and t.transaction_type = ${type}` : sql``}`;
    const [items, [{ total }]] = await Promise.all([
      sql`select t.*,
            case when s._id is null then null else json_build_object('_id', s._id, 'invoiceNumber', s.invoice_number) end as sale,
            case when u._id is null then null else json_build_object('_id', u._id, 'name', u.name) end as creator
          from pos.loyalty_transactions t
          left join pos.sales s on s._id = t.sale_id
          left join pos.users u on u._id = t.created_by
          ${where} order by t.created_at desc offset ${skip} limit ${limit}`,
      sql`select count(*) as total from pos.loyalty_transactions t ${where}`,
    ]);
    return ok({ items: items.map(({ sale, creator, ...item }) => ({ ...item, saleId: sale || null, createdBy: creator || null })), total, page, pages: Math.ceil(total / limit) });
  }
  if (action === "report" && request.method === "GET") {
    admin(user);
    const [[summary], top, [liability]] = await Promise.all([
      sql`select coalesce(sum(amount) filter (where amount > 0), 0) as earned,
            coalesce(sum(abs(amount)) filter (where amount < 0), 0) as redeemed
          from pos.loyalty_transactions`,
      sql`select _id, name, loyalty from pos.customers
          where (loyalty->>'walletBalance')::numeric > 0
          order by (loyalty->>'walletBalance')::numeric desc limit 10`,
      sql`select coalesce(sum(coalesce((loyalty->>'walletBalance')::numeric, 0)), 0) as amount,
            count(*) filter (where coalesce((loyalty->>'walletBalance')::numeric, 0) > 0) as customers
          from pos.customers`,
    ]);
    return ok({ summary: { earned: summary?.earned || 0, redeemed: summary?.redeemed || 0, outstandingLiability: liability?.amount || 0, activeCustomers: liability?.customers || 0 }, topCustomers: top });
  }
  if (action === "adjust" && request.method === "POST") { admin(user); const input = await body(request); const amount = round(input.amount); if (!customerId || !Number.isFinite(amount) || amount <= 0 || !["ADD", "DEDUCT"].includes(input.direction) || !String(input.reason || "").trim()) fail(400, "A positive amount and reason are required"); const result = await transaction(async (tx) => { const [customer] = await tx`select * from pos.customers where _id = ${customerId} for update`; if (!customer) fail(404, "Customer not found"); const before = customer.loyalty?.walletBalance || 0; const delta = input.direction === "ADD" ? amount : -amount; if (before + delta < 0) fail(400, "Adjustment would make the wallet negative"); customer.loyalty = { ...(customer.loyalty || {}), walletBalance: round(before + delta), lifetimeEarned: round((customer.loyalty?.lifetimeEarned || 0) + (delta > 0 ? delta : 0)), lifetimeRedeemed: round((customer.loyalty?.lifetimeRedeemed || 0) + (delta < 0 ? -delta : 0)) }; await saveLoyalty(tx, customer._id, customer.loyalty); await record(tx, { customerId, transactionType: "ADJUSTMENT", programType: "MANUAL", amount: delta, balanceBefore: before, balanceAfter: customer.loyalty.walletBalance, description: input.reason.trim(), createdBy: user._id }); return customer.loyalty; }); return ok(result, "Loyalty balance adjusted"); }
  fail(404, "Loyalty endpoint not found");
}
