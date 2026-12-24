import { CalendarDays, Check, ChevronDown, ChevronUp, Gift, Ticket, WalletCards } from "lucide-react";
import DateInput from "@/components/ui/date-input";
import { useEffect, useId, useState } from "react";
import { formatCurrency as currency } from "@/lib/client";
import { birthdayProofSchema } from "@/lib/validation";
import { businessDate, shortDate } from "@/lib/dates";
import { alert, badge, btn, checkbox, control, cx, label as fieldLabel, skeleton, textBtn } from "@/components/ui/kit";

const progressBar = "h-2.5 w-full appearance-none overflow-hidden rounded-full bg-surface-3 [&::-webkit-progress-bar]:bg-surface-3 [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-brand [&::-moz-progress-bar]:bg-brand";
const emptyBox = "flex flex-col items-start gap-3 rounded-control bg-surface-2 px-3.5 py-3 text-[13px] text-fg-2";

function BirthdayProof({ pending, blocked, onApply }) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [checked, setChecked] = useState(false);
  const parsed = birthdayProofSchema.safeParse({ dateOfBirth: date, checked: true });
  return <div className="mt-3 flex flex-col gap-3">
    {!open ? <button className={btn("secondary")} type="button" disabled={pending} onClick={() => setOpen(true)}>Verify birthday</button> : <>
      <label className={fieldLabel}>Date of birth on proof<DateInput type="date" value={date} max={businessDate()} onChange={event => setDate(event.target.value)} /></label>
      {date && !parsed.success && <p className={alert("danger")} role="alert">{parsed.error.issues[0].message}</p>}
      <label className="flex items-start gap-2.5 text-[13px] text-fg"><input type="checkbox" className={cx(checkbox, "mt-0.5")} checked={checked} onChange={event => setChecked(event.target.checked)} />I checked the customer&apos;s birthday proof</label>
      <small className="text-xs text-fg-3">Used for this sale only. The birthday is not saved to the customer profile.</small>
      {blocked && <p className={alert("danger")}>{blocked}</p>}
      <button type="button" className={btn("primary")} disabled={pending || !checked || !parsed.success || Boolean(blocked)} onClick={() => onApply({dateOfBirth:date,checked:true})}>Verify &amp; Apply</button>
    </>}
  </div>;
}

function Skeleton() {
  return <div className="flex flex-col gap-3" role="status" aria-label="Loading loyalty information">
    <div className={cx(skeleton, "h-14")} /><div className={cx(skeleton, "h-16")} /><div className={cx(skeleton, "h-28")} /><span className={cx(skeleton, "h-4 w-2/3")} /><div className={cx(skeleton, "h-24")} />
  </div>;
}

function Progress({ value, total, label }) {
  return <div className="mt-3 flex flex-col gap-1.5">
    <div className="flex justify-between text-xs text-fg-2"><span>{label}</span><b className="font-semibold text-fg">{value} / {total}</b></div>
    <progress className={progressBar} aria-label={label} value={Math.min(value, total)} max={total} />
  </div>;
}

function Reward({ icon: Icon, title, description, applied, selected, available, blocked, onApply, children, pending }) {
  return <article className={cx("rounded-card border p-3.5 transition-colors", applied ? "border-brand/40 bg-brand-soft" : "border-line bg-surface")}>
    <header className="flex items-center gap-2.5"><span className="inline-grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-fg"><Icon size={17} /></span><h4 className="m-0 flex-1 text-sm font-semibold">{title}</h4>
      {available && <span className={badge(applied ? "brand" : selected ? "info" : "neutral")}>{applied ? <><Check size={12} />Applied</> : selected ? "Selected" : "Available"}</span>}
    </header>
    <p className="mt-2 text-[13px] text-fg-2">{description}</p>
    <div className="flex flex-col gap-1 text-xs text-fg-3 empty:hidden">{children}</div>
    {available && <div className="mt-3 flex flex-col gap-2">
      <button type="button" className={cx(btn(selected ? "secondary" : "primary", "sm"), "self-start")} disabled={pending || (!selected && Boolean(blocked))} onClick={onApply} aria-label={`${selected ? "Remove" : "Apply"} ${title}`}>
        {selected ? "Remove" : "Apply Reward"}
      </button>
      {blocked && !applied && <small className="text-xs text-warning">{blocked}</small>}
    </div>}
  </article>;
}

