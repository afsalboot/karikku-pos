"use client";
/* eslint-disable @next/next/no-img-element -- the receipt logo is a stored data URL */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, ChevronLeft, ChevronRight, RotateCcw, Save, Search, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { formatInvoiceNumber } from "@/lib/invoice-number";
import { settingSchema } from "@/lib/validation";
import { settingsWithDefaults } from "@/lib/settings-config";
import { ReceiptModal } from "@/components/sales/receipt";
import { SettingsContext, setPath } from "./settings-ui";
import { InvoiceSettings, CheckoutSettings, KitchenSettings, ScreenSettings, PaymentSettings, DiscountSettings, LoyaltySettings, PrintingSettings, DataSettings } from "./settings-sections";
import { OrderTypeSettings } from "./settings-offers";
import { NotificationSettings, QrMenuSettings } from "./settings-tables";
import "./settings.css";
import { btn, cx, iconBtn, pageLead, pageTitle, searchInput, searchWrap } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/shared";
import { usePhone, useWide } from "@/components/ui/use-media";
import { categories, groups, usersLink } from "./settings-nav";
const index=[
 ["loyalty","loyalty.wallet.cashbackPercentage","Cashback rate"],["loyalty","loyalty.wallet.minimumBillAmount","Minimum purchase"],["loyalty","loyalty.wallet.maximumCashbackPerSale","Maximum cashback per sale"],["loyalty","loyalty.wallet.expiryMonths","Wallet money expiry"],["loyalty","loyalty.stamp.expiryDays","Free item expiry"],["loyalty","loyalty.tiers.silverSpend","Silver member spend"],["loyalty","loyalty.tiers.goldSpend","Gold member spend"],["loyalty","loyalty.tiers.silverExtraCashback","Silver extra cashback"],["loyalty","loyalty.tiers.goldExtraCashback","Gold extra cashback"],["loyalty","loyalty.stamp.requiredPurchases","Purchases needed for a free item"],["loyalty","loyalty.stamp.maximumFreeProductValue","Maximum free item value"],["loyalty","loyalty.visit.requiredVisits","Visits needed"],["loyalty","loyalty.visit.periodDays","Days to make the visits in"],["loyalty","loyalty.visit.rewardAmount","Visit reward value"],["loyalty","loyalty.birthday.rewardType","Birthday reward type"],["loyalty","loyalty.birthday.rewardValue","Birthday reward value"],["loyalty","loyalty.birthday.availability","Birthday reward validity"],
 ["invoice","invoicePrefix","What bill numbers start with"],["invoice","invoiceNumberFormat","Bill number style"],["invoice","invoiceSequencePadding","Length of the bill number"],["invoice","startingNumber","Next bill number"],["invoice","receiptFooter","Message at the bottom of the receipt"],
 ["checkout","checkout.defaultQuantity","Quantity added with one tap"],["checkout","checkout.allowCustomQuantity","Let cashiers change the quantity"],["checkout","checkout.allowItemNotes","Notes on items"],["checkout","checkout.customerPrompt","Ask for the customer’s name and phone"],["checkout","checkout.payLater","Counter customers pay before or after serving"],["checkout","checkout.cashAmountEntry","Work out the change for cash"],["checkout","checkout.splitPayment","Split payment"],["checkout","checkout.showSuccess","“Sale complete” window"],["checkout","checkout.returnToNewSale","Show all products again after a sale"],
 ["tables","qrMenu.enabled","QR menu"],["tables","qrMenu.ordering","Order from the table"],["tables","qrMenu.payFirst","Pay before or after serving"],["tables","qrMenu.calls","Call staff buttons"],["tables","qrMenu.tables","Tables and their QR codes"],["ordertypes","orderTypes.types","Packing and delivery charge"],["notifications","closing.remind","Closing time and cash register reminder"],["notifications","ownerAlerts.refunds","Notifications for refunds and cancelled bills"],["notifications","ownerAlerts.cash","Notification for a cash difference"],["ordertypes","orderTypes.enabled","Order type"],["ordertypes","orderTypes.types","Order type names"],["discounts","happyHour.enabled","Happy hour prices"],["discounts","happyHour.rules","Happy hour times"],
 ["kitchen","kitchen.tokens","Token numbers"],["kitchen","kitchen.ticket","Kitchen ticket"],["kitchen","kitchen.autoPrint","Print the ticket automatically"],["screens","kitchen.screen","Kitchen screen"],["screens","kitchen.orderScreen","Order ready screen"],["screens","kitchen.customerDisplay","Customer display"],["screens","kitchen.sayTimes","Repeat the token number"],["screens","kitchen.menuBook","Menu book"],["screens","kitchen.menuOrder","Order from the menu book"],
 ["payments","cash","Cash payments"],["payments","upi","UPI / GPay"],["payments","card","Card payments"],["payments","upiId","UPI ID"],
 ["discounts","discountEnabled","Allow discounts"],["discounts","discounts.types","Kinds of discount"],["discounts","discounts.maximumPercentage","Biggest discount in percent"],["discounts","discounts.maximumFixed","Biggest discount in rupees"],["discounts","discounts.requireReason","Ask for a discount reason"],
 ["loyalty","loyalty.enabled","Loyalty program"],["loyalty","loyalty.wallet","Wallet Cashback"],["loyalty","loyalty.stamp","Digital Stamp Card"],["loyalty","loyalty.visit","Visit Streak"],["loyalty","loyalty.birthday","Birthday Reward"],["loyalty","loyalty.tiers","Member Tiers"],
 ["printing","receiptSize","Paper width"],["printing","receipt.copies","Copies of each receipt"],["printing","checkout.autoPrint","Print the receipt after every sale"],
 ["invoice","receipt.showLogo","Shop logo on the receipt"],["invoice","receipt.showCustomer","Customer on the receipt"],["invoice","receipt.showCashier","Cashier’s name on the receipt"],["invoice","receipt.showPayment","How it was paid, on the receipt"],["invoice","receipt.showLoyalty","Rewards on the receipt"],
 ["data","","Download sales, expenses, products or customers for Excel"],["data","","Make a backup"],["data","","Google Drive"],["data","","Reset all settings"],["data","","Delete all records"]
];
// Icon tile colour per section.
const tones={invoice:"sm-tone-brand",checkout:"sm-tone-accent",ordertypes:"sm-tone-brand",tables:"sm-tone-brand",kitchen:"sm-tone-accent",screens:"sm-tone-info",notifications:"sm-tone-danger",payments:"sm-tone-info",discounts:"sm-tone-danger",loyalty:"sm-tone-accent",users:"sm-tone-neutral",printing:"sm-tone-info",data:"sm-tone-neutral"};
// What each section is for, under its title.
const about={invoice:"Bill numbers and the receipt",checkout:"How New sale works for the cashier",ordertypes:"Takeaway, delivery and their charges",payments:"How customers can pay you",discounts:"Money off bills, and happy hour",tables:"Customers order from their phone",kitchen:"Order numbers and kitchen slips",screens:"For the kitchen and for your customers",loyalty:"Give regular customers something back",notifications:"Closing time, and messages to the owner’s phone",printing:"Paper, copies and your printer",data:"Download, back up or start again"};
// Plain words for the checks that only have a computer's message.
function problemText({code,origin,minimum,maximum,message}) {
 if(code==="invalid_type")return "Fill this in";
 if(!/^(Too|Invalid)/.test(message))return message;
 if(code==="too_small")return origin==="string"?"Fill this in":"Must be "+minimum+" or more";
 if(code==="too_big")return origin==="string"?"Too long. Use "+maximum+" letters or fewer":"Must be "+maximum+" or less";
 return "Check this one";
}
const fields=Object.keys(settingSchema.shape);
const payload = draft => Object.fromEntries(fields.filter(key=>draft[key]!==undefined).map(key=>[key,draft[key]]));
const prepare = (initial,loyalty) => ({...settingsWithDefaults(initial),businessName:initial.businessName?.trim() || "Karikku Juice Shop",loyalty,startingNumber:Math.max(initial.startingNumber||1,(initial.lastIssuedSequence||0)+1)});
export default function SettingsPage({initial,initialLoyalty}) {
 const [savedSettings,setSavedSettings]=useState(()=>prepare(initial,initialLoyalty)),[draftSettings,setDraftSettings]=useState(()=>prepare(initial,initialLoyalty));
 const router=useRouter(),params=useSearchParams(),initialTab=categories.some(c=>c[0]===params.get("section"))?params.get("section"):"invoice";
 const [tab,setTab]=useState(initialTab),[query,setQuery]=useState(""),[expanded,setExpanded]=useState(null),[highlight,setHighlight]=useState(""),[errors,setErrors]=useState({}),[saving,setSaving]=useState(false),[saveError,setSaveError]=useState(""),[confirm,setConfirm]=useState(null),[receipt,setReceipt]=useState(null),[now,setNow]=useState(()=>new Date());
 const lock=useRef(false),skipGuard=useRef(false),root=useRef(null),pushed=useRef(false);
 const phone=usePhone(),[phoneOpen,setPhoneOpen]=useState(initialTab!=="invoice"||params.has("section"));
 // On phone an open section is a history entry (?section=…), so Android Back returns to the list.
 useEffect(()=>{
   const pop=()=>{const section=new URLSearchParams(location.search).get("section"),valid=categories.some(c=>c[0]===section);if(valid)setTab(section);setPhoneOpen(valid);if(!valid){pushed.current=false;setQuery("");}};
   window.addEventListener("popstate",pop);return()=>window.removeEventListener("popstate",pop);
 },[]);
 const dirty=JSON.stringify(payload(draftSettings))!==JSON.stringify(payload(savedSettings));
 useEffect(()=>{const timer=setInterval(()=>setNow(new Date()),30000);return()=>clearInterval(timer);},[]);
 useEffect(()=>{
   if(!dirty)return;
   const unload=e=>{if(!skipGuard.current){e.preventDefault();e.returnValue="";}};
   const click=e=>{const link=e.target.closest?.("a[href]");if(!link||link.target==="_blank"||link.hasAttribute("download")||e.ctrlKey||e.metaKey||e.shiftKey||skipGuard.current)return;const url=new URL(link.href);if(url.origin===location.origin&&url.pathname===location.pathname)return;e.preventDefault();e.stopPropagation();setConfirm({type:"leave",href:link.href});};
   // Navigation API covers browser back/forward without changing the history stack.
   const navigate=e=>{if(e.navigationType==="traverse"&&e.cancelable&&new URL(e.destination.url).pathname!==location.pathname&&!skipGuard.current&&!window.confirm("Leave without saving? What you changed will be lost."))e.preventDefault();};
   window.addEventListener("beforeunload",unload);document.addEventListener("click",click,true);window.navigation?.addEventListener("navigate",navigate);
   return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",click,true);window.navigation?.removeEventListener("navigate",navigate);};
 },[dirty]);
 useEffect(()=>{if(!highlight)return;const target=root.current?.querySelector('[data-setting="'+CSS.escape(highlight)+'"]');target?.scrollIntoView({block:"center",behavior:"instant"});target?.classList.add("sm-highlight");const timer=setTimeout(()=>{target?.classList.remove("sm-highlight");setHighlight("");},1800);return()=>{clearTimeout(timer);target?.classList.remove("sm-highlight");};},[highlight,tab,expanded]);
 function closePhoneSection(){if(pushed.current){window.history.back();return;}window.history.replaceState(null,"",location.pathname);setPhoneOpen(false);setQuery("");}
 function set(path,value){setDraftSettings(current=>setPath(current,path,value));setErrors(current=>({...current,[path]:""}));setSaveError("");}
 function navigate(category,path=""){setTab(category);if(phone){const url=location.pathname+"?section="+category;if(phoneOpen)window.history.replaceState(null,"",url);else{window.history.pushState(null,"",url);pushed.current=true;}setPhoneOpen(true);}setQuery("");if(path.startsWith("loyalty.")&&path!=="loyalty.enabled")setExpanded(path.split(".")[1]);setHighlight(path);}
 function showErrors(issues){const next=Object.fromEntries(issues.map(i=>[i.path.join("."),problemText(i)]));setErrors(next);const path=issues[0]?.path.join(".")||"businessName",match=index.find(row=>row[1]===path)||index.find(row=>path.startsWith(row[1]+"."));
   navigate(match?.[0]||"invoice",path);setSaveError("Not saved yet. Fix what is marked in red, then save again.");}
 async function save(){if(!dirty||lock.current)return;const parsed=settingSchema.safeParse(payload(draftSettings));if(!draftSettings.businessName.trim()){showErrors([{path:["businessName"],message:"Business Name is required."}]);return;}if(!parsed.success){showErrors(parsed.error.issues);return;}
 if(draftSettings.startingNumber<=(draftSettings.lastIssuedSequence||0)){showErrors([{path:["startingNumber"],message:"Must be higher than your last bill, number "+draftSettings.lastIssuedSequence+"."}]);return;}
 lock.current=true;setSaving(true);setSaveError("");try{const result=await api("/settings",{method:"PATCH",body:parsed.data});const saved=prepare(result,parsed.data.loyalty);setSavedSettings(saved);setDraftSettings(saved);setErrors({});toast.success("Settings saved successfully");
 // The menus and New sale read the settings the page opened with.
 router.refresh();}catch(error){setSaveError("Your settings were not saved. "+error.message);toast.error("Settings not saved. Try again.");}finally{lock.current=false;setSaving(false);}}
 function discard(){setDraftSettings(savedSettings);setErrors({});setSaveError("");setConfirm(null);}
 async function confirmAction(){if(confirm.type==="reset"){try{const defaults=await api("/settings?defaults=true");setDraftSettings(prepare({...defaults,lastIssuedSequence:draftSettings.lastIssuedSequence},defaults.loyalty));setErrors({});setConfirm(null);toast.info("First settings loaded. Look through them, then save.");}catch(e){toast.error(e.message);}return;}if(confirm.type==="leave"){skipGuard.current=true;window.location.assign(confirm.href);return;}discard();}
 const preview=formatInvoiceNumber({prefix:draftSettings.invoicePrefix,format:draftSettings.invoiceNumberFormat,sequence:Math.max(Number(draftSettings.startingNumber)||1,(draftSettings.lastIssuedSequence||0)+1),sequencePadding:Number(draftSettings.invoiceSequencePadding)||1,date:now});
 const q=query.toLowerCase().trim(),results=q?index.filter(([category,path,label])=>(label+" "+categories.find(c=>c[0]===category)[1]).toLowerCase().includes(q)):[],shown=q?categories.filter(c=>results.some(r=>r[0]===c[0])):categories;
 function previewReceipt(testPrint=false){setReceipt({testPrint,sale:{invoiceNumber:"SAMPLE · "+preview,...(draftSettings.kitchen.tokens?{tokenNumber:12}:{}),createdAt:now.toISOString(),status:"COMPLETED",business:{name:draftSettings.businessName,address:draftSettings.address,phone:draftSettings.phone,logo:draftSettings.logo,footer:draftSettings.receiptFooter,receiptSize:draftSettings.receiptSize,receipt:draftSettings.receipt},customer:{name:"Sample Customer",phone:"9000000000"},cashier:{name:"Sample Cashier"},items:[{productName:"Fresh Juice (sample)",quantity:2,unitPrice:100,addons:[],note:""}],subtotal:200,discount:{amount:0},tax:{enabled:false},total:200,paymentMethod:"Cash",payments:[{method:"Cash",amount:200}],cashReceived:200,changeGiven:0,loyaltySummary:{cashbackEarned:10,stampEarned:1,walletRedeemed:0,rewardsUnlocked:[]}}});}
 const label=key=>key==="users"?usersLink[1]:categories.find(c=>c[0]===key)[1];
 const l=draftSettings.loyalty,programsOn=[l.wallet,l.stamp,l.visit,l.birthday,l.tiers].filter(p=>p.enabled).length;
 const {orderTypes,qrMenu,kitchen,ownerAlerts,closing}=draftSettings,listed=(...items)=>items.filter(([on])=>on).map(([,name])=>name).join(", ").replace(/^./,c=>c.toUpperCase())||"Off";
 const summaries={ordertypes:orderTypes.enabled?orderTypes.types.filter(Boolean).join(", ")||"No names yet":"Off",tables:qrMenu.enabled?qrMenu.tables.length+(qrMenu.tables.length===1?" table":" tables")+(!qrMenu.ordering?" · menu only":qrMenu.payFirst?" · pay before serving":" · pay after serving"):"Off",kitchen:listed([kitchen.tokens,"token numbers"],[kitchen.ticket,"kitchen ticket"]),screens:listed([kitchen.screen,"kitchen"],[kitchen.orderScreen&&kitchen.screen&&kitchen.tokens,"order ready"],[kitchen.customerDisplay,"customer display"],[kitchen.menuBook,"menu book"]),notifications:listed([closing.remind,"closing time"],[ownerAlerts.refunds,"refunds"],[ownerAlerts.cash,"cash difference"]),invoice:"Next bill "+preview,checkout:"Customer "+({NEVER:"not asked",OPTIONAL:"can be skipped",REQUIRED:"always asked"}[draftSettings.checkout?.customerPrompt]||"can be skipped")+" · split payment "+(draftSettings.checkout?.splitPayment?"on":"off"),payments:draftSettings.paymentMethods.join(", ")||"None",discounts:draftSettings.discountEnabled?(draftSettings.discounts.types.length>1?"Percent or rupees":draftSettings.discounts.types[0]==="fixed"?"Rupees":"Percent"):"Off",loyalty:l.enabled?programsOn+(programsOn===1?" reward on":" rewards on"):"Off",users:"Staff accounts and access",printing:String(draftSettings.receiptSize).replace("mm"," mm")+" paper · prints "+(draftSettings.checkout?.autoPrint?"by itself":"when asked"),data:"Download, backup, start again"};
 const overview="Change how your shop bills, takes payment, rewards and prints.";
 const wide=useWide(),tablet=!phone&&!wide;
 // Tablet: keep the chosen section tab in view in the scrolling tab row.
 useEffect(()=>{if(tablet)root.current?.querySelector('.sm-tab[aria-current="page"]')?.scrollIntoView({block:"nearest",inline:"nearest",behavior:"smooth"});},[tab,tablet]);
 const icon=key=>key==="users"?usersLink[2]:categories.find(c=>c[0]===key)[2];
 const visible=key=>!q||key!=="users"&&shown.some(c=>c[0]===key);
 const order=groups.flatMap(([,keys])=>keys);
 const searchBox=<div className="sm-search relative w-full">
   <label className={searchWrap}><Search size={18} aria-hidden="true"/><input className={cx(searchInput,"pr-11")} aria-label="Search settings" placeholder="Search settings" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" className={cx(iconBtn,"absolute right-0")} aria-label="Clear search" onClick={()=>setQuery("")}><X size={16}/></button>}</label>
   {q&&<div className="sm-results">{results.length?results.map(([category,path,text])=><button key={path+text} onClick={()=>navigate(category,path)}><strong>{text}</strong><small>{label(category)}</small></button>):<p>Nothing found. Try another word, like receipt, cashback or table.</p>}</div>}
 </div>;
 const status=<span className="inline-flex items-center gap-1.5 text-[13px] text-fg-2"><CheckCircle2 size={15} className="text-brand-fg" aria-hidden="true"/>All changes saved</span>;
 const buttons=<><button className={btn("secondary")} disabled={!dirty||saving} onClick={()=>setConfirm({type:"discard"})}>Undo changes</button><button className={btn("primary")} disabled={!dirty||saving} onClick={save}><Save size={16} aria-hidden="true"/>{saving?"Saving…":"Save changes"}</button></>;
 const tile=key=>{const Icon=icon(key);return <span className={cx("sm-tile",tones[key])} aria-hidden="true"><Icon size={phone?19:18}/></span>;};
 // One section entry: a side-menu row (desktop), a tab (tablet) or a list row (phone).
 const entry=(key,kind)=>{const text=label(key),current=!phone&&tab===key;
  const inner=kind==="row"?<>{tile(key)}<span className="min-w-0 flex-1"><b>{text}</b><small>{summaries[key]}</small></span><ChevronRight size={18} className="text-fg-3" aria-hidden="true"/></>
   :kind==="side"?<>{tile(key)}<span className="min-w-0 flex-1"><b>{text}</b><small>{summaries[key]}</small></span>{key==="users"&&<ChevronRight size={16} className="text-fg-3" aria-hidden="true"/>}</>
   :<>{(()=>{const Icon=icon(key);return <Icon size={17} aria-hidden="true"/>;})()}{text}</>;
  const cls=kind==="row"?"sm-list-row":kind==="side"?"sm-side-item":"sm-tab";
  return key==="users"?<Link key={key} href="/users" className={cls} aria-label={text}>{inner}</Link>:<button key={key} type="button" className={cls} aria-label={text} aria-current={current?"page":undefined} onClick={()=>navigate(key)}>{inner}</button>;};
 const savebar=dirty&&<div className={cx("sm-savebar",wide?"sm-savebar-wide":phone?"bottom-[calc(88px+env(safe-area-inset-bottom))]":"bottom-[calc(20px+env(safe-area-inset-bottom))]")} role="region" aria-label="Unsaved changes">
   {!phone&&<span className="mr-auto flex items-center gap-2 text-[14px] font-semibold"><i className="size-2.5 rounded-full bg-accent" aria-hidden="true"/>You have unsaved changes</span>}
   {buttons}
 </div>;
 const showList=phone&&!phoneOpen;
 const hero=<section className="sm-hero" aria-label="Settings summary">
   <span className="flex items-center gap-3">
     {draftSettings.logo?<img src={draftSettings.logo} alt="" className="size-12 shrink-0 rounded-[14px] bg-white object-contain p-1"/>:<span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-white/10 font-display text-[18px] font-semibold">{(draftSettings.businessName||"K").slice(0,1)}</span>}
     <span className="min-w-0"><b className="block truncate font-display text-[18px] font-semibold">{draftSettings.businessName}</b><small className="block text-[13px] text-rail-fg">Next bill <span className="font-semibold text-white tabular-nums">{preview}</span></small></span>
   </span>
   <div className="flex flex-wrap gap-2">
     {[["payments",draftSettings.paymentMethods.length+" payment"+(draftSettings.paymentMethods.length===1?"":"s")],["loyalty",l.enabled?programsOn+" reward"+(programsOn===1?"":"s")+" on":"Rewards off"],["printing",String(draftSettings.receiptSize).replace("mm"," mm")+" paper"]].map(([key,text])=><button key={key} type="button" className="sm-hero-chip" onClick={()=>navigate(key)}>{text}<ChevronRight size={14} aria-hidden="true"/></button>)}
   </div>
 </section>;
 const sectionHead=!phone&&<header className="sm-section-head">{tile(tab)}<span className="min-w-0"><h2>{label(tab)}</h2><small>{about[tab]}</small></span></header>;
 return <SettingsContext.Provider value={{draft:draftSettings,saved:savedSettings,set,errors}}><div className={cx("settings-modern flex min-w-0 flex-col gap-4",!wide&&dirty&&"pb-24",tablet&&"sm-tablet",phone&&"sm-phone")} ref={root}>
 {phone&&phoneOpen?<header className="sm-phone-head">
   <button type="button" className={cx(iconBtn,"bg-surface text-fg")} aria-label="All settings" onClick={closePhoneSection}><ChevronLeft size={22}/></button>
   {tile(tab)}<span className="min-w-0 flex-1"><h1 className="truncate font-display text-[19px] font-semibold leading-6">{label(tab)}</h1><small className="block text-[12px] leading-4 text-fg-2">{about[tab]}</small></span>
 </header>
 :<header className="flex flex-wrap items-end justify-between gap-3"><div className="min-w-0 flex-[1_1_260px]"><h1 className={pageTitle}>Settings</h1><p className={pageLead}>{overview}</p></div>{wide&&!dirty&&status}</header>}
 {saveError&&<div className="sm-save-error" role="alert">{saveError}</div>}
 {showList&&<>{hero}{searchBox}<nav aria-label="Settings sections" className="flex flex-col gap-4">{groups.map(([name,keys])=>{const rows=keys.filter(visible);return rows.length?<div key={name} className="flex flex-col gap-2"><span className="px-1 text-[12px] font-bold uppercase tracking-[0.06em] text-fg-2">{name}</span><div className="sm-list">{rows.map(key=>entry(key,"row"))}</div></div>:null;})}</nav></>}
 {tablet&&<>{searchBox}<nav aria-label="Settings sections" className="sm-tabs">{order.filter(visible).map(key=>entry(key,"tab"))}</nav></>}
 {/* Kept mounted under the phone list so a rotation never drops a half-filled form. */}
 <div className="sm-layout" hidden={showList}>
   {wide&&<aside className="sm-side">{searchBox}<nav aria-label="Settings sections" className="sm-side-nav">{groups.map(([name,keys])=>{const rows=keys.filter(visible);return rows.length?<div key={name} className="flex flex-col gap-0.5"><span className="sm-side-group">{name}</span>{rows.map(key=>entry(key,"side"))}</div>:null;})}</nav></aside>}
   <div className="min-w-0"><fieldset className="sm-content" disabled={saving}>{sectionHead}{tab==="invoice"&&<InvoiceSettings preview={preview} onPreview={()=>previewReceipt()}/>} {tab==="checkout"&&<CheckoutSettings/>}{tab==="ordertypes"&&<OrderTypeSettings/>}{tab==="tables"&&<QrMenuSettings/>}{tab==="kitchen"&&<KitchenSettings/>}{tab==="screens"&&<ScreenSettings/>}{tab==="notifications"&&<NotificationSettings/>}{tab==="payments"&&<PaymentSettings/>}{tab==="discounts"&&<DiscountSettings/>}{tab==="loyalty"&&<LoyaltySettings expanded={expanded} setExpanded={setExpanded}/>} {tab==="printing"&&<PrintingSettings onPreview={()=>previewReceipt(true)}/>} {tab==="data"&&<DataSettings onReset={()=>setConfirm({type:"reset"})}/>}</fieldset>{wide&&savebar}</div>
 </div>
 {!wide&&savebar}
 {confirm&&<ConfirmModal title={confirm.type==="reset"?"Reset all settings?":confirm.type==="leave"?"Leave without saving?":"Undo your changes?"} message={confirm.type==="reset"?"Every setting goes back to how it was at first. Nothing changes in the shop until you press Save changes. Bills and customer balances are kept.":"What you changed since the last save will be lost."} icon={confirm.type==="reset"?<RotateCcw size={22}/>:undefined} confirmLabel={confirm.type==="reset"?"Reset settings":confirm.type==="leave"?"Leave":"Undo changes"} onClose={()=>setConfirm(null)} onConfirm={confirmAction}/>}
 {receipt&&<ReceiptModal sale={receipt.sale} autoPrint={receipt.testPrint} onClose={()=>setReceipt(null)}/>}
 </div></SettingsContext.Provider>;
}
