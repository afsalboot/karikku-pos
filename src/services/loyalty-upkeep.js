// Keeps expiry and tiers up to date. Expired rewards are removed only when the
// register is opened for the day, so a balance never drops during a checkout.
import { businessDate } from "../lib/dates.js";
import { addDays, addMonths, expiredAmount, expiringSoon, shopDay, tierStart, walletLots } from "../lib/loyalty-rules.js";

const round = (n) => Math.round((Number(n) || 0) * 100) / 100;
const running = (config, program) => config.enabled && config[program].enabled;

// Every amount added to these wallets, and earnings taken back by refunds.
async function walletRows(q, customerIds) {
  const rows = await q`
    select customer_id, sale_id, created_at as at, amount, transaction_type
    from pos.loyalty_transactions
    where customer_id = any(${customerIds}) and (amount > 0 or (transaction_type = 'REFUND' and amount < 0))`;
  const byCustomer = new Map(customerIds.map((id) => [id, []]));
  for (const row of rows)
    byCustomer.get(row.customerId).push({ saleId: row.saleId, at: row.at, amount: Number(row.amount), taken: Number(row.amount) < 0, returned: row.transactionType === "REFUND" });
  return byCustomer;
}
// When each waiting free drink was unlocked: no stamps are collected while one
// is waiting, so it is the latest stamp, or the refund that handed it back.
async function rewardDates(q, customerIds) {
  const rows = await q`
    select customer_id, max(created_at) as at from pos.loyalty_transactions
    where customer_id = any(${customerIds}) and program_type = 'STAMP'
      and (transaction_type = 'STAMP_EARNED' or (transaction_type = 'REFUND' and points = 0))
    group by customer_id`;
  return new Map(rows.map((row) => [row.customerId, row.at]));
}

// { wallet: { amount, by } | null, stamp: { by } | null } for one customer.
// The free drink always has its date; wallet money only when it is close.
export async function expiringRewards(q, customer, config) {
  const loyalty = customer.loyalty || {}, today = businessDate(), result = { wallet: null, stamp: null };
  if (loyalty.enabled === false) return result;
  if (running(config, "wallet") && config.wallet.expiryMonths && loyalty.walletBalance > 0) {
    const rows = (await walletRows(q, [customer._id])).get(customer._id);
    result.wallet = expiringSoon(walletLots(loyalty.walletBalance, rows, config.wallet.expiryMonths), today);
  }
  if (running(config, "stamp") && config.stamp.expiryDays && loyalty.availableStampRewards > 0) {
    const at = (await rewardDates(q, [customer._id])).get(customer._id);
    if (at) result.stamp = { by: addDays(shopDay(at), config.stamp.expiryDays) };
  }
  return result;
}

export async function expireRewards(tx, config, actor) {
  const today = businessDate();
  const save = async (customer, loyalty, entry) => {
    await tx`update pos.customers set loyalty = ${loyalty}::jsonb where _id = ${customer._id}`;
    await tx`insert into pos.loyalty_transactions ${tx({ customerId: customer._id, transactionType: "EXPIRED", status: "EXPIRED", createdBy: String(actor._id), ...entry })}`;
    customer.loyalty = loyalty;
  };
  if (running(config, "wallet") && config.wallet.expiryMonths) {
    // Only wallets with a credit old enough to matter.
    const before = new Date(`${addDays(addMonths(today, -config.wallet.expiryMonths), 3)}T00:00:00+05:30`);
    const customers = await tx`
      select _id, loyalty from pos.customers c
      where (loyalty->>'walletBalance')::numeric > 0 and coalesce((loyalty->>'enabled')::boolean, true)
        and exists (select 1 from pos.loyalty_transactions t where t.customer_id = c._id and t.amount > 0 and t.created_at < ${before})
      for update`;
    const rows = customers.length ? await walletRows(tx, customers.map((c) => c._id)) : null;
    for (const customer of customers) {
      const { loyalty } = customer, balance = round(loyalty.walletBalance);
      const amount = expiredAmount(walletLots(balance, rows.get(customer._id), config.wallet.expiryMonths), today);
      if (!amount) continue;
      const left = round(balance - amount);
      await save(customer, { ...loyalty, walletBalance: left, lifetimeExpired: round((loyalty.lifetimeExpired || 0) + amount) },
        { programType: "WALLET", amount: -amount, balanceBefore: balance, balanceAfter: left, description: `Wallet money not used within ${config.wallet.expiryMonths} months` });
    }
  }
  if (running(config, "stamp") && config.stamp.expiryDays) {
    const customers = await tx`
      select _id, loyalty from pos.customers
      where (loyalty->>'availableStampRewards')::int > 0 and coalesce((loyalty->>'enabled')::boolean, true)
      for update`;
    const dates = customers.length ? await rewardDates(tx, customers.map((c) => c._id)) : null;
    for (const customer of customers) {
      const at = dates.get(customer._id);
      if (!at || addDays(shopDay(at), config.stamp.expiryDays) >= today) continue;
      // The next card starts, as it does when the drink is used.
      await save(customer, { ...customer.loyalty, availableStampRewards: 0, stampCount: customer.loyalty.stampCarry || 0, stampCarry: 0 },
        { programType: "STAMP", description: `Free drink not used within ${config.stamp.expiryDays} days` });
    }
  }
}

// Money that expired cannot be taken back again when its bill is refunded.
export async function expiredSince(tx, customerId, sale, config) {
  const rows = await tx`
    select distinct program_type from pos.loyalty_transactions
    where customer_id = ${customerId} and transaction_type = 'EXPIRED' and created_at > ${sale.createdAt}`;
  const has = (type) => rows.some((row) => row.programType === type);
  return {
    wallet: has("WALLET") && Boolean(config.wallet.expiryMonths) && addMonths(shopDay(sale.createdAt), config.wallet.expiryMonths) < businessDate(),
    stamp: has("STAMP"),
  };
}

export async function tierSpend(q, customerId) {
  const [{ spent }] = await q`
    select coalesce(sum(total), 0) as spent from pos.sales
    where customer_id = ${customerId} and status = 'COMPLETED' and created_at >= ${tierStart()}`;
  return Number(spent);
}
// Sets the tier from the last 12 months of paid bills, for one customer or all.
export async function updateTiers(tx, config, customerId = null) {
  if (!config.enabled || !config.tiers.enabled) return [];
  const { silverSpend, goldSpend } = config.tiers;
  return tx`
    update pos.customers c set loyalty = jsonb_set(c.loyalty, '{tier}', to_jsonb(n.tier))
    from (
      select k._id, case when coalesce(sum(s.total), 0) >= ${goldSpend}::numeric then 'Gold'
          when coalesce(sum(s.total), 0) >= ${silverSpend}::numeric then 'Silver' else 'Bronze' end as tier
      from pos.customers k
      left join pos.sales s on s.customer_id = k._id and s.status = 'COMPLETED' and s.created_at >= ${tierStart()}
      ${customerId ? tx`where k._id = ${customerId}` : tx``}
      group by k._id
    ) n
    where n._id = c._id and coalesce(c.loyalty->>'tier', 'Bronze') <> n.tier
    returning c._id, n.tier`;
}

// Runs when the register is opened. A problem here must never stop the shop
// from opening, so it has its own savepoint.
export async function dailyLoyaltyUpkeep(tx, config, actor) {
  try {
    await tx.savepoint(async (step) => {
      await expireRewards(step, config, actor);
      await updateTiers(step, config);
    });
  } catch (error) {
    console.error("Loyalty upkeep failed; it runs again at the next opening", error);
  }
}
