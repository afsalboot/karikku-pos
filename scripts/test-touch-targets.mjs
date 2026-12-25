import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { chromium } from "@playwright/test";
// Touch-first check: every visible control on phone (390px) and tablet (820px)
// must offer a tap area of at least 44x44px. Run with: npm run test:touch (after next build).
const base = "http://localhost:3105";
const failures = [];
let database, server, browser, cookie;
async function api(path, method = "GET", body) {
  const r = await fetch(`${base}/api${path}`, { method, headers: { "Content-Type": "application/json", Origin: base, ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const j = await r.json(); if (!r.ok) throw new Error(j.message); return { ...j, response: r };
}
try {
  database = await startTestDatabase(); const password = randomUUID();
  await insertRows(database.sql, "users", { name: "Admin", username: "admin", passwordHash: await bcrypt.hash(password, 10), role: "ADMIN", active: true });
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", "3105"], { windowsHide: true, stdio: "ignore", env: { ...process.env, DATABASE_URL: database.url, JWT_SECRET: randomUUID().repeat(2) } });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`${base}/login`)).ok) break; } catch {} await new Promise(r => setTimeout(r, 500)); }
  cookie = (await api("/auth/login", "POST", { username: "admin", password })).response.headers.get("set-cookie").split(";")[0];
  const cat = (await api("/categories", "POST", { name: "Fresh Juice", active: true })).data;
  for (const n of ["Mango Juice", "Lime Juice", "Orange Juice", "Avocado Shake"]) await api("/products", "POST", { name: n, categoryId: cat._id, basePrice: 80, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [] });
  await api("/day-sessions", "POST", { action: "open", openingCash: 1000 });
  browser = await chromium.launch({ headless: true });
  const audit = () => [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], summary, label:has(input[type=checkbox]), label:has(input[type=radio])')].filter(el => { const s = getComputedStyle(el); const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && !el.closest('[inert],[aria-hidden=true]') && !(el.matches('input[type=checkbox],input[type=radio]') && el.closest('label')); }).map(el => { const r = el.getBoundingClientRect(); const b = getComputedStyle(el, "::before"); const grow = b.content !== "none" && b.position === "absolute" ? Math.max(0, -parseFloat(b.top) || 0) * 2 : 0; return { grow, label: (el.getAttribute('aria-label') || el.innerText || el.placeholder || el.name || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40), w: Math.round(r.width + grow), h: Math.round(r.height + grow) }; }).filter(x => x.h < 44 || x.w < 44);
  for (const [tag, vp] of [["m", { width: 390, height: 844 }], ["t", { width: 820, height: 1180 }]]) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: tag === "m", reducedMotion: "reduce" });
    const [n, v] = cookie.split("="); await ctx.addCookies([{ name: n, value: v, url: base }]);
    const page = await ctx.newPage();
    for (const p of ["pos", "dashboard", "sales", "products", "customers", "expenses", "reports", "day-closing", "users", "settings", "account"]) {
      await page.goto(`${base}/${p}`); await page.waitForLoadState("networkidle"); await page.waitForTimeout(400);
      const bad = await page.evaluate(audit);
      const uniq = [...new Map(bad.map(b => [b.label + b.w + b.h, b])).values()];
      for (const b of uniq) failures.push(`${p} @${vp.width}px: "${b.label}" is ${b.w}x${b.h}`);
      if (p === "customers" && tag === "m") {
        await page.locator(".bottom-bar").getByRole("button", { name: "More" }).click();
        await page.waitForTimeout(300);
        for (const b of await page.evaluate(audit)) failures.push(`More @${vp.width}px: "${b.label}" is ${b.w}x${b.h}`);
      }
      if (p === "pos") {
        await page.getByRole("button", { name: /Mango Juice/ }).first().click();
        await page.waitForTimeout(300);
        if (tag === "m") { await page.locator(".pos-mobile-summary").click(); await page.waitForTimeout(500); }
        const c = await page.evaluate(audit); const u = [...new Map(c.map(b => [b.label + b.w + b.h, b])).values()];
        for (const b of u) failures.push(`cart @${vp.width}px: "${b.label}" is ${b.w}x${b.h}`);
      }
    }
    await ctx.close();
  }
  if (failures.length) { console.error("FAIL: touch targets under 44px\n  " + failures.join("\n  ")); process.exitCode = 1; }
  else console.log("PASS: every control on 11 pages and the cart is at least 44x44px at 390px and 820px.");
} catch (error) { console.error(error); process.exitCode = 1;
} finally { await browser?.close(); server?.kill(); await database?.stop?.(); process.exit(process.exitCode ?? 0); }
