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
import { InvoiceSettings, CheckoutSettings, PaymentSettings, DiscountSettings, LoyaltySettings, PrintingSettings, DataSettings } from "./settings-sections";
import "./settings.css";
import { badge, btn, cx, iconBtn, pageLead, pageTitle, searchInput, searchWrap } from "@/components/ui/kit";
import { ConfirmModal } from "@/components/ui/shared";
import { usePhone, useWide } from "@/components/ui/use-media";
import { categories, groups, usersLink } from "./settings-nav";
const index=[
 ["loyalty","loyalty.wallet.cashbackPercentage","Cashback rate"],["loyalty","loyalty.wallet.minimumBillAmount","Minimum purchase"],["loyalty","loyalty.wallet.maximumCashbackPerSale","Maximum cashback per sale"],["loyalty","loyalty.wallet.expiryMonths","Wallet money expiry"],["loyalty","loyalty.stamp.expiryDays","Free item expiry"],["loyalty","loyalty.tiers.silverSpend","Silver member spend"],["loyalty","loyalty.tiers.goldSpend","Gold member spend"],["loyalty","loyalty.tiers.silverExtraCashback","Silver extra cashback"],["loyalty","loyalty.tiers.goldExtraCashback","Gold extra cashback"],["loyalty","loyalty.stamp.requiredPurchases","Purchases required"],["loyalty","loyalty.stamp.maximumFreeProductValue","Maximum free item value"],["loyalty","loyalty.visit.requiredVisits","Visits required"],["loyalty","loyalty.visit.periodDays","Within days"],["loyalty","loyalty.visit.rewardAmount","Visit reward value"],["loyalty","loyalty.birthday.rewardType","Birthday reward type"],["loyalty","loyalty.birthday.rewardValue","Birthday reward value"],["loyalty","loyalty.birthday.availability","Birthday reward validity"],
 ["invoice","invoicePrefix","Invoice prefix"],["invoice","invoiceNumberFormat","Invoice format"],["invoice","invoiceSequencePadding","Sequence style"],["invoice","startingNumber","Next invoice sequence"],["invoice","receiptSize","Receipt size"],["invoice","receiptFooter","Receipt footer"],
 ["checkout","checkout.defaultQuantity","Default sale quantity"],["checkout","checkout.allowCustomQuantity","Allow custom quantity"],["checkout","checkout.allowItemNotes","Item notes"],["checkout","checkout.customerPrompt","Customer at checkout"],["checkout","checkout.cashAmountEntry","Cash amount entry"],["checkout","checkout.splitPayment","Split payment"],["checkout","checkout.showSuccess","Sale success modal"],["checkout","checkout.autoPrint","Auto print after sale"],["checkout","checkout.returnToNewSale","Return to new sale"],
 ["checkout","qrMenu.enabled","QR menu"],["checkout","qrMenu.ordering","Order from the table"],["checkout","qrMenu.calls","Call staff buttons"],["checkout","qrMenu.tables","Tables and their QR codes"],["checkout","orderTypes.types","Packing and delivery charge"],["checkout","ownerAlerts.refunds","Notifications for refunds and cancelled bills"],["checkout","ownerAlerts.cash","Notification for a cash difference"],["checkout","orderTypes.enabled","Order type"],["checkout","orderTypes.types","Order type names"],["discounts","happyHour.enabled","Happy hour prices"],["discounts","happyHour.rules","Happy hour times"],
 ["checkout","kitchen.tokens","Token numbers"],["checkout","kitchen.ticket","Kitchen ticket"],["checkout","kitchen.autoPrint","Print the ticket automatically"],["checkout","kitchen.screen","Kitchen screen"],["checkout","kitchen.orderScreen","Order ready screen"],["checkout","kitchen.customerDisplay","Customer display"],
 ["payments","cash","Cash payments"],["payments","upi","UPI / GPay"],["payments","card","Card payments"],["payments","upiId","UPI ID"],
 ["discounts","discountEnabled","Enable discounts"],["discounts","discounts.types","Allowed discount types"],["discounts","discounts.maximumPercentage","Maximum percentage discount"],["discounts","discounts.maximumFixed","Maximum fixed discount"],["discounts","discounts.requireReason","Discount reason"],
 ["loyalty","loyalty.enabled","Loyalty program"],["loyalty","loyalty.wallet","Wallet Cashback"],["loyalty","loyalty.stamp","Digital Stamp Card"],["loyalty","loyalty.visit","Visit Streak"],["loyalty","loyalty.birthday","Birthday Reward"],["loyalty","loyalty.tiers","Member Tiers"],
 ["printing","receiptSize","Printer paper width"],["printing","receipt.copies","Number of copies"],["printing","receipt.showLogo","Print business logo"],["printing","receipt.showCustomer","Print customer details"],["printing","receipt.showCashier","Print cashier name"],["printing","receipt.showPayment","Print payment method"],["printing","receipt.showLoyalty","Print loyalty summary"],["data","","Export sales expenses products customers CSV backup reset"]
];
// Icon tile colour per section.
const tones={invoice:"sm-tone-brand",checkout:"sm-tone-accent",payments:"sm-tone-info",discounts:"sm-tone-danger",loyalty:"sm-tone-accent",users:"sm-tone-neutral",printing:"sm-tone-info",data:"sm-tone-neutral"};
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
   const navigate=e=>{if(e.navigationType==="traverse"&&e.cancelable&&new URL(e.destination.url).pathname!==location.pathname&&!skipGuard.current&&!window.confirm("Discard changes? Your unsaved settings will be lost."))e.preventDefault();};
   window.addEventListener("beforeunload",unload);document.addEventListener("click",click,true);window.navigation?.addEventListener("navigate",navigate);
   return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",click,true);window.navigation?.removeEventListener("navigate",navigate);};
 },[dirty]);
 useEffect(()=>{if(!highlight)return;const target=root.current?.querySelector('[data-setting="'+CSS.escape(highlight)+'"]');target?.scrollIntoView({block:"center",behavior:"instant"});target?.classList.add("sm-highlight");const timer=setTimeout(()=>{target?.classList.remove("sm-highlight");setHighlight("");},1800);return()=>{clearTimeout(timer);target?.classList.remove("sm-highlight");};},[highlight,tab,expanded]);
 function closePhoneSection(){if(pushed.current){window.history.back();return;}window.history.replaceState(null,"",location.pathname);setPhoneOpen(false);setQuery("");}
 function set(path,value){setDraftSettings(current=>setPath(current,path,value));setErrors(current=>({...current,[path]:""}));setSaveError("");}
 function navigate(category,path=""){setTab(category);if(phone){const url=location.pathname+"?section="+category;if(phoneOpen)window.history.replaceState(null,"",url);else{window.history.pushState(null,"",url);pushed.current=true;}setPhoneOpen(true);}setQuery("");if(path.startsWith("loyalty.")&&path!=="loyalty.enabled")setExpanded(path.split(".")[1]);setHighlight(path);}
 function showErrors(issues){const next=Object.fromEntries(issues.map(i=>[i.path.join("."),i.message]));setErrors(next);const path=issues[0]?.path.join(".")||"businessName",match=index.find(row=>row[1]===path)||index.find(row=>path.startsWith(row[1]+"."));
   navigate(match?.[0]||"invoice",path);setSaveError("Check the highlighted fields before saving.");}
 async function save(){if(!dirty||lock.current)return;const parsed=settingSchema.safeParse(payload(draftSettings));if(!draftSettings.businessName.trim()){showErrors([{path:["businessName"],message:"Business Name is required."}]);return;}if(!parsed.success){showErrors(parsed.error.issues);return;}
 if(draftSettings.startingNumber<=(draftSettings.lastIssuedSequence||0)){showErrors([{path:["startingNumber"],message:"Sequence must be greater than the highest issued invoice."}]);return;}
 lock.current=true;setSaving(true);setSaveError("");try{const result=await api("/settings",{method:"PATCH",body:parsed.data});const saved=prepare(result,parsed.data.loyalty);setSavedSettings(saved);setDraftSettings(saved);setErrors({});toast.success("Settings saved successfully");
 // The menus and New sale read the settings the page opened with.
 router.refresh();}catch(error){setSaveError("Unable to save settings. "+error.message);toast.error("Unable to save settings. Please try again.");}finally{lock.current=false;setSaving(false);}}
 function discard(){setDraftSettings(savedSettings);setErrors({});setSaveError("");setConfirm(null);}
 async function confirmAction(){if(confirm.type==="reset"){try{const defaults=await api("/settings?defaults=true");setDraftSettings(prepare({...defaults,lastIssuedSequence:draftSettings.lastIssuedSequence},defaults.loyalty));setErrors({});setConfirm(null);toast.info("Defaults loaded. Review them, then save changes to apply.");}catch(e){toast.error(e.message);}return;}if(confirm.type==="leave"){skipGuard.current=true;window.location.assign(confirm.href);return;}discard();}
 const preview=formatInvoiceNumber({prefix:draftSettings.invoicePrefix,format:draftSettings.invoiceNumberFormat,sequence:Math.max(Number(draftSettings.startingNumber)||1,(draftSettings.lastIssuedSequence||0)+1),sequencePadding:Number(draftSettings.invoiceSequencePadding)||1,date:now});
 const q=query.toLowerCase().trim(),results=q?index.filter(([category,path,label])=>(label+" "+categories.find(c=>c[0]===category)[1]).toLowerCase().includes(q)):[],shown=q?categories.filter(c=>results.some(r=>r[0]===c[0])):categories;
 function previewReceipt(testPrint=false){setReceipt({testPrint,sale:{invoiceNumber:"SAMPLE · "+preview,...(draftSettings.kitchen.tokens?{tokenNumber:12}:{}),createdAt:now.toISOString(),status:"COMPLETED",business:{name:draftSettings.businessName,address:draftSettings.address,phone:draftSettings.phone,logo:draftSettings.logo,footer:draftSettings.receiptFooter,receiptSize:draftSettings.receiptSize,receipt:draftSettings.receipt},customer:{name:"Sample Customer",phone:"9000000000"},cashier:{name:"Sample Cashier"},items:[{productName:"Fresh Juice (sample)",quantity:2,unitPrice:100,addons:[],note:""}],subtotal:200,discount:{amount:0},tax:{enabled:false},total:200,paymentMethod:"Cash",payments:[{method:"Cash",amount:200}],cashReceived:200,changeGiven:0,loyaltySummary:{cashbackEarned:10,stampEarned:1,walletRedeemed:0,rewardsUnlocked:[]}}});}
 const label=key=>key==="users"?usersLink[1]:categories.find(c=>c[0]===key)[1];
 const l=draftSettings.loyalty,programsOn=[l.wallet,l.stamp,l.visit,l.birthday].filter(p=>p.enabled).length;
 const summaries={invoice:preview+" · "+String(draftSettings.receiptSize).replace("mm"," mm"),checkout:"Customer "+({NEVER:"not asked",OPTIONAL:"optional",REQUIRED:"required"}[draftSettings.checkout?.customerPrompt]||"optional")+" · split payment "+(draftSettings.checkout?.splitPayment?"on":"off"),payments:draftSettings.paymentMethods.join(", ")||"None",discounts:draftSettings.discountEnabled?(draftSettings.discounts.types.length>1?"Fixed and percentage":draftSettings.discounts.types[0]==="fixed"?"Fixed amount":"Percentage"):"Off",loyalty:l.enabled?programsOn+(programsOn===1?" program on":" programs on"):"Off",users:"Staff accounts and access",printing:"Auto print "+(draftSettings.checkout?.autoPrint?"on":"off")+" · "+String(draftSettings.receiptSize).replace("mm"," mm"),data:"Export, backup and reset"};
 const overview="Invoice "+preview+" · "+draftSettings.paymentMethods.length+" payment method"+(draftSettings.paymentMethods.length===1?"":"s")+" · "+programsOn+" loyalty program"+(programsOn===1?"":"s");
 const wide=useWide(),tablet=!phone&&!wide;
 // Tablet: keep the chosen section tab in view in the scrolling tab row.
 useEffect(()=>{if(tablet)root.current?.querySelector('.sm-tab[aria-current="page"]')?.scrollIntoView({block:"nearest",inline:"nearest",behavior:"smooth"});},[tab,tablet]);
 const icon=key=>key==="users"?usersLink[2]:categories.find(c=>c[0]===key)[2];
 const visible=key=>!q||key!=="users"&&shown.some(c=>c[0]===key);
 const order=groups.flatMap(([,keys])=>keys);
 const searchBox=<div className="sm-search relative w-full">
   <label className={searchWrap}><Search size={18} aria-hidden="true"/><input className={cx(searchInput,"pr-11")} aria-label="Search settings" placeholder="Search settings" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button type="button" className={cx(iconBtn,"absolute right-0")} aria-label="Clear search" onClick={()=>setQuery("")}><X size={16}/></button>}</label>
   {q&&<div className="sm-results">{results.length?results.map(([category,path,text])=><button key={category+path} onClick={()=>navigate(category,path)}><strong>{text}</strong><small>{label(category)}</small></button>):<p>No matching settings. Try invoice, cashback or payments.</p>}</div>}
 </div>;
 const status=dirty?<span className={badge("warning")}>Unsaved changes</span>:<span className="inline-flex items-center gap-1.5 text-[13px] text-fg-2"><CheckCircle2 size={15} className="text-brand-fg" aria-hidden="true"/>All changes saved</span>;
 const buttons=<><button className={btn("secondary")} disabled={!dirty||saving} onClick={()=>setConfirm({type:"discard"})}>Discard changes</button><button className={btn("primary")} disabled={!dirty||saving} onClick={save}><Save size={16} aria-hidden="true"/>{saving?"Saving…":"Save changes"}</button></>;
 const tile=key=>{const Icon=icon(key);return <span className={cx("sm-tile",tones[key])} aria-hidden="true"><Icon size={phone?19:18}/></span>;};
 // One section entry: a side-menu row (desktop), a tab (tablet) or a list row (phone).
 const entry=(key,kind)=>{const text=label(key),current=!phone&&tab===key;
  const inner=kind==="row"?<>{tile(key)}<span className="min-w-0 flex-1"><b>{text}</b><small>{summaries[key]}</small></span><ChevronRight size={18} className="text-fg-3" aria-hidden="true"/></>
   :kind==="side"?<>{tile(key)}<span className="min-w-0 flex-1"><b>{text}</b><small>{summaries[key]}</small></span>{key==="users"&&<ChevronRight size={16} className="text-fg-3" aria-hidden="true"/>}</>
   :<>{(()=>{const Icon=icon(key);return <Icon size={17} aria-hidden="true"/>;})()}{text}</>;
  const cls=kind==="row"?"sm-list-row":kind==="side"?"sm-side-item":"sm-tab";
  return key==="users"?<Link key={key} href="/users" className={cls} aria-label={text}>{inner}</Link>:<button key={key} type="button" className={cls} aria-label={text} aria-current={current?"page":undefined} onClick={()=>navigate(key)}>{inner}</button>;};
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
 const sectionHead=!phone&&<header className="sm-section-head">{tile(tab)}<span className="min-w-0"><h2>{label(tab)}</h2><small>{summaries[tab]}</small></span></header>;
 return <SettingsContext.Provider value={{draft:draftSettings,saved:savedSettings,set,errors}}><div className={cx("settings-modern flex min-w-0 flex-col gap-4",!wide&&dirty&&"pb-24",tablet&&"sm-tablet",phone&&"sm-phone")} ref={root}>
 {phone&&phoneOpen?<header className="sm-phone-head">
   <button type="button" className={cx(iconBtn,"bg-surface text-fg")} aria-label="All settings" onClick={closePhoneSection}><ChevronLeft size={22}/></button>
   {tile(tab)}<span className="min-w-0 flex-1"><h1 className="truncate font-display text-[19px] font-semibold leading-6">{label(tab)}</h1><small className="block truncate text-[12px] text-fg-2">{summaries[tab]}</small></span>
 </header>
 :<header className="flex flex-wrap items-end justify-between gap-3"><div className="min-w-0 flex-[1_1_260px]"><h1 className={pageTitle}>Settings</h1><p className={pageLead}>{phone?"How your shop bills, pays, rewards and prints.":overview}</p></div>{wide&&<div className="flex flex-wrap items-center justify-end gap-2.5">{status}{buttons}</div>}</header>}
 {saveError&&<div className="sm-save-error" role="alert">{saveError}</div>}
 {showList&&<>{hero}{searchBox}<nav aria-label="Settings sections" className="flex flex-col gap-4">{groups.map(([name,keys])=>{const rows=keys.filter(visible);return rows.length?<div key={name} className="flex flex-col gap-2"><span className="px-1 text-[12px] font-bold uppercase tracking-[0.06em] text-fg-2">{name}</span><div className="sm-list">{rows.map(key=>entry(key,"row"))}</div></div>:null;})}</nav></>}
 {tablet&&<>{searchBox}<nav aria-label="Settings sections" className="sm-tabs">{order.filter(visible).map(key=>entry(key,"tab"))}</nav></>}
 {/* Kept mounted under the phone list so a rotation never drops a half-filled form. */}
 <div className="sm-layout" hidden={showList}>
   {wide&&<aside className="sm-side">{searchBox}<nav aria-label="Settings sections" className="sm-side-nav">{groups.map(([name,keys])=>{const rows=keys.filter(visible);return rows.length?<div key={name} className="flex flex-col gap-0.5"><span className="sm-side-group">{name}</span>{rows.map(key=>entry(key,"side"))}</div>:null;})}</nav></aside>}
   <fieldset className="sm-content" disabled={saving}>{sectionHead}{tab==="invoice"&&<InvoiceSettings preview={preview} now={now} onPreview={()=>previewReceipt()}/>} {tab==="checkout"&&<CheckoutSettings/>}{tab==="payments"&&<PaymentSettings/>}{tab==="discounts"&&<DiscountSettings/>}{tab==="loyalty"&&<LoyaltySettings expanded={expanded} setExpanded={setExpanded}/>} {tab==="printing"&&<PrintingSettings onPreview={()=>previewReceipt(true)}/>} {tab==="data"&&<DataSettings onReset={()=>setConfirm({type:"reset"})}/>}</fieldset>
 </div>
 {!wide&&dirty&&<div className={cx("sm-savebar",phone?"bottom-[calc(88px+env(safe-area-inset-bottom))]":"bottom-[calc(20px+env(safe-area-inset-bottom))]")} role="region" aria-label="Unsaved changes">
   {!phone&&<span className="mr-auto flex items-center gap-2 text-[14px] font-semibold"><i className="size-2.5 rounded-full bg-accent" aria-hidden="true"/>Unsaved changes</span>}
   {buttons}
 </div>}
 {confirm&&<ConfirmModal title={confirm.type==="reset"?"Reset settings to defaults?":"Discard changes?"} message={confirm.type==="reset"?"Default preferences replace your draft. Review them, then save changes to apply. Invoice history and customer balances are kept.":"Your unsaved settings will be lost."} icon={confirm.type==="reset"?<RotateCcw size={22}/>:undefined} confirmLabel={confirm.type==="reset"?"Load defaults":"Discard"} onClose={()=>setConfirm(null)} onConfirm={confirmAction}/>}
 {receipt&&<ReceiptModal sale={receipt.sale} autoPrint={receipt.testPrint} onClose={()=>setReceipt(null)}/>}
 </div></SettingsContext.Provider>;
}
