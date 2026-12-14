// Isolated authenticated browser verification. Never connects to the project database.
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import { businessDate } from "../src/lib/dates.js";

const base = "http://localhost:3108";
const password = randomBytes(6).toString("hex");
let repl, server, browser;
try {
  repl = await startTestDatabase();
  const { sql } = repl;
  const uri = repl.url;
  await insertRows(sql, "users", {
    name: "Reports Test Admin",
    username: "reportstest",
    passwordHash: await bcrypt.hash(password, 10),
    role: "ADMIN",
  });
  server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--port", "3108"],
    {
      windowsHide: true,
      stdio: "ignore",
      env: {
        ...process.env,
        NEXT_DIST_DIR: process.env.NEXT_DIST_DIR || ".cache/reports-build",
        DATABASE_URL: uri,
        JWT_SECRET: randomBytes(48).toString("hex"),
        NODE_ENV: "production",
      },
    },
  );
  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null)
      throw new Error("Isolated test server exited");
    try {
      if ((await fetch(`${base}/login`)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!ready) throw new Error("Isolated test server did not start");
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1050 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${base}/reports`);
  await expect(page).toHaveURL(/login/);
  await page.getByLabel("Username", { exact: true }).fill("reportstest");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/reports");
  async function call(path, body) {
    const response = await page.request.post(`${base}/api${path}`, {
      headers: { Origin: base },
      data: body,
    });
    const json = await response.json();
    if (!response.ok()) throw new Error(`${path}: ${json.message}`);
    return json.data;
  }
  const day = await call("/day-sessions", {
    action: "open",
    openingCash: 5000,
  });
  await page.goto(`${base}/reports`);
  await expect(
    page.getByText("No sales or expenses were recorded for this period."),
  ).toBeVisible();
  const [admin] = await sql`select * from pos.users where username = 'reportstest'`;
  const categoryId = randomBytes(12).toString("hex");
  const today = businessDate();
  const [regular] = await insertRows(sql, "customers", { name: "Report Regular", phone: "9876500001" });
  const [menuCategory] = await insertRows(sql, "categories", { name: "Shakes", normalizedName: "shakes" });
  await insertRows(sql, "products", { name: "Lonely Lime", categoryId: menuCategory._id, basePrice: 60 });
  const items = Array.from({ length: 12 }, (_, i) => ({
    productId: randomBytes(12).toString("hex"),
    productName: i === 11 ? "Z Best Juice" : `Juice ${i + 1}`,
    categoryId,
    categoryName: "Fresh Juice",
    quantity: 1,
    unitPrice: i === 11 ? 390 : 10,
    lineTotal: i === 11 ? 390 : 10,
    ...(i === 0 ? { variant: { name: "Large", price: 10 }, addons: [{ name: "Ice cream", price: 5 }] } : {}),
  }));
  await insertRows(sql, "sales", {
    invoiceNumber: "TEST-REPORT-1",
    requestId: "report-test-1",
    customerId: regular._id,
    customer: { name: regular.name, phone: regular.phone },
    daySessionId: day._id,
    cashier: { userId: admin._id, name: admin.name },
    items,
    subtotal: 500,
    total: 500,
    discount: { amount: 0 },
    tax: { amount: 0 },
    paymentMethod: "Split",
    payments: [
      { method: "Cash", amount: 200 },
      { method: "UPI", amount: 300 },
    ],
    createdAt: new Date(`${today}T23:00:00+05:30`),
  });
  await insertRows(sql, "sales", {
    invoiceNumber: "TEST-REPORT-VOID",
    requestId: "report-test-void",
    daySessionId: day._id,
    cashier: { userId: admin._id, name: admin.name },
    items: [],
    subtotal: 9999,
    total: 9999,
    status: "CANCELLED",
    paymentMethod: "Cash",
    payments: [{ method: "Cash", amount: 9999 }],
  });
  const expenseCategory = await call("/expense-categories", {
    name: "Ingredients",
    active: true,
  });
  await call("/expenses", {
    categoryId: expenseCategory._id,
    description: "Test fruit purchase",
    amount: 100,
    items: [{ name: "Mango", quantity: "5 kg", amount: 100 }],
    paymentMethod: "Cash",
    expenseDate: today,
    note: "",
  });
  await page.reload();
  await expect(page.locator(".report-kpi").first()).toContainText("500.00");
  await expect(page.locator(".report-kpi").nth(2)).toContainText("400.00");
  await expect(page.locator(".report-kpi").first()).toContainText("1 bill");
  await expect(page.locator(".report-kpi").nth(3)).toContainText("500.00");
  await expect(page.locator(".payment-list")).toContainText("40.0%");
  await expect(page.locator(".payment-list")).toContainText("60.0%");
  await expect(page.locator(".business-summary")).toContainText("11 PM");
  const tab = (name) => page.getByRole("group", { name: "Report section" }).getByRole("button", { name, exact: true }).click();
  const panel = (key) => page.locator(`.report-panel[data-section="${key}"]`);
  await tab("Sales");
  await expect(panel("sales")).toBeVisible();
  await expect(panel("overview")).toBeHidden();
  await expect(panel("sales").locator(".bill-sizes")).toContainText("₹500 – ₹999");
  await expect(panel("sales").locator(".busy-times")).toContainText("11 PM");
  await expect(panel("sales").locator(".report-voids")).toContainText("TEST-REPORT-VOID");
  await expect(panel("sales").locator(".report-voids")).toContainText("Cancelled");
  await tab("Customers");
  await expect(panel("customers").locator(".report-top-customers")).toContainText("Report Regular");
  await expect(panel("customers").locator(".report-kpi").first()).toContainText("100% of bills");
  await tab("Expenses");
  await expect(panel("expenses").locator(".report-purchased")).toContainText("Mango");
  await expect(panel("expenses").locator(".report-purchased")).toContainText("5 kg");
  await expect(panel("expenses").locator(".report-expense-categories")).toContainText("Ingredients");
  await tab("Cash register");
  await expect(panel("register").locator(".report-register")).toContainText("Open");
  await tab("Staff");
  await expect(panel("staff").locator(".report-cashier")).toHaveCount(1);
  await expect(panel("staff").locator(".report-cashier")).toContainText("Reports Test Admin");
  await tab("Products");
  await expect(panel("products").getByRole("region", { name: "Sizes sold" })).toContainText("Large");
  await expect(panel("products").locator(".report-addons")).toContainText("Ice cream");
  await expect(panel("products").locator(".report-unsold")).toContainText("Lonely Lime");
  await page.getByLabel("Sort products").selectOption("name");
  await expect(page.locator(".top-products > li").first()).toContainText(
    "Z Best Juice",
  );
  await page.getByLabel("Search products").fill("Juice 1");
  await expect(page.locator("#report-products tbody tr:visible")).toHaveCount(3);
  await page.getByLabel("Search products").fill("");
  await expect(page.locator("#report-products tbody tr:visible")).toHaveCount(
    10,
  );
  await page.getByRole("button", { name: "View all 12 products" }).click();
  await expect(page.locator("#report-products tbody tr:visible")).toHaveCount(
    12,
  );
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  const download = await downloadPromise;
  await mkdir("test-results", { recursive: true });
  await download.saveAs("test-results/reports-export.csv");
  const csv = await readFile("test-results/reports-export.csv", "utf8");
  for (const text of ["Mango", "Report Regular", "Lonely Lime", "Ice cream", "TEST-REPORT-VOID", "Cash register day"])
    if (!csv.includes(text)) throw new Error(`CSV export is missing ${text}`);
  await page.screenshot({
    path: "test-results/reports-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Show first 10" }).click();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("#report-products tbody tr:visible")).toHaveCount(
    12,
  );
  await page.pdf({
    path: "test-results/reports-print.pdf",
    format: "A4",
    printBackground: true,
  });
  await page.emulateMedia({ media: "screen" });
  await page.getByLabel("Period", { exact: true }).selectOption("custom");
  await page.getByLabel("From date", { exact: true }).fill("2020-01-01");
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(
    page.locator(".reports-workspace").getByRole("alert"),
  ).toContainText("366 days");
  await page.getByLabel("From date", { exact: true }).fill(today);
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(
    page.locator(".reports-workspace").getByRole("alert"),
  ).toHaveCount(0);
  for (const [name, key] of [["Overview", "overview"], ["Sales", "sales"], ["Products", "products"], ["Customers", "customers"], ["Expenses", "expenses"], ["Cash register", "register"], ["Staff", "staff"]]) {
    await page.getByRole("group", { name: "Report section" }).getByRole("button", { name, exact: true }).click();
    await page.waitForTimeout(900);
    await page.screenshot({ path: `test-results/reports-desktop-${key}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400); // Allow the existing sidebar resize transition to settle.
  await page.screenshot({
    path: "test-results/reports-mobile.png",
    fullPage: true,
  });
  for (const [name, key] of [["Sales", "sales"], ["Products", "products"], ["Customers", "customers"], ["Expenses", "expenses"], ["Cash register", "register"], ["Staff", "staff"], ["Overview", "overview"]]) {
    await page.getByRole("group", { name: "Report section" }).getByRole("button", { name, exact: true }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/reports-mobile-${key}.png`, fullPage: true });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    if (wide) throw new Error(`Reports ${name} overflows on mobile`);
  }
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth > innerWidth
      ? [...document.querySelectorAll("body *")]
          .filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest("[class*=overflow-x-auto]"))
          .slice(0, 8)
          .map((e) => `${e.tagName}.${String(e.className).slice(0, 60)} ${Math.round(e.getBoundingClientRect().right)}`)
      : null,
  );
  if (overflow)
    throw new Error(`Reports page overflows on mobile: ${overflow.join(" | ")}`);
  if (errors.length) throw new Error(errors.join("; "));
  console.log(
    "PASS: Reports tabs (sales, products, customers, expenses, cash register, staff), real API totals, split allocations, cancelled exclusion, all 24 hours, stable rankings, table expansion, CSV, print, custom dates and mobile layout.",
  );
} finally {
  await browser?.close();
  server?.kill();
  await repl?.stop();
}
