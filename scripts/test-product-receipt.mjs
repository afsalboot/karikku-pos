import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
const base = "http://localhost:3102";
let repl, server, browser, cookie;
async function call(path, method = "GET", body) {
  const response = await fetch(`${base}/api${path}`, { method, headers: { "Content-Type": "application/json", Origin: base, ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, response, ...await response.json() };
}
try {
  repl = await startTestDatabase();
  const { sql } = repl;
  const uri = repl.url;
  const password = randomUUID();
  await insertRows(sql, "users", { name: "Test Admin", username: "focusedadmin", passwordHash: await bcrypt.hash(password, 10), role: "ADMIN", active: true });
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "3102"], { windowsHide: true, stdio: "ignore", env: { ...process.env, DATABASE_URL: uri, JWT_SECRET: randomUUID().repeat(2), NODE_ENV: "production" } });
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${base}/login`)).ok) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  const login = await call("/auth/login", "POST", { username: "focusedadmin", password });
  assert.equal(login.status, 200, login.message);
  cookie = login.response.headers.get("set-cookie").split(";")[0];
  const category = (await call("/categories", "POST", { name: "Juices", active: true })).data;
  const input = { name: "Special Mango", categoryId: category._id, basePrice: 80, active: true, special: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [] };
  const a = (await call("/products", "POST", input)).data;
  const b = (await call("/products", "POST", { ...input, name: "Regular Lime", special: false })).data;
  assert.equal(a.special, true);
  assert.equal((await call("/products?special=true")).data.total, 1);
  await sql`update pos.settings set data = jsonb_set(jsonb_set(data || '{"paymentMethods":["Cash","UPI"]}'::jsonb, '{loyalty,enabled}', 'false'), '{checkout,autoPrint}', 'false') where _id = 'shop'`;
  assert.equal((await call("/day-sessions", "POST", { action: "open", openingCash: 0 })).status, 200);
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => {
    window.print = () => {
      window.parent.__printedReceipt = {
        html: document.documentElement.outerHTML,
        pageRule: document.getElementById("thermal-receipt-page")?.textContent,
      };
    };
  });
  const [name, value] = cookie.split("=");
  const page = await context.newPage();
  const animationErrors = [];
  page.on("pageerror", error => animationErrors.push(error.message));
  const checkoutRequests = [];
  page.on("request", request => { if (request.method() === "POST" && request.url().endsWith("/api/sales")) checkoutRequests.push(request); });
  await page.goto(`${base}/login`);
  await page.getByLabel("Username", {exact:true}).fill("focusedadmin");
  await page.getByLabel("Password", {exact:true}).fill(password);
  const loginStarted = Date.now();
  await page.getByRole("button", {name:/Sign in/i}).click();
  await page.waitForURL("**/dashboard");
  console.log(`Browser login to dashboard: ${Date.now()-loginStarted}ms (isolated local database)`);
  await page.goto(`${base}/products`);
  await page.getByRole("button", { name: "Select Special Mango", exact: true }).click();
  assert.equal(await page.getByRole("button", { name: "Select Special Mango", exact: true }).getAttribute("aria-pressed"), "true", "Tapping the picture selects the product");
  assert.equal(await page.locator("main input[type=checkbox]").count(), 0, "Products list has no checkboxes");
  const selectAll = page.getByRole("checkbox", { name: "Select all products on this page" });
  assert.equal(await selectAll.getAttribute("aria-checked"), "mixed", "Some selected shows a minus");
  await page.getByRole("region", { name: "Selected products" }).screenshot({ path: "test-results/selection-bar-some.png" });
  await selectAll.click();
  assert.equal(await selectAll.getAttribute("aria-checked"), "true", "Select all ticks the box");
  await page.getByRole("region", { name: "Selected products" }).screenshot({ path: "test-results/selection-bar-all.png" });
  await selectAll.click();
  await page.getByRole("region", { name: "Selected products" }).waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Select Special Mango", exact: true }).click();
  await page.getByRole("button", { name: "Edit selected", exact: true }).click();
  await page.getByLabel(/Base price \(INR\)/).fill("95");
  await page.getByRole("group", { name: "Availability" }).getByRole("button", { name: "Sold out", exact: true }).click();
  assert.match(await page.getByRole("dialog").getByRole("region", { name: "Selected products" }).innerText(), /₹80\.00\s*₹95\.00/, "Preview shows the price before and after");
  await page.getByRole("dialog").screenshot({ path: "test-results/mass-update.png" });
  const desktopViewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  const footer = page.getByRole("dialog").locator(".modal-footer");
  const [cancelBox, applyBox, summaryBox] = await Promise.all([
    footer.getByRole("button", { name: "Cancel" }).boundingBox(),
    footer.getByRole("button", { name: "Apply changes" }).boundingBox(),
    footer.locator("span[aria-live]").boundingBox(),
  ]);
  assert.ok(Math.abs(cancelBox.y - applyBox.y) < 2, "Phone footer keeps Cancel and Apply on one row");
  assert.ok(cancelBox.y > summaryBox.y + summaryBox.height - 1, "Phone footer puts the summary above the buttons");
  await footer.screenshot({ path: "test-results/mass-update-footer-phone.png" });
  await page.setViewportSize(desktopViewport);
  await page.getByRole("group", { name: "Availability" }).getByRole("button", { name: "Keep", exact: true }).click();
  await page.getByRole("button", { name: "Apply changes" }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal((await call(`/products/${a._id}`)).data.basePrice, 95);
  assert.equal((await call(`/products/${b._id}`)).data.basePrice, 80);
  await page.goto(`${base}/pos`);
  await page.getByRole("button", { name: "Special", exact: true }).click();
  await page.getByRole("button", { name: /Special Mango/ }).click();
  await page.getByRole("button", { name: /^Charge/ }).click();
  const methods = page.locator(".checkout-methods");
  await methods.waitFor();
  assert.equal(await methods.locator("button:not([role=switch])").count(), 2);
  const widths = await methods.evaluate(el => { const box = el.getBoundingClientRect(), kids = [...el.children].map(b => b.getBoundingClientRect()); return { left: kids[0].left - box.left, right: box.right - kids.at(-1).right, heights: kids.map(k => Math.round(k.top)) }; });
  assert.ok(widths.left < 2 && widths.right < 2 && new Set(widths.heights).size === 1, `Method tiles fill one row: ${JSON.stringify(widths)}`);
  await mkdir("test-results", { recursive: true });
  await page.screenshot({ path: "test-results/checkout-two-methods.png", fullPage: true });
  await page.getByRole("button", { name: "GPay / UPI", exact: true }).click();
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await page.locator(".receipt").first().waitFor();
  assert.equal(checkoutRequests.length, 1, "One checkout submission creates one sale request");
  assert.equal(await page.locator('.thermal-printer').count(), 0, 'Sale complete shows no receipt preview');
  assert.equal(await page.locator('.receipt-print-source .receipt').count(), 1, 'Receipt stays ready to print');
  await page.getByRole('button', {name:"Print receipt",exact:true}).click();
  await page.waitForFunction(() => window.__printedReceipt?.pageRule?.includes('@page'));
  const earlyPrint = await page.evaluate(() => {
    const doc = new DOMParser().parseFromString(window.__printedReceipt.html,'text/html');
    return {receipts:doc.querySelectorAll('.receipt').length, animatedWrappers:doc.querySelectorAll('.thermal-paper,.thermal-feed-window').length};
  });
  assert.equal(earlyPrint.receipts,1);
  assert.equal(earlyPrint.animatedWrappers,0,'Printed invoice contains no moving wrappers');
  const fullscreen = await page.locator('dialog[open]').boundingBox();
  assert.equal(fullscreen.width,1280); assert.equal(fullscreen.height,900);
  assert.equal(await page.locator('dialog[open]').evaluate(el=>getComputedStyle(el).borderWidth),'0px');
  await page.screenshot({path:'test-results/sale-complete-desktop.png'});
  assert.doesNotMatch(await page.locator(".receipt").first().innerText(), /Cashback earned|Stamps earned|Wallet used/);
  assert.doesNotMatch(await page.locator(".receipt").first().innerText(), /Juice POS/);
  assert.doesNotMatch(await page.locator(".receipt").first().innerText(), /Powered by/);
  assert.match(await page.locator(".receipt").first().innerText(), /Date\s+\d{1,2} \w{3} \d{4}, \d{1,2}:\d{2}\s?[ap]m/i);
  assert.match(await page.locator(".receipt").first().innerText(), /Ph 95265 32437/);
  assert.equal(await page.locator(".receipt-brand img").first().getAttribute("src"), "/receipt-logo.jpeg");
  assert.match(await page.locator(".receipt").first().innerText(), /Paid by\s+GPay \/ UPI/);
  assert.match(await page.locator(".receipt").first().innerText(), /Thank you!\s+Visit again/);
  await page.screenshot({ path: "test-results/receipt-redesign.png", fullPage: true, animations: "disabled" });
  await page.getByRole("button", { name:"Print receipt", exact: true }).click();
  await page.waitForFunction(() => window.__printedReceipt?.pageRule?.includes("@page"));
  const printed = await page.evaluate(() => window.__printedReceipt);
  assert.match(printed.pageRule, /@page\s*\{ size: auto; margin: 0;/);
  assert.doesNotMatch(printed.pageRule, /@page\s*\{ size: (?:80|58)mm \d+mm/);
  assert.doesNotMatch(printed.pageRule, /80mm auto/);
  await page.emulateMedia({ media: "print" });
  assert.equal(await page.locator(".receipt").first().evaluate(el => getComputedStyle(el).color), "rgb(0, 0, 0)");
  const printPage = await context.newPage();
  // Let the login page finish hydrating first, or it can overwrite the receipt.
  await printPage.goto(`${base}/login`, { waitUntil: "networkidle" });
  await printPage.setContent(printed.html);
  await printPage.emulateMedia({ media: "print" });
  const contrast = await printPage.locator('.receipt').first().evaluate(async el => {
    const logo = el.querySelector('.receipt-brand img');
    await logo.decode();
    const canvas = document.createElement('canvas');
    canvas.width = logo.naturalWidth;
    canvas.height = logo.naturalHeight;
    const context = canvas.getContext('2d');
    context.drawImage(logo, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let black = 0, grey = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] === 0) black++;
      if (![0, 255].includes(pixels[i]) || pixels[i] !== pixels[i + 1] || pixels[i] !== pixels[i + 2] || pixels[i + 3] !== 255) grey++;
    }
    const columns = getComputedStyle(el.querySelector('.receipt-columns'));
    const total = getComputedStyle(el.querySelector('.receipt-total.grand'));
    const receipt = getComputedStyle(el);
    return { black, grey, cashierLine: columns.borderTopWidth, cashierStyle: columns.borderTopStyle, cashierColor: columns.borderTopColor, totalLine: total.borderBottomWidth, top: parseFloat(receipt.paddingTop), bottom: parseFloat(receipt.paddingBottom) };
  });
  assert.ok(contrast.black > 10000, 'Printed logo retains visible black artwork');
  assert.equal(contrast.grey, 0, 'Thermal logo contains only opaque pure black/white pixels');
  assert.equal(contrast.cashierLine, '2px');
  assert.equal(contrast.cashierStyle, 'solid');
  assert.equal(contrast.cashierColor, 'rgb(0, 0, 0)');
  assert.equal(contrast.totalLine, '3px');
  assert.equal(contrast.top, 0, 'No added blank feed above the logo');
  assert.equal(contrast.bottom, 0, 'Footer feed is an explicit marked spacer rather than trimmable padding');
  const printMetrics = await printPage.locator('.receipt').first().evaluate(el => {
    const box = el.getBoundingClientRect();
    const logo = el.querySelector('.receipt-brand img');
    return { width: box.width * 25.4 / 96, height: Math.ceil(el.scrollHeight * 25.4 / 96) + 2, top: box.top, logo: logo?.src.startsWith('data:image/png'), logoHeight: logo?.getBoundingClientRect().height, overflow: [...el.querySelectorAll('*')].some(child => child.getBoundingClientRect().right > box.right + 1) };
  });
  assert.ok(Math.abs(printMetrics.width - 72) < 0.1, 'Content stays within the 72mm printable area');
  assert.equal(printMetrics.top, 0, 'Receipt starts at the top of the selected paper');
  assert.equal(printMetrics.logo, true, 'Print logo is embedded without external image dependencies');
  assert.ok(printMetrics.logoHeight > 20 && printMetrics.logoHeight < 110);
  assert.equal(printMetrics.overflow, false, 'Amounts stay inside the printable area');
  await printPage.locator('.receipt').first().screenshot({ path: 'test-results/receipt-print-safe.png' });
  // Emulate POS80's selected fixed sheet. The application must start at its top,
  // and place real ink after the desired gap so blank-tail trimming retains it.
  const pdf = await printPage.pdf({ path: "test-results/receipt-redesign.pdf", width: '80mm', height: '210mm', preferCSSPageSize: true, printBackground: true });
  const mediaBoxes = [...pdf.toString("latin1").matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/g)];
  assert.equal(mediaBoxes.length, 1, "Receipt fits on one thermal page");
  assert.ok(Math.abs(Number(mediaBoxes[0][1]) * 25.4 / 72 - 80) < 0.5, "PDF page itself is 80mm wide");
  assert.ok(Math.abs(Number(mediaBoxes[0][2]) * 25.4 / 72 - 210) < 0.5, 'No short custom page replaces the selected printer sheet');
  const footerGap = await printPage.locator('.receipt').first().evaluate(el => {
    const space = el.querySelector('.receipt-cut-space');
    const mark = space.querySelector('.receipt-end-mark');
    const footerLine = space.previousElementSibling;
    return {
      distance: (mark.getBoundingClientRect().top - footerLine.getBoundingClientRect().bottom) * 25.4 / 96,
      height: space.getBoundingClientRect().height * 25.4 / 96,
      markWidth: mark.getBoundingClientRect().width * 25.4 / 96,
      ink: getComputedStyle(mark).borderBottomColor,
      thickness: parseFloat(getComputedStyle(mark).borderBottomWidth) * 25.4 / 96,
      markTop: el.querySelector('.receipt-mark').getBoundingClientRect().top,
      markInk: getComputedStyle(el.querySelector('.receipt-mark')).backgroundColor,
    };
  });
  assert.ok(footerGap.distance >= 9.5, 'Cut mark preserves about 10mm below the final footer line');
  assert.ok(Math.abs(footerGap.height - 10) < 0.1);
  assert.ok(Math.abs(footerGap.markWidth - 4) < 0.1);
  assert.equal(footerGap.ink, 'rgb(0, 0, 0)');
  assert.ok(footerGap.thickness > 0, 'Trailing space is protected by actual printed ink');
  assert.equal(footerGap.markTop, 0, 'Printer mark begins at the selected sheet top');
  assert.equal(footerGap.markInk, 'rgb(0, 0, 0)', 'Printer mark is solid black');
  console.log(`Thermal PDF: ${(Number(mediaBoxes[0][1]) * 25.4 / 72).toFixed(1)}mm wide, ${(Number(mediaBoxes[0][2]) * 25.4 / 72).toFixed(1)}mm high`);
  const sales = (await call("/sales")).data.items;
  assert.equal(sales.length, 1);
  const storedSale = (await call(`/sales/${sales[0]._id}`)).data;
  const longInvoice = { ...storedSale, invoiceNumber: 'ANIMATION-PREVIEW', business: { ...storedSale.business, footer: 'Thanks for visiting Karikku.' }, items: Array.from({length: 40}, (_, i) => ({ ...storedSale.items[0], productName: `Receipt line ${i + 1}` })) };
  await page.emulateMedia({ media: 'screen', reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.getByRole('button', { name: 'New sale', exact: true }).click();
  await page.getByRole('button', { name: /Special Mango/ }).click();
  await page.locator('.pos-mobile-summary').click();
  await page.getByRole('button', { name: /^Charge/ }).click();
  await page.getByRole('button', { name: 'GPay / UPI', exact: true }).click();
  // Browser-only response fixture to test long paper without storing a test sale.
  await page.route('**/api/sales', route => route.request().method() === 'POST'
    ? route.fulfill({ status: 201, json: { success: true, data: longInvoice } }) : route.continue());
  await page.getByRole('button', { name: /Complete sale/ }).click();
  await page.getByRole('region', { name: 'Sale summary' }).waitFor();
  assert.match(await page.locator('.receipt-print-source').innerText(), /Thanks for visiting Karikku\./);
  await page.screenshot({ path: 'test-results/sale-complete-tablet.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.locator('dialog[open]').evaluate(el => el.scrollWidth <= el.clientWidth), 'No sideways scroll on phone');
  await page.screenshot({ path: 'test-results/sale-complete-mobile.png' });
  await page.getByRole('button', { name: 'New sale', exact: true }).click();
  await page.unroute('**/api/sales');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1280, height: 900 });
  const ids = [a._id, b._id];
  assert.equal((await call("/products/bulk", "PATCH", { action: "update", ids, changes: { special: true, available: false } })).status, 200);
  assert.equal((await call("/products?special=true")).data.total, 2);
  assert.equal((await call("/products/bulk", "PATCH", { action: "delete", ids: [a._id, "1234567890abcdef12345678"] })).status, 409);
  assert.equal((await call(`/products/${a._id}`)).status, 200);
  assert.equal((await call("/products/bulk", "PATCH", { action: "delete", ids })).data.count, 2);
  const preserved = (await call(`/sales/${sales[0]._id}`)).data;
  assert.equal(preserved.items[0].productName, "Special Mango");
  assert.equal(preserved.total, 95);
  await page.emulateMedia({ media: "screen" });
  await page.goto(`${base}/settings`);
  await page.getByRole("heading", { name: "Invoice numbering", exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: "General", exact: true }).count(), 0);
  assert.equal(await page.locator('input[type="file"]').count(), 0);
  assert.equal(await page.getByLabel("Business Name", { exact: true }).count(), 0);
  await page.getByLabel("Invoice prefix", { exact: true }).fill("INV-");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.getByRole("button", { name: "Save changes", exact: true }).isDisabled();
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some(b => b.textContent.includes("Save changes") && b.disabled));
  assert.equal((await call("/settings")).data.invoicePrefix, "INV-");
  await page.screenshot({ path: "test-results/settings-without-business.png", fullPage: true });
  await page.getByLabel("Paper width", { exact: true }).selectOption("58mm");
  await page.getByRole("button", { name: "Preview receipt", exact: true }).click();
  await page.locator(".receipt").first().waitFor();
  await page.evaluate(() => { window.__printedReceipt = null; });
  await page.getByRole("button", { name:"Print receipt", exact: true }).click();
  await page.waitForFunction(() => window.__printedReceipt?.pageRule?.includes("width: 58mm"));
  const narrowPrinted = await page.evaluate(() => window.__printedReceipt);
  await printPage.setContent(narrowPrinted.html);
  const narrowPdf = await printPage.pdf({ path: "test-results/receipt-58mm.pdf", width: '58mm', height: '210mm', preferCSSPageSize: true, printBackground: true });
  const narrowBoxes = [...narrowPdf.toString("latin1").matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/g)];
  assert.equal(narrowBoxes.length, 1);
  assert.ok(Math.abs(Number(narrowBoxes[0][1]) * 25.4 / 72 - 58) < 0.5);

  // Visual fixture only: intercept the read response, never insert example sales.
  const sample = { ...preserved, invoiceNumber: "INV-20260915-028", createdAt: "2026-09-14T19:21:00.000Z", cashier: { name: "Safwan" }, customer: null, paymentMethod: "Cash", payments: [{ method: "Cash", amount: 1320 }], cashReceived: 1320, changeGiven: 0, subtotal: 1320, total: 1320, discount: { amount: 0 }, business: { ...preserved.business, receiptSize: "80mm", receipt: { showLogo: true, showCashier: true, showPayment: true } }, items: [
    { productName: "Chocolate Shake", quantity: 2, unitPrice: 80, lineTotal: 160, addons: [], addonTotal: 0 },
    { productName: "Classic Karikku Shake", quantity: 2, unitPrice: 80, lineTotal: 160, addons: [], addonTotal: 0 },
    { productName: "Pista Karikku Shake", quantity: 10, unitPrice: 100, lineTotal: 1000, addons: [], addonTotal: 0 },
  ] };
  const visualContext = await browser.newContext({ viewport: { width: 1280, height: 1200 }, deviceScaleFactor: 3.2 });
  await visualContext.addCookies([{ name, value, url: base }]);
  const visual = await visualContext.newPage();
  const browserErrors = [];
  visual.on("pageerror", error => browserErrors.push(error.message));
  await visual.route(`**/api/sales/${sales[0]._id}`, route => route.fulfill({ json: { success: true, data: sample } }));
  await visual.goto(`${base}/sales/${sales[0]._id}`);
  await visual.getByRole("button", { name: "Print / Reprint", exact: true }).click();
  const sampleReceipt = visual.locator(".receipt").first();
  await sampleReceipt.waitFor();
  await sampleReceipt.locator("img").evaluate(img => img.decode());
  await sampleReceipt.screenshot({ path: "test-results/receipt-reference-match.png" });
  assert.equal(await sampleReceipt.locator(".receipt-item").count(), 3);
  assert.equal(await sampleReceipt.locator(".grand").innerText(), "TOTAL\n₹1,320.00");
  await visual.setViewportSize({ width: 390, height: 1000 });
  await visual.screenshot({ path: "test-results/receipt-mobile.png", fullPage: true });
  assert.ok(await sampleReceipt.evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.deepEqual(browserErrors, []);
  await visualContext.close();
  assert.equal((await call("/auth/me")).status, 200);
  await sql`update pos.users set token_version = token_version + 1 where username = 'focusedadmin'`;
  assert.equal((await call("/auth/me")).status, 401, "A new request immediately sees revoked authentication");
  const revokedPage = await fetch(`${base}/pos`, { headers: { Cookie: cookie }, redirect: "manual" });
  assert.equal(revokedPage.status, 307, "Server-rendered page rejects revoked authentication");
  console.log("PASS: Settings removal and save, 58mm PDF, reference fixture, mobile receipt, no browser runtime errors.");
  assert.deepEqual(animationErrors, []);
  console.log("PASS: sale complete without receipt preview, borderless fullscreen, shared website receipt, print actions, reduced motion, long receipts, tablet/mobile layouts, no animation runtime errors.");
  console.log("PASS: bulk update/delete, atomic stale selection, Special filter, preserved invoices, browser bulk editor, payment spacing, disabled loyalty receipt, print styling.");
} finally {
  await browser?.close();
  server?.kill();
  await repl?.stop();
}