export default function LoyaltyPanel({ customer, member, configResult, selection, setLoyalty, preview, maximum, walletError, totals, checkoutTotals, subtotal, pending, clearLoyalty, onSelectCustomer }) {
  const [expanded, setExpanded] = useState(true);
  const bodyId = useId();
  const config = configResult.data;
  const rewards = member.data?.rewards;
  const profile = member.data?.customer;
  const progress = profile?.loyalty || {};
  const loading = member.loading || configResult.loading;
  const failed = member.error || configResult.error;
  const ready = rewards?.enabled && config?.enabled;
  const stampAvailable = Boolean(config?.stamp.enabled && rewards?.stamp?.available && subtotal > 0);
  const birthdayAvailable = Boolean(config?.birthday.enabled && (rewards?.birthday || selection.birthdayProof) && (subtotal > 0 || config.birthday.rewardType === "WALLET"));
  const selectedReward = selection.stampReward || selection.birthdayReward;
  const canCombineWallet = config?.allowRewardStacking || config?.wallet.allowWithOtherRewards;
  const rewardBlock = (other) => other
    ? "Birthday and Digital Stamp rewards cannot be combined. Remove the applied reward first."
    : selection.walletAmount > 0 && !canCombineWallet
      ? "Remove wallet use to apply this reward. Settings do not allow this combination."
      : "";
  const applied = (key) => Boolean(selection[key] && preview.data?.used?.includes(key === "stampReward" ? "STAMP" : "BIRTHDAY"));
  const updateReward = (key) => setLoyalty((current) => ({ ...current, [key]: !current[key], ...(key === "birthdayReward" && current.birthdayReward ? {birthdayProof:undefined} : {}) }));
  const walletMessage = walletError === "maximum" ? `You can use up to ${currency(maximum)} from this wallet.`
    : walletError === "minimum" ? `Use at least ${currency(config.wallet.minimumRedemption)}, or enter 0.` : walletError;
  const birthdayDescription = rewards?.birthday || config?.birthday;
  const birthdayValue = birthdayDescription?.rewardType === "PERCENTAGE_DISCOUNT"
    ? `${birthdayDescription.rewardValue}% off this purchase`
    : `${currency(birthdayDescription?.rewardValue || 0)} ${birthdayDescription?.rewardType === "WALLET" ? "wallet credit after this sale" : "off this purchase"}`;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const periodEnd = progress.visitPeriodStart && config ? new Date(progress.visitPeriodStart).getTime() + config.visit.periodDays * 86400000 : null;
  const activePeriod = periodEnd && periodEnd > now;
  const visits = activePeriod ? progress.visitCount || 0 : 0;
  const days = activePeriod ? Math.ceil((periodEnd - now) / 86400000) : config?.visit.periodDays;
  const rewardCooldown = config?.visit.oneRewardPerPeriod && progress.lastVisitRewardAt
    ? Math.max(0, Math.ceil((new Date(progress.lastVisitRewardAt).getTime() + config.visit.periodDays * 86400000 - now) / 86400000)) : 0;
  const stampCount = Math.min(progress.stampCount || 0, config?.stamp.requiredPurchases || 1);
  const availableCount = Number(stampAvailable) + Number(birthdayAvailable);
  const hasUpcoming = config?.visit.enabled || (config?.stamp.enabled && !stampAvailable) || (config?.birthday.enabled && !birthdayAvailable);

  // Walk-in: one compact row instead of an empty panel.
  if (!customer.customerId)
    return <aside className="loyalty-panel flex min-w-0 flex-wrap items-center gap-3 rounded-card border border-line bg-surface p-3.5" aria-labelledby="checkout-loyalty-title">
      <span className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-warning-soft text-warning" aria-hidden="true"><Gift size={19} /></span>
      <div className="min-w-0 flex-1 basis-40">
        <h2 id="checkout-loyalty-title" className="m-0 text-[14px] font-bold">Loyalty</h2>
        <p className="text-[12.5px] text-fg-2">Add a saved customer to use their wallet and rewards.</p>
      </div>
      {onSelectCustomer && <button type="button" className={btn("secondary", "sm")} onClick={onSelectCustomer}>Select customer</button>}
    </aside>;
  return <aside className="loyalty-panel min-w-0 overflow-hidden rounded-card border border-line bg-surface" aria-labelledby="checkout-loyalty-title">
    <header className="px-3.5 py-3">
      <h2 id="checkout-loyalty-title" className="m-0"><button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 text-[15px] font-bold text-fg" aria-label={expanded ? "Collapse Loyalty" : "Expand Loyalty"} aria-expanded={expanded} aria-controls={bodyId} onClick={() => setExpanded(value => !value)}><span>Loyalty</span>{expanded ? <ChevronUp size={19} /> : <ChevronDown size={19} />}</button></h2>
      <p className="text-[12px] text-fg-2">{!expanded && (walletError || preview.error || failed) ? "Expand to review loyalty information" : !expanded && preview.data && (preview.data.wallet > 0 || preview.data.used?.length) ? `Wallet used: ${currency(preview.data.wallet)} · ${preview.data.used.length} reward(s) applied` : "Rewards and wallet for this sale"}</p>
    </header>
    <fieldset id={bodyId} className="m-0 flex min-w-0 flex-col gap-3 border-0 border-t border-line-soft p-3.5" hidden={!expanded} disabled={pending}>
      {!customer.customerId ? <div className={emptyBox}><p>Select a customer to view and redeem rewards.</p>{onSelectCustomer && <button type="button" className={btn("secondary")} onClick={onSelectCustomer}>Select customer</button>}</div>
        : loading ? <Skeleton />
        : failed ? <div className={emptyBox} role="alert"><p>Unable to load loyalty information.</p><button type="button" className={btn("secondary")} onClick={() => { member.refresh(); configResult.refresh(); }}>Try Again</button><button type="button" className={textBtn} onClick={clearLoyalty}>Continue without loyalty</button></div>
        : !ready ? <div className={emptyBox}><p>Loyalty is not active for this customer.</p><button type="button" className={textBtn} onClick={clearLoyalty}>Continue without loyalty</button></div>
        : <>
          <div className="flex items-center gap-3 rounded-control bg-surface-2 p-3"><span className="inline-grid size-10 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold text-on-brand" aria-hidden="true">{(profile.name || customer.name).slice(0, 1).toUpperCase()}</span><div className="min-w-0 flex-1"><strong className="block truncate text-sm">{profile.name || customer.name}</strong>{rewards.tier && <small className="text-xs text-fg-3">{rewards.tier} Member</small>}</div>{rewards.tier && <span className={badge("brand")}>{rewards.tier}</span>}</div>
          {rewards.expiring?.wallet && <p className={alert("warning")} role="status">{currency(rewards.expiring.wallet.amount)} in this wallet expires soon. Use it by {shortDate(rewards.expiring.wallet.by)}.</p>}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(90px,1fr))] gap-2 [&>div]:flex [&>div]:flex-col [&>div]:gap-1 [&>div]:rounded-control [&>div]:bg-surface-2 [&>div]:p-3 [&_span]:text-[11px] [&_span]:text-fg-3 [&_b]:text-[15px] [&_b]:font-bold">
            <div><span>Wallet</span><b>{currency(rewards.wallet)}</b></div>
            <div><span>Available rewards</span><b>{availableCount}</b></div>
            {config.stamp.enabled && <div><span>Stamps</span><b>{stampCount}/{config.stamp.requiredPurchases}</b></div>}
          </div>
          {config.wallet.enabled && <section className="flex flex-col gap-2.5 rounded-card border border-line bg-surface-2 p-3.5" aria-labelledby="loyalty-wallet-heading">
            <header className="flex items-center justify-between gap-2"><h3 id="loyalty-wallet-heading" className="m-0 flex items-center gap-2 text-sm font-semibold"><WalletCards size={17} className="text-brand-fg" />Wallet balance</h3><strong className="text-base">{currency(rewards.wallet)}</strong></header>
            <p className="text-xs text-fg-2">{maximum > 0 ? "Available to use on this sale" : "No wallet amount usable on this sale"}</p>
            <label htmlFor="loyalty-wallet-input" className="text-[13px] font-semibold">Use wallet</label>
            <div className="flex gap-2"><div className="relative min-w-0 flex-1"><span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-fg-3">₹</span><input id="loyalty-wallet-input" className={cx(control, "pl-7 aria-invalid:border-danger")} type="text" inputMode="decimal" placeholder="0.00" maxLength={16} value={selection.walletInput} aria-invalid={Boolean(walletError)} aria-describedby="loyalty-wallet-limits loyalty-wallet-error" onChange={(e) => {
              const value = e.target.value;
              setLoyalty((current) => ({ ...current, walletInput: value, walletAmount: /^\d+(\.\d{0,2})?$/.test(value) ? Number(value) : 0 }));
            }} /></div><button className={btn("secondary")} type="button" disabled={maximum <= 0} onClick={() => setLoyalty((current) => ({ ...current, walletInput: maximum.toFixed(2), walletAmount: maximum }))}>Use all</button></div>
            <div id="loyalty-wallet-limits" className="flex justify-between gap-2 text-xs text-fg-2 [&_b]:font-semibold [&_b]:text-fg"><span>Available: {currency(rewards.wallet)}</span><b>Maximum now: {currency(maximum)}</b></div>
            {selectedReward && !canCombineWallet ? <small className="text-xs text-warning">Wallet cannot be combined with this reward.</small> : <small className="text-xs text-fg-3">Use wallet for up to {config.wallet.maximumRedemptionPercent}% of the bill{config.wallet.minimumRedemption > 0 ? ` · minimum ${currency(config.wallet.minimumRedemption)}` : ""}.</small>}
            <p id="loyalty-wallet-error" className={cx(alert("danger"), "empty:hidden")} role={walletError ? "alert" : undefined}>{walletMessage}</p>
            <dl className="m-0 flex flex-col gap-1.5 border-t border-line pt-3 text-xs text-fg-2 [&>div]:flex [&>div]:justify-between [&_dd]:m-0 [&>div:last-child]:mt-1 [&>div:last-child]:text-sm [&>div:last-child]:font-bold [&>div:last-child]:text-fg" aria-live="polite"><div><dt>Sale total</dt><dd>{currency(totals?.total)}</dd></div>{preview.data?.promotional > 0 && <div><dt>Loyalty reward</dt><dd>−{currency(preview.data.promotional)}</dd></div>}<div><dt>Wallet used</dt><dd>−{currency(preview.data?.wallet || 0)}</dd></div>{totals?.tax.enabled && preview.data && <div><dt>Tax reduction</dt><dd>−{currency(totals.tax.amount - checkoutTotals.tax.amount)}</dd></div>}<div><dt>Amount to pay</dt><dd>{currency(checkoutTotals?.total)}</dd></div></dl>
          </section>}
          <section className="flex flex-col gap-2.5"><h3 className="m-0 flex items-center gap-2 text-sm font-semibold">Available Rewards <span className={badge("brand")}>{availableCount}</span></h3>
            {!availableCount && <p className="text-[13px] text-fg-3">No rewards available for this sale</p>}
            {stampAvailable && <Reward icon={Ticket} title="Digital Stamp Card" description={`Free item reward up to ${currency(rewards.stamp.maximumValue)}${rewards.expiring?.stamp ? ` · use by ${shortDate(rewards.expiring.stamp.by)}` : ""}`} available selected={selection.stampReward} applied={applied("stampReward")} blocked={rewardBlock(selection.birthdayReward)} pending={pending || preview.loading} onApply={() => updateReward("stampReward")}>
              {applied("stampReward") && <small className="font-semibold text-brand-fg">Free item discount: −{currency(preview.data.promotional)}</small>}
            </Reward>}
            {birthdayAvailable && <Reward icon={Gift} title="Birthday Reward" description={birthdayValue} available selected={selection.birthdayReward} applied={applied("birthdayReward")} blocked={rewardBlock(selection.stampReward)} pending={pending || preview.loading} onApply={() => updateReward("birthdayReward")}>
              {applied("birthdayReward") && <small className="font-semibold text-brand-fg">{birthdayDescription.rewardType === "WALLET" ? "Credit will be added when the sale completes." : `Birthday discount: −${currency(preview.data.promotional)}`}</small>}
              {selection.birthdayProof && <small>Birthday proof checked for this sale</small>}
            </Reward>}
          </section>
          {hasUpcoming && <section className="flex flex-col gap-2.5"><h3 className="m-0 text-sm font-semibold">Upcoming Rewards</h3>
            {config.stamp.enabled && !stampAvailable && <Reward icon={Ticket} title="Digital Stamp Card" description={rewards.stamp?.available ? "Add items to use your available reward" : `${Math.max(0, config.stamp.requiredPurchases - stampCount)} eligible purchases to unlock a reward`}><Progress value={stampCount} total={config.stamp.requiredPurchases} label="Stamps" /></Reward>}
            {config.visit.enabled && <Reward icon={CalendarDays} title="Visit Streak" description={rewardCooldown ? `Reward credited to wallet · next reward in ${rewardCooldown} days` : `${Math.max(0, config.visit.requiredVisits - visits)} more visits within ${days} days`}><Progress value={visits} total={config.visit.requiredVisits} label="Visits" /><small>{currency(config.visit.rewardAmount)} wallet credit · awarded automatically</small></Reward>}
            {config.birthday.enabled && !birthdayAvailable && <Reward icon={Gift} title="Birthday Reward" description={progress.birthdayRewardUsedYear === Number(businessDate().slice(0, 4)) ? "Already used this year" : !profile.dateOfBirth ? "Apply after checking birthday proof" : "Not active for this sale"}>
              {!profile.dateOfBirth && progress.birthdayRewardUsedYear !== Number(businessDate().slice(0, 4)) && <BirthdayProof pending={pending || preview.loading} blocked={rewardBlock(selection.stampReward)} onApply={birthdayProof => setLoyalty(current => ({...current,birthdayProof,birthdayReward:true}))} />}
            </Reward>}
          </section>}
          {!availableCount && !hasUpcoming && <p className="text-[13px] text-fg-3">No rewards yet. Complete qualifying purchases to earn wallet cashback.</p>}
          {preview.loading && <div className={cx(skeleton, "h-10")} role="status" aria-label="Updating loyalty totals" />}
          {preview.error && <div className={cx(alert("danger"), "flex flex-col gap-2")} role="alert"><p>{preview.error}</p><button type="button" className={textBtn} onClick={clearLoyalty}>Remove rewards and continue</button></div>}
          {progress.lifetimeEarned > 0 && <small className="text-xs text-fg-3">Lifetime rewards earned: {currency(progress.lifetimeEarned)}</small>}
        </>}
    </fieldset>
  </aside>;
}
