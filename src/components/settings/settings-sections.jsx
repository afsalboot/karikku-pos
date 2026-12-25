"use client";
import { useState } from "react";
import BackupSettings from "./backup-settings";
import { Award, Banknote, CalendarDays, ChevronDown, CreditCard, Download, Eye, Gift, MonitorUp, Printer, RotateCcw, Smartphone, Ticket, WalletCards } from "lucide-react";
import { toast } from "sonner";
import { formatCurrency as money } from "@/lib/client";
import { SettingsCard as Card, FormField as Field, ToggleRow, Switch, ChoiceCards, useSettingsDraft } from "./settings-ui";
import { btn } from "@/components/ui/kit";
import { screensOn } from "@/lib/settings-config";
import PrinterCard from "@/components/printer-card";
import { HappyHourSettings } from "./settings-offers";
const receiptToggles=[["showLogo","Shop logo","At the top"],["showCustomer","Customer’s name and phone","When a customer is added to the bill"],["showCashier","Cashier’s name","Who made the bill"],["showPayment","How it was paid","Cash, UPI, card or split"],["showLoyalty","Rewards","Cashback and stamps the customer earned"]];
export function InvoiceSettings({preview,onPreview}) {
 const {draft}=useSettingsDraft(),last=draft.lastIssuedSequence||0,prefix=draft.invoicePrefix||"";
 return <>
  <Card title="Bill number" description="How the number on each new bill looks.">
   <div className="sm-grid">
    <Field path="invoicePrefix" label="Starts with" help="Letters, numbers and - only. For example, INV-" max={12}/>
    <Field path="invoiceNumberFormat" label="Style" options={[["SEQUENCE","Number only, like "+prefix+"000001"],["DATE_SEQUENCE","Date and number"],["DATETIME_SEQUENCE","Date, time and number"]]}/>
    <Field path="invoiceSequencePadding" label="Length of the number" type="number" options={[1,2,3,4,5,6].map(n=>[n,(n===1?"1 digit":n+" digits")+", like "+String(1).padStart(n,"0")])}/>
    <Field path="startingNumber" label="Next number" type="number" min={last+1} max={999999999} step={1} help={last?"The last bill was number "+last+", so this must be higher.":"No bills yet. Start from any number."}/>
   </div>
   <div className="sm-invoice-preview"><small>Your next bill will be</small><strong>{preview}</strong><span>Old bills keep their numbers</span></div>
  </Card>
  <Card title="Shown on the receipt" description="The paper size, copies and automatic printing are in Printing.">
   {receiptToggles.map(([key,label,note])=><ToggleRow key={key} path={"receipt."+key} label={label} description={note}/>)}
   <div className="sm-ruled"><Field path="receiptFooter" label="Message at the bottom" help="For example, Thank you. Visit again!" max={300}/></div>
   <button type="button" className={btn("secondary")} onClick={onPreview}><Eye size={16} aria-hidden="true"/>See a sample receipt</button>
  </Card>
 </>;
}
export function KitchenSettings() {
 const {draft}=useSettingsDraft();
 return <Card title="Tokens and kitchen ticket" description="A number to call each order by, and a slip for whoever makes the drinks.">
  <ToggleRow path="kitchen.tokens" label="Token numbers" description="Numbers each order from 1 every business day. Shown after payment and printed on the receipt."/>
  <ToggleRow path="kitchen.ticket" label="Kitchen ticket" description="A slip with the items, sizes, add-ons and notes, and no prices. Print it after a sale or again from Sales."/>
  <ToggleRow path="kitchen.autoPrint" label="Print the ticket automatically" description="Prints after every sale. Leave it off to print only when you need one." disabled={!draft.kitchen.ticket} why="Turn on Kitchen ticket first."/>
 </Card>;
}
// Each opens on its own device, signed in with any staff account.
export function ScreenSettings() {
 const {draft,saved}=useSettingsDraft(),on=screensOn(saved.kitchen),{tokens,screen}=draft.kitchen;
 const links=[on.kitchen&&["/kitchen","Kitchen screen"],on.orders&&["/orders-ready","“Order ready” screen"],on.customer&&["/customer-display","Customer display"],on.menu&&["/menu-book","Menu book"]].filter(Boolean);
 return <Card title="Extra screens" description="Turn on a screen and save. Then sign in on the other tablet, phone or TV and open it there. Use a separate staff account for it, because logging out signs that account out everywhere.">
  <ToggleRow path="kitchen.screen" label="Kitchen screen" description="New orders show on a tablet where the drinks are made. Tap Ready when one is done."/>
  <ToggleRow path="kitchen.orderScreen" label="“Order ready” screen" description="Shows customers which token numbers are being made and which to collect." disabled={!(tokens&&screen)} why={"Turn on "+[!screen&&"Kitchen screen above",!tokens&&"Token numbers in Tokens and kitchen"].filter(Boolean).join(", and ")+" first."}/>
  {tokens&&screen&&draft.kitchen.orderScreen&&<Field path="kitchen.sayTimes" label="Say each ready number" type="number" options={[[1,"Once"],[2,"Twice"],[3,"Three times"]]} help="When saying numbers aloud is turned on, on the “Order ready” screen. Tap a number there to call it again."/>}
  <ToggleRow path="kitchen.customerDisplay" label="Customer display" description="Faces the customer: their items, the total, the UPI QR code and their token number."/>
  <ToggleRow path="kitchen.menuBook" label="Menu book" description="Your menu as a book on a tablet or phone. Customers swipe to turn the pages. Tap the arrows icon on it to fill the whole screen. Prices, offers and sold out items stay up to date."/>
  {draft.kitchen.menuBook&&<ToggleRow path="kitchen.menuOrder" label="Order from the menu book" description="Customers tap what they want and send it. You accept it on the Orders page, like orders from the QR codes. Turn off to only show the menu."/>}
  {links.length>0&&<div className="flex flex-wrap gap-2.5">{links.map(([href,label])=><a key={href} href={href} target="_blank" rel="noopener" className={btn("secondary")}><MonitorUp size={16} aria-hidden="true"/>Open {label}</a>)}</div>}
 </Card>;
}
export function CheckoutSettings() {
 const {draft}=useSettingsDraft();
 return <>
  <Card title="Adding items">
   <div className="sm-grid">
    <Field path="checkout.defaultQuantity" label="Quantity added with one tap" type="number" min={1} max={999} step={1}/>
    <Field path="checkout.customerPrompt" label="Customer’s name and phone" options={[["NEVER","Don’t ask"],["OPTIONAL","Ask, but it can be skipped"],["REQUIRED","Always needed to finish a sale"]]}/>
   </div>
   <ToggleRow path="checkout.allowCustomQuantity" label="Let cashiers change the quantity" description="When off, every tap adds the quantity above."/>
   <ToggleRow path="checkout.allowItemNotes" label="Notes on items" description="Such as “less sugar” or “no ice”."/>
  </Card>
  <Card title="Taking payment">
   <ChoiceCards path="checkout.payLater" label="When do counter customers pay?" choices={[[false,"Before serving","They pay first, then the kitchen gets the order."],[true,"After serving","New sale also gets a “Send to kitchen, pay later” button. Unpaid orders wait under Not paid, on every device."]]}/>
   {draft.checkout.payLater&&!draft.kitchen.tokens&&<p className="text-[13.5px] text-fg-2">Turn on Token numbers in Tokens and kitchen too, so each unpaid order is easy to find.</p>}
   <ToggleRow path="checkout.cashAmountEntry" label="Work out the change" description="The cashier types the cash received. For example, ₹500 for a ₹320 bill: give back ₹180."/>
   <ToggleRow path="checkout.splitPayment" label="Split payment" description="Pay one bill in two ways, like part cash and part UPI. Needs two ways to pay turned on in Payments."/>
  </Card>
  <Card title="After a sale" description="To print every receipt by itself, go to Printing.">
   <ToggleRow path="checkout.showSuccess" label="Show the “Sale complete” window" description="With the total, the change and a print button. When off, only a short message shows."/>
   <ToggleRow path="checkout.returnToNewSale" label="Show all products again" description="Clears the search and category for the next customer. When off, the same products stay on the screen."/>
  </Card>
 </>;
}
export function PaymentSettings() {
 const {draft,set}=useSettingsDraft();const [error,setError]=useState("");
 function change(method,enabled){const next=enabled?[...draft.paymentMethods,method]:draft.paymentMethods.filter(m=>m!==method);if(!next.length){setError("Keep at least one way to pay turned on.");return;}setError("");set("paymentMethods",next);}
 return <Card title="Ways to pay" description="Cashiers can choose only the ones that are on.">{[["Cash",Banknote,"At the counter"],["UPI",Smartphone,"Google Pay, PhonePe, Paytm and other UPI apps"],["Card",CreditCard,"Debit and credit cards, on your card machine"]].map(([method,Icon,description])=><div key={method} className="sm-payment" data-setting={method.toLowerCase()}><Icon size={22}/><div><strong>{method==="UPI"?"UPI / GPay":method}</strong><small>{description}</small></div><span className="sm-toggle-status" aria-hidden="true">{draft.paymentMethods.includes(method)?"On":"Off"}</span><Switch label={"Accept "+method} checked={draft.paymentMethods.includes(method)} onChange={value=>change(method,value)}/></div>)}{error&&<p className="sm-error" role="alert">{error}</p>}{draft.paymentMethods.includes("UPI")&&<div className="sm-grid"><Field path="upiId" label="Your UPI ID" help="Like karikku@okaxis. New sale then shows a QR code with the exact amount to pay. Leave it empty for no QR code." max={100}/></div>}</Card>;
}
export function DiscountSettings() {
 const {draft,set,errors}=useSettingsDraft(),{types,maximumPercentage}=draft.discounts,percent=Math.min(10,Number(maximumPercentage)||0);
 return <><Card title="Discounts on a bill" description="What staff can take off when they make a bill.">
  <ToggleRow path="discountEnabled" label="Allow discounts" description="When off, no discount can be given in New sale."/>
  {draft.discountEnabled&&<>
   <div className="sm-discount-types" data-setting="discounts.types"><strong>Kinds of discount</strong>{[["percentage","Percent (%)"],["fixed","Rupees (₹)"]].map(([key,label])=><label key={key}><input type="checkbox" checked={types.includes(key)} onChange={e=>set("discounts.types",e.target.checked?[...types,key]:types.filter(v=>v!==key))}/>{label}</label>)}{errors["discounts.types"]&&<small className="sm-error">{errors["discounts.types"]}</small>}</div>
   <div className="sm-grid"><Field path="discounts.maximumPercentage" label="Biggest discount in percent (%)" type="number" min={0} max={100} step="0.01" help={"For example, "+percent+"% off a ₹500 bill makes it "+money(500*(1-percent/100))+"."}/><Field path="discounts.maximumFixed" label="Biggest discount in rupees (₹)" type="number" min={0} max={1000000} step="0.01"/></div>
   <ToggleRow path="discounts.requireReason" label="Ask for a reason" description="The cashier must write why before giving a discount."/>
  </>}
 </Card><HappyHourSettings/></>;
}
export const programList=[["wallet","Wallet Cashback",WalletCards,"Customers get part of each bill back as money for their next visit."],["stamp","Digital Stamp Card",Ticket,"Buy a number of times, then get one item free."],["visit","Visit Streak",CalendarDays,"Money for customers who come back often in a short time."],["birthday","Birthday Reward",Gift,"A gift around the customer’s birthday."],["tiers","Member Tiers",Award,"Customers become Silver or Gold by what they spend in 12 months."]];
export function LoyaltySettings({expanded,setExpanded}) {
 const {draft}=useSettingsDraft(),l=draft.loyalty;
 const summaries={wallet:l.wallet.cashbackPercentage+"% back on bills from "+money(l.wallet.minimumBillAmount),stamp:"After "+l.stamp.requiredPurchases+" purchases, an item up to "+money(l.stamp.maximumFreeProductValue),visit:money(l.visit.rewardAmount)+" for "+l.visit.requiredVisits+" visits in "+l.visit.periodDays+" days",birthday:l.birthday.rewardType==="PERCENTAGE_DISCOUNT"?l.birthday.rewardValue+"% off a bill":money(l.birthday.rewardValue)+(l.birthday.rewardType==="WALLET"?" in their wallet":" off a bill"),tiers:"Silver from "+money(l.tiers.silverSpend)+" · Gold from "+money(l.tiers.goldSpend)};
 return <><Card title="Rewards for regular customers" description="Turn this on, then choose the rewards you want below."><ToggleRow path="loyalty.enabled" label="Loyalty program" description="When off, nobody earns or uses rewards. What customers already have is kept."/></Card><div className={"sm-program-grid "+(!l.enabled?"sm-programs-paused":"")}>{programList.map(([key,name,Icon,description])=><article className="sm-program" key={key} data-setting={"loyalty."+key}><header><span className="sm-program-icon"><Icon size={21}/></span><div><h3>{name}</h3><p>{description}</p></div></header><ToggleRow path={"loyalty."+key+".enabled"} label="Use this reward" name={name} disabled={!l.enabled} why="Turn on Loyalty program first."/><div className="sm-program-summary"><span>{summaries[key]}</span><button type="button" disabled={!l.enabled} aria-label={(expanded===key?"Close ":"Change ")+name} aria-expanded={expanded===key} className="sm-text-button" onClick={()=>setExpanded(expanded===key?null:key)}>{expanded===key?"Close":"Change"} <ChevronDown size={15} className={expanded===key?"rotate-180":""} aria-hidden="true"/></button></div>{expanded===key&&<fieldset disabled={!l.enabled} className="sm-program-fields"><ProgramFields program={key}/></fieldset>}</article>)}</div></>;
}
function ProgramFields({program:k}) {const {draft}=useSettingsDraft(),l=draft.loyalty;const n=(key,label,min=0,max=1000000,step="0.01")=><Field path={"loyalty."+k+"."+key} label={label} type="number" min={min} max={max} step={step}/>;
 return <>{k==="wallet"&&<>{n("cashbackPercentage","Cashback rate (%)",0,100)}{n("minimumBillAmount","Minimum purchase (₹)")}{n("maximumCashbackPerSale","Maximum cashback per sale (₹)")}{n("expiryMonths","Wallet money expires after (months)",0,120,1)}<small>For example, a ₹500 bill earns {money(500>=l.wallet.minimumBillAmount?Math.min(500*l.wallet.cashbackPercentage/100,l.wallet.maximumCashbackPerSale):0)}.</small><small>{l.wallet.expiryMonths?"Money not used within "+l.wallet.expiryMonths+(l.wallet.expiryMonths===1?" month":" months")+" is removed when the register is opened. This also applies to money already in wallets.":"0 means wallet money never expires."}</small></>}{k==="stamp"&&<>{n("requiredPurchases","Purchases needed",1,100,1)}{n("maximumFreeProductValue","Maximum free item value (₹)")}{n("expiryDays","Free item expires after (days)",0,3650,1)}<small>After {l.stamp.requiredPurchases} purchases, the customer gets one free item{l.stamp.expiryDays?", to use within "+l.stamp.expiryDays+(l.stamp.expiryDays===1?" day":" days"):" that never expires"}. Use 0 for no expiry.</small></>}{k==="visit"&&<>{n("requiredVisits","Visits needed",1,100,1)}{n("periodDays","Within how many days",1,365,1)}{n("rewardAmount","Money for the customer (₹)")}<small>For example, {l.visit.requiredVisits} visits within {l.visit.periodDays} days put {money(l.visit.rewardAmount)} in the customer’s wallet.</small></>}{k==="birthday"&&<><Field path="loyalty.birthday.rewardType" label="Kind of gift" options={[["WALLET","Money in their wallet"],["PERCENTAGE_DISCOUNT","Percent off a bill"],["FIXED_DISCOUNT","Rupees off a bill"]]}/>{n("rewardValue",l.birthday.rewardType==="PERCENTAGE_DISCOUNT"?"How much (%)":"How much (₹)",0,l.birthday.rewardType==="PERCENTAGE_DISCOUNT"?100:1000000)}<Field path="loyalty.birthday.availability" label="Can be used" options={[["DAY","Only on the birthday"],["WEEK","For a week, from the birthday"],["MONTH","All through the birthday month"]]}/><small>Each customer can use it once a year.</small></>}{k==="tiers"&&<>{n("silverSpend","Silver: spent in 12 months (₹)",1)}{n("goldSpend","Gold: spent in 12 months (₹)",1)}{n("silverExtraCashback","Silver extra cashback (%)",0,100)}{n("goldExtraCashback","Gold extra cashback (%)",0,100)}<small>{l.tiers.silverExtraCashback||l.tiers.goldExtraCashback?"Extra cashback is added to the "+l.wallet.cashbackPercentage+"% rate, up to the maximum per sale.":"Without extra cashback, Silver and Gold are only names."} A customer moves down again if their spending drops.</small></>}</>;
}
export function PrintingSettings({onPreview}) {
 const {saved}=useSettingsDraft();
 return <>
  <Card title="Receipts" description="These are for every device. What the receipt shows is in Bill and receipt.">
   <div className="sm-grid"><Field path="receiptSize" label="Paper width" options={[["58mm","58 mm (small roll)"],["80mm","80 mm (wide roll)"]]}/><Field path="receipt.copies" label="Copies of each receipt" type="number" min={1} max={5} step={1}/></div>
   <ToggleRow path="checkout.autoPrint" label="Print after every sale" description="The receipt prints by itself. When off, the cashier taps Print."/>
   <button type="button" className={btn("secondary")} onClick={onPreview}><Printer size={16} aria-hidden="true"/>Print a test receipt</button>
   <p className="sm-info">If a print window opens, choose your receipt printer in it.</p>
  </Card>
  <PrinterCard defaultSize={saved.receiptSize}/>
 </>;
}
export function DataSettings({onReset}) {
 const [exporting,setExporting]=useState(null);
 async function download(kind){setExporting(kind);try{const response=await fetch("/api/settings?export="+kind);if(!response.ok)throw new Error((await response.json()).message||"Unable to export data");const url=URL.createObjectURL(await response.blob()),a=document.createElement("a");a.href=url;a.download="karikku-"+kind+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){toast.error(e.message);}finally{setExporting(null);}}
 return <><Card title="Download records" description="Files you can open in Excel or Google Sheets."><div className="sm-export-grid">{["sales","expenses","products","customers"].map(kind=><button type="button" key={kind} className={btn("secondary")} disabled={Boolean(exporting)} onClick={()=>download(kind)}><Download size={16}/>{exporting===kind?"Getting it ready…":"Download "+kind}</button>)}</div></Card><Card title="Start settings again" description="Puts every setting back to how it was at first. Sales, bills and customer balances are kept. You can look before you save."><button type="button" className={btn("secondary")} onClick={onReset}><RotateCcw size={16} aria-hidden="true"/>Reset all settings</button></Card><BackupSettings/></>;
}

