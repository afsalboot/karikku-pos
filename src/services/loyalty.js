import { loyaltySettingsSchema } from "../lib/settings-validation.js";
import { birthdayEligible } from "../lib/reward-periods.js";
import { sql, defined } from "../lib/db.js";
import { defaults } from "../lib/settings-defaults.js";
import { admin, fail, requireUser } from "../lib/auth.js";
import { body, ok, pagination } from "../lib/http.js";
import { id, loyaltyPreviewSchema, birthdayProofSchema } from "../lib/validation.js";
import { businessDate, dateBounds } from "../lib/dates.js";
import { undoLoyalty } from "../lib/loyalty-reversal.js";
import { TIERS, tierCashback } from "../lib/loyalty-rules.js";
import { transaction, saveSettingsData } from "./settings.js";
import { expiredSince, expiringRewards, updateTiers } from "./loyalty-upkeep.js";

export const loyaltyConfig = (settings) => ({ ...defaults.loyalty, ...(settings.loyalty || {}), wallet: { ...defaults.loyalty.wallet, ...(settings.loyalty?.wallet || {}) }, stamp: { ...defaults.loyalty.stamp, ...(settings.loyalty?.stamp || {}) }, visit: { ...defaults.loyalty.visit, ...(settings.loyalty?.visit || {}) }, birthday: { ...defaults.loyalty.birthday, ...(settings.loyalty?.birthday || {}) }, tiers: { ...defaults.loyalty.tiers, ...(settings.loyalty?.tiers || {}) } });
const round = (n) => Math.round((Number(n) || 0) * 100) / 100;
const sameDay = (a, b) => a && new Date(a).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) === new Date(b).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const birthdayAvailable = (customer, config) => {
  if (!config.enabled || !config.birthday.enabled || !customer.dateOfBirth) return false;
  return birthdayEligible(customer, config.birthday);
};
export function rewardsFor(customer, settings) {
  const config = loyaltyConfig(settings); const loyalty = customer.loyalty || {};
  if (!config.enabled || loyalty.enabled === false) return { enabled: false, wallet: 0, stamp: null, birthday: null };
  return { enabled: true, wallet: loyalty.walletBalance || 0, stamp: config.stamp.enabled && loyalty.availableStampRewards ? { available: loyalty.availableStampRewards, maximumValue: config.stamp.maximumFreeProductValue, required: config.stamp.requiredPurchases, progress: loyalty.stampCount || 0 } : null, birthday: birthdayAvailable(customer, config) ? config.birthday : null, tier: config.tiers.enabled ? loyalty.tier || "Bronze" : null };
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
  if (redemption.used.includes("STAMP")) { loyalty.availableStampRewards = Math.max(0, (loyalty.availableStampRewards || 0) - 1); if (!loyalty.availableStampRewards) { loyalty.stampCount = loyalty.stampCarry || 0; loyalty.stampCarry = 0; } summary.rewardsRedeemed.push("STAMP"); await record(tx, { customerId, saleId: sale._id, transactionType: "STAMP_REWARD", programType: "STAMP", description: `Free drink reward redeemed on ${sale.invoiceNumber}`, status: "REDEEMED", createdBy: actor._id }); }
  if (redemption.used.includes("BIRTHDAY")) { loyalty.birthdayRewardUsedYear = Number(businessDate().slice(0,4)); const birthdayCredit = config.birthday.rewardType === "WALLET" ? config.birthday.rewardValue : 0; if(birthdayCredit) {loyalty.walletBalance=round((loyalty.walletBalance||0)+birthdayCredit);loyalty.lifetimeEarned=round((loyalty.lifetimeEarned||0)+birthdayCredit);summary.rewardsUnlocked.push("BIRTHDAY_WALLET");} summary.rewardsRedeemed.push("BIRTHDAY"); await record(tx, { customerId, saleId: sale._id, transactionType: "BIRTHDAY_REWARD", programType: "BIRTHDAY", amount: birthdayCredit || -redemption.promotional, description: `Birthday reward redeemed on ${sale.invoiceNumber}${rewardsUsed?.birthdayProof ? `; birthday proof checked (${rewardsUsed.birthdayProof.dateOfBirth})` : ""}`, status: "REDEEMED", createdBy: actor._id }); }
  const eligibleAmount = Math.max(0, sale.subtotal - sale.discount.amount - redemption.wallet - redemption.promotional);
  if (config.wallet.enabled && eligibleAmount >= config.wallet.minimumBillAmount) { const earned = Math.min(config.wallet.maximumCashbackPerSale, round(eligibleAmount * (config.wallet.cashbackPercentage + tierCashback(loyalty.tier, config.tiers)) / 100)); if (earned) { const before = loyalty.walletBalance || 0; loyalty.walletBalance = round(before + earned); loyalty.lifetimeEarned = round((loyalty.lifetimeEarned || 0) + earned); summary.cashbackEarned = earned; const expiryDate = config.wallet.expiryMonths ? new Date(new Date().setMonth(new Date().getMonth() + config.wallet.expiryMonths)) : undefined; await record(tx, { customerId, saleId: sale._id, transactionType: "EARN", programType: "WALLET", amount: earned, balanceBefore: before, balanceAfter: loyalty.walletBalance, description: `Cashback earned on ${sale.invoiceNumber}`, expiryDate, createdBy: actor._id }); } }
  const eligibleStamp = config.stamp.enabled && sale.items.some((item) => !config.stamp.eligibleCategories.length && !config.stamp.eligibleProducts.length || config.stamp.eligibleCategories.map(String).includes(String(item.categoryId)) || config.stamp.eligibleProducts.map(String).includes(String(item.productId)));
  if (eligibleStamp && !loyalty.availableStampRewards) { loyalty.stampCount = (loyalty.stampCount || 0) + 1; summary.stampEarned = 1; if (loyalty.stampCount >= config.stamp.requiredPurchases) { loyalty.stampCount = config.stamp.requiredPurchases; loyalty.availableStampRewards = (loyalty.availableStampRewards || 0) + 1; summary.rewardsUnlocked.push("STAMP"); } await record(tx, { customerId, saleId: sale._id, transactionType: "STAMP_EARNED", programType: "STAMP", points: 1, description: `Stamp earned on ${sale.invoiceNumber}`, createdBy: actor._id }); }
  if (config.visit.enabled && sale.total >= config.visit.minimumBillAmount && (config.visit.countEverySale || !sameDay(loyalty.lastVisitDate, sale.createdAt))) { const visitBefore = { lastVisitDate: loyalty.lastVisitDate || null, lastVisitRewardAt: loyalty.lastVisitRewardAt || null }; const periodMs=config.visit.periodDays*86400000; if(!loyalty.visitPeriodStart || new Date(sale.createdAt)-new Date(loyalty.visitPeriodStart)>=periodMs){loyalty.visitCount=0;loyalty.visitPeriodStart=sale.createdAt;} loyalty.visitCount = (loyalty.visitCount || 0) + 1; loyalty.lastVisitDate = sale.createdAt; summary.visit = { at: sale.createdAt, periodStart: loyalty.visitPeriodStart, required: config.visit.requiredVisits, reward: 0, before: visitBefore }; if (loyalty.visitCount >= config.visit.requiredVisits && (!config.visit.oneRewardPerPeriod || !loyalty.lastVisitRewardAt || new Date(sale.createdAt)-new Date(loyalty.lastVisitRewardAt)>=periodMs)) { loyalty.lastVisitRewardAt=sale.createdAt; const before = loyalty.walletBalance || 0; loyalty.walletBalance = round(before + config.visit.rewardAmount); loyalty.lifetimeEarned = round((loyalty.lifetimeEarned || 0) + config.visit.rewardAmount); loyalty.visitCount = 0; summary.visit.reward = config.visit.rewardAmount; summary.rewardsUnlocked.push("VISIT_STREAK"); await record(tx, { customerId, saleId: sale._id, transactionType: "VISIT_REWARD", programType: "VISIT_STREAK", amount: config.visit.rewardAmount, balanceBefore: before, balanceAfter: loyalty.walletBalance, description: `Visit streak reward on ${sale.invoiceNumber}`, createdBy: actor._id }); } }
  // Balances after this sale, so the receipt can print where the customer stands.
  summary.walletBalance = round(loyalty.walletBalance || 0);
  if (config.stamp.enabled) { summary.stampCount = loyalty.stampCount || 0; summary.stampRequired = config.stamp.requiredPurchases; }
  if (config.visit.enabled && loyalty.visitPeriodStart) { summary.visitCount = loyalty.visitCount || 0; summary.visitRequired = config.visit.requiredVisits; summary.visitDeadline = new Date(new Date(loyalty.visitPeriodStart).getTime() + config.visit.periodDays * 86400000).toISOString(); }
  await saveLoyalty(tx, customerId, loyalty);
  // Printed on the receipt, so the customer knows before anything is lost.
  const expiring = await expiringRewards(tx, { _id: customerId, loyalty }, config);
  if (expiring.wallet) summary.walletExpiring = expiring.wallet;
  if (expiring.stamp) summary.stampRewardBy = expiring.stamp.by;
  const [moved] = await updateTiers(tx, config, customerId);
  if (moved && TIERS.indexOf(moved.tier) > TIERS.indexOf(loyalty.tier || "Bronze")) summary.tierReached = moved.tier;
  sale.loyaltySummary = summary; sale.loyaltyProcessed = true; await saveSaleLoyalty(tx, sale);
}
// Undoes everything a refunded or cancelled bill did to the customer's rewards:
// wallet money used or earned, stamps, visits and the birthday reward.
// Mutates `sale`: loyaltySummary.reversed says what changed.
export async function reverseLoyaltyForSale({ sale, settings, actor, tx }) {
  const customerId = sale.customerId || sale.customer?.customerId;
  if (!customerId || !sale.loyaltyProcessed || sale.loyaltySummary?.reversed) return;
  const [customer] = await tx`select * from pos.customers where _id = ${customerId} for update`; if (!customer) return;
  const rows = await tx`select transaction_type, amount from pos.loyalty_transactions where sale_id = ${sale._id}`;
  const summary = sale.loyaltySummary || {}, current = customer.loyalty || {}, config = loyaltyConfig(settings);
  const total = (type) => rows.filter((row) => row.transactionType === type).reduce((sum, row) => sum + Number(row.amount), 0);

  // Bills from before visits were recorded on the sale: work it out from the
  // customer's last visit and the reward history.
  let visit = summary.visit || null;
  if (!visit && !("visit" in summary)) {
    const reward = total("VISIT_REWARD");
    const last = current.lastVisitDate && new Date(current.lastVisitDate).getTime() === new Date(sale.createdAt).getTime();
    if (reward || last) visit = { at: sale.createdAt, periodStart: current.visitPeriodStart, required: summary.visitRequired || config.visit.requiredVisits, reward, before: null };
  }
  // Another good bill the same day (a mistake billed again): the visit was
  // real, so hand it to that bill instead of taking it away.
  if (visit && !config.visit.countEverySale) {
    const day = businessDate(new Date(sale.createdAt)), range = dateBounds(day, day);
    const [other] = await tx`
      select _id from pos.sales
      where customer_id = ${customerId} and _id <> ${sale._id} and status = 'COMPLETED' and loyalty_processed
        and total >= ${config.visit.minimumBillAmount} and created_at >= ${range.$gte} and created_at < ${range.$lt}
      order by created_at limit 1`;
    if (other) {
      await tx`update pos.sales set loyalty_summary = loyalty_summary || ${{ visit }}::jsonb where _id = ${other._id}`;
      visit = null;
    }
  }
  // Has a later bill used up the stamp card this bill's stamp was on?
  const [spent] = summary.stampEarned ? await tx`
    select 1 from pos.loyalty_transactions t join pos.sales s on s._id = t.sale_id
    where t.customer_id = ${customerId} and t.transaction_type = 'STAMP_REWARD'
      and s._id <> ${sale._id} and s.status = 'COMPLETED' and s.created_at > ${sale.createdAt} limit 1` : [];

  const expired = await expiredSince(tx, customerId, sale, config);

  const birthdayUsed = summary.rewardsRedeemed?.includes("BIRTHDAY");
  const { loyalty, undone } = undoLoyalty(current, {
    walletUsed: summary.walletRedeemed || 0,
    // A birthday discount is a negative amount and never touched the wallet.
    walletEarned: (summary.cashbackEarned || 0) + Math.max(0, total("BIRTHDAY_REWARD")),
    stampEarned: Boolean(summary.stampEarned),
    walletExpired: expired.wallet,
    stampSpent: Boolean(spent) || expired.stamp,
    stampRewardUsed: Boolean(summary.rewardsRedeemed?.includes("STAMP")),
    stampRequired: summary.stampRequired || config.stamp.requiredPurchases,
    birthdayYear: birthdayUsed ? Number(businessDate(new Date(sale.createdAt)).slice(0, 4)) : null,
    visit,
  });
  await saveLoyalty(tx, customerId, loyalty);

  const entry = (fields) => record(tx, { customerId, saleId: sale._id, transactionType: "REFUND", status: "REVERSED", createdBy: actor._id, ...fields });
  const before = round(current.walletBalance), returned = round(before + undone.walletReturned);
  if (undone.walletReturned) await entry({ programType: "WALLET", amount: undone.walletReturned, balanceBefore: before, balanceAfter: returned, description: `Wallet money returned for ${sale.invoiceNumber}` });
  if (undone.walletTaken || undone.walletShort) await entry({ programType: "WALLET", amount: -undone.walletTaken, balanceBefore: returned, balanceAfter: loyalty.walletBalance, description: `Rewards reversed for ${sale.invoiceNumber}`, status: undone.walletShort ? "PENDING" : "REVERSED" });
  if (undone.stampRemoved) await entry({ programType: "STAMP", points: -1, description: `Stamp removed for ${sale.invoiceNumber}` });
  if (undone.rewardsReturned.includes("STAMP")) await entry({ programType: "STAMP", description: `Free drink reward returned for ${sale.invoiceNumber}` });
  if (undone.rewardsReturned.includes("BIRTHDAY")) await entry({ programType: "BIRTHDAY", description: `Birthday reward returned for ${sale.invoiceNumber}` });
  if (undone.visitRemoved) await entry({ programType: "VISIT_STREAK", description: `Visit removed for ${sale.invoiceNumber}` });

  sale.loyaltySummary = { ...summary, reversed: undone };
  await saveSaleLoyalty(tx, sale);
  await updateTiers(tx, config, customerId);
}
// Some items came back: wallet money and cashback go back in the same share as
// the bill shrank. Stamps, visits and used rewards stay, the visit still
// happened. Returns what to keep on the sale, so undoing the rest of the bill
// later only undoes the rest. `bill` is from refundTotals().
export async function reduceLoyaltyForSale({ sale, bill, settings, actor, tx }) {
  const customerId = sale.customerId || sale.customer?.customerId, summary = sale.loyaltySummary;
  if (!customerId) return null;
  const config = loyaltyConfig(settings), updateTier = () => updateTiers(tx, config, customerId);
  if (!sale.loyaltyProcessed || !summary || summary.reversed) return { summary, updateTier };
  const share = (value) => (sale.subtotal ? round((value || 0) * bill.subtotal / sale.subtotal) : 0);
  const walletRedeemed = Math.min(share(summary.walletRedeemed), bill.loyaltyDiscount), cashbackEarned = share(summary.cashbackEarned);
  const returned = round((summary.walletRedeemed || 0) - walletRedeemed), owed = round((summary.cashbackEarned || 0) - cashbackEarned);
  if (!returned && !owed) return { summary, updateTier };
  const [customer] = await tx`select * from pos.customers where _id = ${customerId} for update`;
  if (!customer) return { summary, updateTier };
  const loyalty = customer.loyalty || {}, before = round(loyalty.walletBalance);
  const expired = owed ? (await expiredSince(tx, customerId, sale, config)).wallet : false;
  const middle = round(before + returned), taken = expired ? 0 : Math.min(middle, owed), short = expired ? 0 : round(owed - taken), after = round(middle - taken);
  await saveLoyalty(tx, customerId, { ...loyalty, walletBalance: after, lifetimeRedeemed: Math.max(0, round((loyalty.lifetimeRedeemed || 0) - returned)), lifetimeEarned: Math.max(0, round((loyalty.lifetimeEarned || 0) - taken)) });
  const entry = (fields) => record(tx, { customerId, saleId: sale._id, transactionType: "REFUND", programType: "WALLET", createdBy: actor._id, ...fields });
  if (returned) await entry({ amount: returned, balanceBefore: before, balanceAfter: middle, status: "REVERSED", description: `Wallet money returned for items from ${sale.invoiceNumber}` });
  if (taken || short) await entry({ amount: -taken, balanceBefore: middle, balanceAfter: after, status: short ? "PENDING" : "REVERSED", description: `Cashback taken back for items from ${sale.invoiceNumber}` });
  return { summary: { ...summary, walletRedeemed, cashbackEarned, walletBalance: after }, undone: { walletReturned: returned, walletTaken: taken, walletShort: short }, updateTier };
}
export async function loyalty(request, action) {
  const user = await requireUser(); const url = new URL(request.url);
  if (action === "settings") { if (request.method === "GET") { const { getSettings } = await import("./settings.js"); return ok(loyaltyConfig(await getSettings())); } admin(user); const input = await body(request); const saved = await transaction(async (tx, current) => { const next = await saveSettingsData(tx, { loyalty: loyaltySettingsSchema.parse({ ...loyaltyConfig(current), ...input }) }); await updateTiers(tx, loyaltyConfig(next)); return next; }); return ok(loyaltyConfig(saved), "Loyalty settings saved"); }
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
  if (action === "customer" && request.method === "GET") { const [customer] = await sql`select * from pos.customers where _id = ${customerId}`; if (!customer) fail(404, "Customer not found"); const { getSettings } = await import("./settings.js"); const settings = await getSettings(); return ok({ customer, rewards: { ...rewardsFor(customer, settings), expiring: await expiringRewards(sql, customer, loyaltyConfig(settings)) } }); }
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
      // A reversal comes off the side it undoes: returned money was not redeemed,
      // taken-back rewards were not earned.
      sql`select coalesce(sum(amount) filter (where (amount > 0) <> (transaction_type = 'REFUND')), 0) as earned,
            coalesce(-sum(amount) filter (where (amount < 0) <> (transaction_type = 'REFUND') and transaction_type <> 'EXPIRED'), 0) as redeemed,
            coalesce(-sum(amount) filter (where transaction_type = 'EXPIRED'), 0) as expired
          from pos.loyalty_transactions`,
      sql`select _id, name, loyalty from pos.customers
          where (loyalty->>'walletBalance')::numeric > 0
          order by (loyalty->>'walletBalance')::numeric desc limit 10`,
      sql`select coalesce(sum(coalesce((loyalty->>'walletBalance')::numeric, 0)), 0) as amount,
            count(*) filter (where coalesce((loyalty->>'walletBalance')::numeric, 0) > 0) as customers
          from pos.customers`,
    ]);
    return ok({ summary: { earned: summary?.earned || 0, redeemed: summary?.redeemed || 0, expired: summary?.expired || 0, outstandingLiability: liability?.amount || 0, activeCustomers: liability?.customers || 0 }, topCustomers: top });
  }
  if (action === "adjust" && request.method === "POST") { admin(user); const input = await body(request); const amount = round(input.amount); if (!customerId || !Number.isFinite(amount) || amount <= 0 || !["ADD", "DEDUCT"].includes(input.direction) || !String(input.reason || "").trim()) fail(400, "A positive amount and reason are required"); const result = await transaction(async (tx) => { const [customer] = await tx`select * from pos.customers where _id = ${customerId} for update`; if (!customer) fail(404, "Customer not found"); const before = customer.loyalty?.walletBalance || 0; const delta = input.direction === "ADD" ? amount : -amount; if (before + delta < 0) fail(400, "Adjustment would make the wallet negative"); customer.loyalty = { ...(customer.loyalty || {}), walletBalance: round(before + delta), lifetimeEarned: round((customer.loyalty?.lifetimeEarned || 0) + (delta > 0 ? delta : 0)), lifetimeRedeemed: round((customer.loyalty?.lifetimeRedeemed || 0) + (delta < 0 ? -delta : 0)) }; await saveLoyalty(tx, customer._id, customer.loyalty); await record(tx, { customerId, transactionType: "ADJUSTMENT", programType: "MANUAL", amount: delta, balanceBefore: before, balanceAfter: customer.loyalty.walletBalance, description: input.reason.trim(), createdBy: user._id }); return customer.loyalty; }); return ok(result, "Loyalty balance adjusted"); }
  fail(404, "Loyalty endpoint not found");
}
