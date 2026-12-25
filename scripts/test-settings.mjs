import { startTestDatabase } from "./test-db.mjs";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { businessDate } from "../src/lib/dates.js";

const base = "http://localhost:3101";
const password = randomBytes(6).toString("hex");
let repl, server, browser;
let output = "";
let assertions = 0;
const check = (condition, message) => {
  assert.ok(condition, message);
  assertions++;
};
async function call(path, method = "GET", data, cookie = "") {
  const response = await fetch(`${base}/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Origin: base,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const json = await response.json();
  return { response, status: response.status, ...json };
}
try {
  console.log("Starting disposable PostgreSQL cluster for isolated tests…");
  repl = await startTestDatabase();
  const { sql } = repl;
  const uri = repl.url;
  await promisify(execFile)(process.execPath, ["scripts/seed-admin.mjs"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DATABASE_URL: uri,
      SEED_ADMIN_USERNAME: "testadmin",
      SEED_ADMIN_PASSWORD: password,
    },
    windowsHide: true,
  });
  check(
    (await sql`select 1 from pos.users where username = 'testadmin' and role = 'ADMIN' and active`).length === 1,
    "Documented bootstrap script creates the administrator",
  );
  server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--port", "3101"],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_URL: uri,
        JWT_SECRET: randomBytes(48).toString("hex"),
        NODE_ENV: "production",
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    },
  );
  server.stdout.on("data", (chunk) => {
    output = (output + chunk.toString()).slice(-12000);
  });
  server.stderr.on("data", (chunk) => {
    output = (output + chunk.toString()).slice(-12000);
  });
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error("Test server exited");
    try {
      if ((await fetch(`${base}/login`)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  check(ready, "Test server starts");
  check(
    (await call("/products")).status === 401,
    "Catalog API rejects anonymous requests",
  );
  check(
    (await fetch(`${base}/products`, { redirect: "manual" })).status === 307,
    "Protected page redirects to login",
  );
  const login = await call("/auth/login", "POST", {
    username: "testadmin",
    password,
  });
  check(login.status === 200, `Login succeeds: ${login.message}`);
  const cookie = login.response.headers.get("set-cookie").split(";")[0];


  const {settingSchema}=await import("../src/lib/validation.js");
  const keys=Object.keys(settingSchema.shape);
  const getConfig=async()=>{const s=(await call("/settings","GET",undefined,cookie)).data;const l=(await call("/loyalty/settings","GET",undefined,cookie)).data;return {...s,loyalty:l};};
  const clean=s=>Object.fromEntries(keys.filter(k=>s[k]!==undefined).map(k=>[k,s[k]]));
  let config=await getConfig();
  const saveConfig=async next=>{const result=await call("/settings","PATCH",clean(next),cookie);check(result.status===200,"Settings saved: "+result.message);config=await getConfig();return result;};
  check(config.checkout.defaultQuantity===1&&config.receipt.copies===1,"New defaults available");
  const invalid={...clean(config),businessName:"Should not persist",loyalty:{...config.loyalty,wallet:{...config.loyalty.wallet,cashbackPercentage:101}}};
  check((await call("/settings","PATCH",invalid,cookie)).status===400,"Combined save rejects invalid loyalty");
  check((await getConfig()).businessName===config.businessName,"Invalid combined save is atomic");
  check((await call("/loyalty/settings","PATCH",{...config.loyalty,visit:{...config.loyalty.visit,periodDays:0}},cookie)).status===400,"Legacy loyalty endpoint validates configuration");

  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1050}});
  const split=cookie.indexOf("=");await context.addCookies([{name:cookie.slice(0,split),value:cookie.slice(split+1),url:base}]);
  await context.addInitScript(()=>{window.print=()=>console.log("TEST_PRINT_REQUEST");});
  const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
  let settingsWrites=0;page.on("request",r=>{if(r.method()==="PATCH"&&r.url().endsWith("/api/settings"))settingsWrites++;});
  await page.goto(base+"/settings");
  const saveButton=page.getByRole("button",{name:"Save changes",exact:true});await page.getByText("All changes saved").waitFor();
  check(await saveButton.count()===0,"Nothing to save until something changes");
  // Business details were removed from the settings UI; exercise the draft flow on Invoice Prefix.
  const nav=page.getByRole("navigation",{name:"Settings sections"});
  const prefix=()=>page.getByLabel("Starts with",{exact:true});
  await prefix().fill("KT !");
  await saveButton.click();
  await page.locator(".sm-field .sm-error").first().waitFor();
  check(settingsWrites===0,"Invalid field blocks save");
  check(await page.getByText("Use letters, numbers and - only",{exact:true}).isVisible(),"The error says what to type");
  await page.getByLabel("Next number",{exact:true}).fill("");await prefix().fill("KT-");await saveButton.click();
  await page.locator(".sm-error").getByText("Fill this in",{exact:true}).waitFor();check(settingsWrites===0,"An empty number is explained in plain words");
  await page.getByLabel("Next number",{exact:true}).fill("1");
  await nav.getByRole("button",{name:"Payments",exact:true}).click();
  await nav.getByRole("button",{name:"Bill and receipt",exact:true}).click();
  check(await prefix().inputValue()==="KT-","Switching categories preserves draft");
  await saveButton.click();await page.getByText("Settings saved successfully",{exact:true}).waitFor();
  check(settingsWrites===1,"One settings request persists invoice and loyalty");
  await page.reload();await prefix().waitFor();
  check(await prefix().inputValue()==="KT-","Saved setting survives refresh");
  await prefix().fill("DISCARD-");
  await page.getByRole("button",{name:"Undo changes",exact:true}).click();
  await page.getByRole("alertdialog").getByRole("button",{name:"Undo changes",exact:true}).click();
  check(await prefix().inputValue()==="KT-","Discard restores saved values");

  const search=page.getByRole("textbox",{name:"Search settings"});
  await search.fill("bill numbers start");await page.locator(".sm-results").getByRole("button",{name:/bill numbers start/}).click();
  check(await page.getByLabel("Starts with",{exact:true}).isVisible(),"Search navigates to individual setting");
  await page.getByLabel("Starts with",{exact:true}).fill("KJ-");
  await page.getByLabel("Style",{exact:true}).selectOption("DATE_SEQUENCE");
  check((await page.locator(".sm-invoice-preview > strong").textContent()).startsWith("KJ-"+businessDate().replaceAll("-","")),"Invoice preview uses current IST date");
  await saveButton.click();await saveButton.waitFor({state:"detached"});
  await page.getByRole("button",{name:"See a sample receipt",exact:true}).click();
  await page.getByRole("dialog").waitFor();check(await page.getByText("Fresh Juice (sample)",{exact:true}).first().isVisible(),"Receipt preview uses clearly labeled sample");
  await page.getByRole("dialog").getByRole("button",{name:"Close",exact:true}).click();
  const sections=[["Order type and charges","Order type"],["QR menu and tables","QR menu"],["Tokens and kitchen","Tokens and kitchen ticket"],["Extra screens","Extra screens"],["Notifications","Notifications for the owner"],["Checkout","Adding items"]];
  const opened=(card)=>page.locator(".sm-content").getByRole("heading",{name:card,exact:true}).last().waitFor();
  await mkdir("test-results",{recursive:true});
  for(const [size,width,height] of [["desktop",1366,768],["tablet",820,1180],["phone",360,780]]){
    await page.setViewportSize({width,height});await page.goto(base+"/settings");
    if(size==="phone")await nav.waitFor();else await prefix().waitFor();
    await page.waitForTimeout(300);await page.screenshot({path:"test-results/settings-menu-"+size+".png",fullPage:size==="phone"});
    for(const [name,card] of sections){
      await nav.getByRole("button",{name,exact:true}).click();await opened(card);
      check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+" fits on "+size);
      if(name==="Tokens and kitchen")await page.screenshot({path:"test-results/settings-section-"+size+".png"});
      if(size==="phone"){await page.getByRole("button",{name:"All settings",exact:true}).click();await nav.waitFor();}
    }
  }
  await page.setViewportSize({width:1366,height:768});await page.goto(base+"/settings");await prefix().waitFor();
  for(const [words,result,card] of [["packing","Packing and delivery charge","Order type"],["call staff","Call staff buttons","QR menu"],["token","Token numbers","Tokens and kitchen ticket"],["kitchen screen","Kitchen screen","Extra screens"],["cash difference","Notification for a cash difference","Notifications for the owner"]]){
    await search.fill(words);await page.locator(".sm-results").getByRole("button",{name:new RegExp("^"+result)}).first().click();await opened(card);check(true,"Search opens "+result);
  }
  await page.setViewportSize({width:1280,height:700});
  await nav.getByRole("button",{name:"Loyalty and rewards",exact:true}).click();await page.locator(".sm-program").nth(4).getByRole("switch").click();
  await page.evaluate(()=>scrollTo(0,0));await page.waitForTimeout(200);
  const seen=async()=>{const box=await saveButton.boundingBox();return box.y>=0&&box.y+box.height<=700;};
  check(await seen(),"Save stays in view at the top of a long section");await page.evaluate(()=>scrollTo(0,99999));await page.waitForTimeout(200);check(await seen(),"Save stays in view at the end of a long section");
  await page.screenshot({path:"test-results/settings-savebar.png"});
  await page.getByRole("button",{name:"Undo changes",exact:true}).click();await page.getByRole("alertdialog").getByRole("button",{name:"Undo changes",exact:true}).click();
  await nav.getByRole("button",{name:"QR menu and tables",exact:true}).click();
  check(await page.getByText("Turn on QR menu first.",{exact:true}).count()===2,"A switch that cannot be used says why");
  await page.setViewportSize({width:1366,height:768});
  await search.fill("cashback");await page.locator(".sm-results").getByRole("button",{name:/^Wallet Cashback/}).click();
  await page.getByLabel("Cashback rate (%)",{exact:true}).fill("5");
  await page.getByLabel("Minimum purchase (₹)",{exact:true}).fill("100");
  await page.getByLabel("Maximum cashback per sale (₹)",{exact:true}).fill("100");
  await saveButton.click();await saveButton.waitFor({state:"detached"});
  await mkdir("test-results",{recursive:true});
  await page.screenshot({path:"test-results/settings-loyalty-desktop.png",fullPage:true});
  for(const program of ["Digital Stamp Card","Visit Streak","Birthday Reward","Member Tiers"]){const card=page.locator(".sm-program").filter({has:page.getByRole("heading",{name:program,exact:true})});await card.getByRole("button",{name:/^Change/}).click();check(await card.locator(".sm-program-fields").isVisible(),program+" configuration expands");}
  await page.getByRole("switch",{name:"Loyalty program",exact:true}).click();
  check(await page.locator(".sm-program").count()===5,"Disabled master retains all program cards");
  await page.getByRole("button",{name:"Undo changes",exact:true}).click();await page.getByRole("alertdialog").getByRole("button",{name:"Undo changes",exact:true}).click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Payments",exact:true}).click();
  await page.getByRole("switch",{name:"Accept Cash",exact:true}).click();await page.getByRole("switch",{name:"Accept UPI",exact:true}).click();await page.getByRole("switch",{name:"Accept Card",exact:true}).click();
  check(await page.getByText("Keep at least one way to pay turned on.",{exact:true}).isVisible(),"Payment UI prevents disabling final method");
  await page.getByRole("button",{name:"Undo changes",exact:true}).click();await page.getByRole("alertdialog").getByRole("button",{name:"Undo changes",exact:true}).click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Bill and receipt",exact:true}).click();
  await page.screenshot({path:"test-results/settings-invoice-desktop.png",fullPage:true});
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(250);
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Settings mobile does not overflow");
  await page.screenshot({path:"test-results/settings-mobile.png",fullPage:true,animations:"disabled"});
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Data and backup",exact:true}).click();
  await page.getByRole("button",{name:"Reset all settings",exact:true}).click();await page.getByRole("alertdialog").getByRole("button",{name:"Reset settings",exact:true}).click();
  await page.getByText("First settings loaded. Look through them, then save.",{exact:true}).waitFor();
  check(await saveButton.isEnabled(),"Reset stages defaults for review");
  await page.getByRole("button",{name:"Undo changes",exact:true}).click();await page.getByRole("alertdialog").getByRole("button",{name:"Undo changes",exact:true}).click();
  check((await getConfig()).invoicePrefix==="KJ-","Staged reset never changes database");
  // Phone: Back from an open section returns to the settings list, not the previous page.
  let confirms=0;const countConfirm=d=>{confirms++;d.dismiss();};page.on("dialog",countConfirm);
  await page.goto(base+"/dashboard");await page.goto(base+"/settings");
  const phoneList=page.getByRole("navigation",{name:"Settings sections"});
  await phoneList.getByRole("button",{name:"Payments",exact:true}).click();
  check(new URL(page.url()).searchParams.get("section")==="payments","Phone section adds a history entry");
  await page.goBack();await phoneList.waitFor();
  check(new URL(page.url()).pathname==="/settings","Phone Back from a section returns to the settings list");
  await phoneList.getByRole("button",{name:"Printing",exact:true}).click();
  await page.getByRole("switch",{name:/Print after every sale/}).first().click();check(await saveButton.isEnabled(),"Phone edit marks settings dirty");
  await page.getByRole("button",{name:"All settings",exact:true}).click();await phoneList.waitFor();
  await phoneList.getByRole("button",{name:"Payments",exact:true}).click();await page.goBack();await phoneList.waitFor();
  check(confirms===0&&await saveButton.isEnabled(),"Phone Back inside settings keeps the draft without a discard prompt");
  await page.getByRole("button",{name:"Undo changes",exact:true}).click();await page.getByRole("alertdialog").getByRole("button",{name:"Undo changes",exact:true}).click();
  await page.goBack();await page.waitForURL(url=>new URL(url).pathname==="/dashboard");
  check(true,"Phone Back from the settings list leaves Settings");
  page.off("dialog",countConfirm);
  for(const kind of ["sales","expenses","products","customers"]){const response=await fetch(base+"/api/settings?export="+kind,{headers:{Cookie:cookie}});check(response.ok&&response.headers.get("content-type").includes("text/csv"),kind+" CSV export works");}
  config=await getConfig();
  const category=await call("/categories","POST",{name:"Test Juice",active:true},cookie);
  const product=await call("/products","POST",{name:"Test Juice",categoryId:category.data._id,basePrice:200,active:true,available:true,variantsEnabled:false,addonsEnabled:false,variants:[],addons:[]},cookie);
  check(product.status===201,"Create isolated test product");
  check((await call("/day-sessions","POST",{action:"open",openingCash:0},cookie)).status===200,"Open isolated session");
  const checkout=async(extra={})=>call("/sales","POST",{requestId:randomUUID(),items:[{productId:product.data._id,quantity:1,note:"",addonIds:[]}],discount:{type:"fixed",value:0},paymentMethod:"Cash",...extra},cookie);
  await saveConfig({...config,checkout:{...config.checkout,customerPrompt:"REQUIRED",splitPayment:false,allowItemNotes:false,cashAmountEntry:false,defaultQuantity:2,allowCustomQuantity:false},discounts:{types:["percentage"],maximumPercentage:25,maximumFixed:50,requireReason:true}});
  check((await checkout()).status===400,"Server enforces customer requirement");
  const customer={name:"Test Customer",phone:"9999999999"};
  check((await checkout({customer})).status===400,"Server enforces quantity rules");
  const items=[{productId:product.data._id,quantity:2,note:"",addonIds:[]}];
  await page.setViewportSize({width:1440,height:1050});await page.goto(base+"/pos");
  await page.locator(".pos-product-card").first().click();
  check(await page.getByRole("button",{name:"Increase Test Juice",exact:true}).isDisabled(),"Custom quantity control respects Settings");
  check(await page.locator(".pos-quantity").textContent().then(t=>t.includes("2")),"Default quantity is used by product selection");
  check(await page.getByRole("button",{name:"Add note for Test Juice",exact:true}).count()===0,"Item note control hidden when disabled");
  await page.getByRole("button",{name: /^Charge/}).click();
  await page.locator(".cart-customer").getByRole("alert").waitFor();
  check(await page.getByRole("dialog",{name:"Payment",exact:true}).count()===0,"Required customer blocks checkout completion");
  await page.getByRole("combobox",{name:"Customer name",exact:true}).fill("Test Customer");
  await page.getByRole("combobox",{name:"Phone number",exact:true}).fill("9999999999");
  await page.getByRole("button",{name: /^Charge/}).click();
  await page.getByRole("button",{name:"Cash",exact:true}).click();
  check(await page.getByRole("switch",{name:"Split payment",exact:true}).count()===0,"Split control hidden when disabled");
  check(await page.getByLabel("Cash received",{exact:true}).count()===0,"Cash amount entry hidden when disabled");
  await page.getByRole("button",{name:"Back to cart",exact:true}).click();
  check((await checkout({customer,items,paymentMethod:"Split",payments:[{method:"Cash",amount:200},{method:"UPI",amount:200}]})).status===400,"Server enforces disabled split");
  check((await checkout({customer,items,cashReceived:500})).status===400,"Server enforces disabled cash entry");
  check((await checkout({customer,items:[{...items[0],note:"Forbidden"}]})).status===400,"Server enforces item notes");
  check((await checkout({customer,items,discount:{type:"percentage",value:30,reason:"Test"}})).status===400,"Server enforces percent limit");
  check((await checkout({customer,items,discount:{type:"percentage",value:10}})).status===400,"Server enforces discount reason");
  const sale=await checkout({customer,items,discount:{type:"percentage",value:10,reason:"Customer offer"}});
  check(sale.status===201 && sale.data.discount.reason==="Customer offer","Allowed discount and reason persist");
  const oldInvoice=sale.data.invoiceNumber;
  config=await getConfig();
  check((await call("/settings","PATCH",{...clean(config),startingNumber:config.lastIssuedSequence-1},cookie)).status===400,"Sequence cannot move below issued invoices");
  await saveConfig({...config,invoicePrefix:"NEW-",startingNumber:config.lastIssuedSequence+1,receipt:{...config.receipt,showLogo:false,showCustomer:false,showPayment:false,copies:2},checkout:{...config.checkout,customerPrompt:"OPTIONAL",allowCustomQuantity:true,defaultQuantity:1,allowItemNotes:true,splitPayment:true,cashAmountEntry:true},discountEnabled:false});
  check((await checkout({discount:{type:"fixed",value:10}})).status===400,"Global discount switch is enforced");
  check((await call("/sales/"+sale.data._id,"GET",undefined,cookie)).data.invoiceNumber===oldInvoice,"Existing invoice number remains unchanged");
  const nextSale=await checkout();check(nextSale.status===201&&nextSale.data.business.receipt.showCustomer===false&&nextSale.data.business.receipt.copies===2,"Receipt preferences snapshot with future sale");

  // All rewards use the existing checkout transaction, on disposable records.
  await saveConfig({...config,loyalty:{...config.loyalty,enabled:true,wallet:{...config.loyalty.wallet,enabled:true,cashbackPercentage:5,minimumBillAmount:100,maximumCashbackPerSale:100},stamp:{...config.loyalty.stamp,enabled:true,requiredPurchases:2},visit:{...config.loyalty.visit,enabled:true,requiredVisits:2,periodDays:10,countEverySale:true,minimumBillAmount:100},birthday:{...config.loyalty.birthday,enabled:true,rewardType:"WALLET",rewardValue:100,availability:"MONTH"}}});
  const [customerDoc]=await sql`select * from pos.customers where phone = ${customer.phone}`;
  await sql`update pos.customers set date_of_birth = ${new Date("2000-"+businessDate().slice(5)+"T00:00:00Z")}, loyalty = loyalty || ${{stampCount:0,availableStampRewards:0,visitCount:0,visitPeriodStart:new Date(),lastVisitRewardAt:null}}::jsonb where _id = ${customerDoc._id}`;
  const rewardSale=await checkout({customer,loyalty:{birthdayReward:true,walletAmount:0,stampReward:false}});
  check(rewardSale.status===201&&rewardSale.data.loyaltySummary.cashbackEarned===10,"Wallet cashback uses configured rate");
  check(rewardSale.data.loyaltySummary.rewardsUnlocked.includes("BIRTHDAY_WALLET")&&rewardSale.data.total===200,"Birthday wallet credit does not discount sale");
  const repeat=await checkout({customer});check(repeat.status===201&&repeat.data.loyaltySummary.rewardsUnlocked.includes("STAMP")&&repeat.data.loyaltySummary.rewardsUnlocked.includes("VISIT_STREAK"),"Stamp and visit rewards use configured thresholds");
  check((await checkout({customer,loyalty:{birthdayReward:true,walletAmount:0,stampReward:false}})).status===400,"Birthday reward cannot be claimed twice");
  const balanceBefore=(await sql`select loyalty from pos.customers where _id = ${customerDoc._id}`)[0].loyalty.walletBalance;
  await saveConfig({...config,loyalty:{...config.loyalty,wallet:{...config.loyalty.wallet,enabled:false},stamp:{...config.loyalty.stamp,enabled:false},visit:{...config.loyalty.visit,enabled:false},birthday:{...config.loyalty.birthday,enabled:false}}});
  const disabledRewardSale=await checkout({customer});
  check(disabledRewardSale.status===201&&disabledRewardSale.data.loyaltySummary.cashbackEarned===0&&disabledRewardSale.data.loyaltySummary.stampEarned===0&&disabledRewardSale.data.loyaltySummary.rewardsUnlocked.length===0,"Individual program switches affect checkout rewards");
  await saveConfig({...config,loyalty:{...config.loyalty,enabled:false}});
  check((await sql`select loyalty from pos.customers where _id = ${customerDoc._id}`)[0].loyalty.walletBalance===balanceBefore,"Disabling loyalty preserves balances");
  await page.setViewportSize({width:1440,height:1050});await page.goto(base+"/pos");await page.getByRole("heading",{name:"New sale",exact:true}).waitFor();
  check(await page.getByRole("spinbutton",{name:"Discount value"}).count()===0,"Discount controls hidden in POS when disabled");
  await saveConfig({...config,checkout:{...config.checkout,customerPrompt:"NEVER",showSuccess:false,autoPrint:false},upiId:"shop@upi"});
  await page.goto(base+"/pos");await page.locator(".pos-product-card").first().click();await page.getByRole("button",{name: /^Charge/}).click();
  check(await page.getByRole("combobox",{name:"Customer name",exact:true}).count()===0,"Never customer setting hides collection");
  await page.getByRole("button",{name:"GPay / UPI",exact:true}).click();
  await page.getByText("Pay to shop@upi",{exact:true}).waitFor();
  check(await page.getByRole("img",{name:/^UPI QR code for ₹/}).isVisible()&&await page.getByText("Waiting for payment",{exact:true}).isVisible(),"UPI ID shows a scannable QR and waiting state at checkout");
  await page.getByRole("button",{name:/^Show larger QR code for ₹/}).click();
  const zoom=page.getByRole("dialog",{name:"Scan to pay"});await zoom.waitFor();
  const zoomBox=await zoom.getByRole("img",{name:/^UPI QR code for ₹/}).boundingBox();
  check(zoomBox.width>=300&&await zoom.getByText("shop@upi",{exact:true}).isVisible(),"Tap to enlarge shows a large QR with the UPI ID");
  await page.keyboard.press("Escape");await zoom.waitFor({state:"hidden"});
  check(await page.getByRole("button",{name:/Complete sale/}).isVisible(),"Closing the enlarged QR returns to checkout");
  await page.getByRole("button",{name:/Complete sale/}).click();await page.getByText("Sale completed successfully",{exact:true}).waitFor();
  check(await page.getByRole("heading",{name:"Sale complete"}).count()===0,"Success modal setting is respected");
  await page.goto(base+"/settings");await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Printing",exact:true}).click();
  const printRequested=new Promise(resolve=>page.on("console",message=>{if(message.text().includes("TEST_PRINT_REQUEST"))resolve(true);}));
  await page.getByRole("button",{name:"Print a test receipt",exact:true}).click();
  check(await Promise.race([printRequested,new Promise(resolve=>setTimeout(()=>resolve(false),8000))]),"Test print invokes the browser print implementation");
  await page.getByRole("dialog").getByRole("button",{name:"Close",exact:true}).click();
  check(errors.length===0,"No browser runtime errors: "+errors.join("; "));
  console.log("PASS: "+assertions+" settings API, database and browser assertions.");
} catch(error) {console.error("TEST FAILED:",error.stack);process.exitCode=1;}
finally {await browser?.close();if(server){server.kill();await new Promise(r=>setTimeout(r,500));}await repl?.stop();}
