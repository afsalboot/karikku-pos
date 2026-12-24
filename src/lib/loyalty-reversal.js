// Takes one bill's effect off a customer's loyalty record when that bill is
// refunded or cancelled. The customer may have bought again since, so this
// removes only what the bill itself changed and never restores an old copy.
const round = (n) => Math.round((Number(n) || 0) * 100) / 100;
const at = (value) => (value ? new Date(value).getTime() : 0);

// `bill`:
//   walletUsed, walletEarned  money the bill took from / added to the wallet
//                             (the visit reward is in `visit.reward`)
//   walletExpired what the bill added has since expired, so there is nothing to take
//   stampEarned, stampRewardUsed, stampRequired
//   stampSpent    the card this stamp was on has since been used or has expired
//   birthdayYear  year whose birthday reward the bill used, or null
//   visit         { at, periodStart, required, reward, before } or null
export function undoLoyalty(current, bill) {
  const loyalty = { ...current };
  const undone = { walletReturned: 0, walletTaken: 0, walletShort: 0, stampRemoved: false, rewardsReturned: [], visitRemoved: false };

  // Stamps: take back the one earned here before handing back a used reward,
  // because a bill that uses a reward also starts the next card.
  if (bill.stampEarned && !bill.stampSpent) {
    const rewards = loyalty.availableStampRewards || 0, count = loyalty.stampCount || 0;
    if (loyalty.stampCarry > 0) { loyalty.stampCarry -= 1; undone.stampRemoved = true; }
    else if (rewards > 0) {
      loyalty.availableStampRewards = rewards - 1;
      if (rewards === 1) loyalty.stampCount = Math.max(0, count - 1);
      else loyalty.stampCarry = Math.max(0, count - 1);
      undone.stampRemoved = true;
    } else if (count > 0) { loyalty.stampCount = count - 1; undone.stampRemoved = true; }
  }
  if (bill.stampRewardUsed) {
    // Stamps collected since wait in stampCarry until the reward is used.
    if (!loyalty.availableStampRewards) {
      loyalty.stampCarry = loyalty.stampCount || 0;
      loyalty.stampCount = bill.stampRequired;
    }
    loyalty.availableStampRewards = (loyalty.availableStampRewards || 0) + 1;
    undone.rewardsReturned.push("STAMP");
  }

  if (bill.birthdayYear && loyalty.birthdayRewardUsedYear === bill.birthdayYear) {
    delete loyalty.birthdayRewardUsedYear;
    undone.rewardsReturned.push("BIRTHDAY");
  }

  const { visit } = bill;
  if (visit) {
    const samePeriod = at(visit.periodStart) === at(loyalty.visitPeriodStart);
    const count = loyalty.visitCount || 0;
    // A later streak reward already used this visit up.
    const spent = !visit.reward && at(loyalty.lastVisitRewardAt) > at(visit.at);
    if (samePeriod && !spent) {
      loyalty.visitCount = visit.reward ? visit.required - 1 : Math.max(0, count - 1);
      if (!loyalty.visitCount) loyalty.visitPeriodStart = null;
      undone.visitRemoved = true;
    }
    if (at(loyalty.lastVisitDate) === at(visit.at)) loyalty.lastVisitDate = visit.before?.lastVisitDate || null;
    if (visit.reward && at(loyalty.lastVisitRewardAt) === at(visit.at)) loyalty.lastVisitRewardAt = visit.before?.lastVisitRewardAt || null;
  }

  // Wallet: give back first, then take back, never below zero.
  undone.walletReturned = round(bill.walletUsed);
  const owed = bill.walletExpired ? 0 : round((bill.walletEarned || 0) + (visit?.reward || 0));
  const balance = round((loyalty.walletBalance || 0) + undone.walletReturned);
  undone.walletTaken = Math.min(balance, owed);
  undone.walletShort = round(owed - undone.walletTaken);
  loyalty.walletBalance = round(balance - undone.walletTaken);
  loyalty.lifetimeRedeemed = Math.max(0, round((loyalty.lifetimeRedeemed || 0) - undone.walletReturned));
  loyalty.lifetimeEarned = Math.max(0, round((loyalty.lifetimeEarned || 0) - undone.walletTaken));
  return { loyalty, undone };
}

// One plain sentence for the cashier, or "" when nothing changed.
export function undoneMessage(undone, formatCurrency) {
  if (!undone) return "";
  const parts = [
    undone.walletReturned > 0 && `${formatCurrency(undone.walletReturned)} returned to their wallet`,
    undone.walletTaken > 0 && `${formatCurrency(undone.walletTaken)} of earned rewards taken back`,
    undone.stampRemoved && "stamp removed",
    undone.rewardsReturned?.includes("STAMP") && "free drink reward returned",
    undone.rewardsReturned?.includes("BIRTHDAY") && "birthday reward returned",
    undone.walletShort > 0 && `${formatCurrency(undone.walletShort)} was already spent and could not be taken back`,
  ].filter(Boolean);
  const text = parts.join(", ");
  return text && `${text[0].toUpperCase()}${text.slice(1)}.`;
}
