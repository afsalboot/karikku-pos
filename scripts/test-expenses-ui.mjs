// Isolated authenticated browser verification. Never connects to the project database.
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import { businessDate } from "../src/lib/dates.js";

const base = "http://localhost:3107";
const password = randomBytes(6).toString("hex");
let repl, server, browser;
try {
  repl = await startTestDatabase();
  const { sql } = repl;
  const uri = repl.url;
  await insertRows(sql, "users", {
    name: "Expense Test Admin",
    username: "expensetest",
    passwordHash: await bcrypt.hash(password, 10),
    role: "ADMIN",
  });
  server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--port", "3107"],
    {
      windowsHide: true,
      stdio: "ignore",
      env: {
        ...process.env,
        NEXT_DIST_DIR: ".cache/expenses-build",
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
  await page.goto(`${base}/expenses`);
  await expect(page).toHaveURL(/login/);
  await page.getByLabel("Username", { exact: true }).fill("expensetest");
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  // Sign-in returns to the protected page that redirected to login.
  await page.waitForURL("**/expenses");
  async function call(path, body) {
    const response = await page.request.post(`${base}/api${path}`, {
      headers: { Origin: base },
      data: body,
    });
    const json = await response.json();
    if (!response.ok()) throw new Error(`${path}: ${json.message}`);
    return json.data;
  }
  await call("/day-sessions", { action: "open", openingCash: 5000 });
  const category = await call("/expense-categories", {
    name: "Purchase",
    active: true,
  });
  await page.goto(`${base}/expenses`);
  await expect(
    page.getByRole("heading", { name: "No expenses recorded" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "This month", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("button", { name: "Add first expense", exact: true })
    .click();
  await page.getByRole("button", { name: "Save expense", exact: true }).click();
  await expect(page.getByText("Amount must be greater than 0.")).toBeVisible();
  await page.locator('[name="amount"]').fill("1250");
  await page.getByRole("button", { name: "Purchase", exact: true }).click();
  await page
    .locator('input[name="description"]')
    .fill("Fruit supplier delivery");
  await page.getByRole("button", { name: "Cash", exact: true }).click();
  await page.getByRole("button", { name: "Save expense", exact: true }).click();
  await expect(page.getByText("Expense added successfully.")).toBeVisible();
  for (let i = 0; i < 11; i++)
    await call("/expenses", {
      categoryId: category._id,
      description: `Packaging test ${i + 1}`,
      amount: 50,
      paymentMethod: i % 2 ? "Card" : "UPI",
      expenseDate: businessDate(),
      note: "Disposable browser test",
    });
  await page.reload();
  await expect(page.locator(".expense-table tbody tr.expense-row")).toHaveCount(10);
  await expect(page.locator(".expense-summary-card").first()).toContainText(
    "1,800.00",
  );
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.locator(".expense-table tbody tr.expense-row")).toHaveCount(2);
  await page.getByLabel("Rows per page").selectOption("25");
  await expect(page.locator(".expense-table tbody tr.expense-row")).toHaveCount(12);
  await mkdir("test-results", { recursive: true });
  await page.screenshot({
    path: "test-results/expenses-desktop.png",
    fullPage: true,
  });
  await page
    .getByLabel("Search expenses")
    .fill("1250");
  await expect(page.locator(".expense-table tbody tr.expense-row")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Open actions for Fruit supplier delivery" })
    .click();
  await page.getByRole("menuitem", { name: "View details" }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "Fruit supplier delivery",
  );
  await page.getByRole("button", { name: "Edit expense", exact: true }).click();
  await page.locator('[name="amount"]').fill("1300");
  await page
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await expect(page.getByText("Expense updated successfully.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "No matching expenses" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Clear filters", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Open actions for Fruit supplier delivery" })
    .click();
  await page.getByRole("menuitem", { name: "Delete expense" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("1,300.00");
  await page
    .getByRole("button", { name: "Delete expense", exact: true })
    .click();
  await expect(page.getByText("Expense deleted successfully.")).toBeVisible();
  await page.getByRole("button", { name: "Custom", exact: true }).click();
  await page.getByLabel("From date", { exact: true }).fill(businessDate());
  await page.getByLabel("To date", { exact: true }).fill(businessDate());
  await page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect(page.locator(".expense-table tbody tr.expense-row")).toHaveCount(11);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".expense-table-scroll")).toBeHidden();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByLabel("Expense payment")
    .selectOption("Card");
  await page.getByRole("button", { name: "Show expenses" }).click();
  await expect(page.locator(".expense-mobile-card")).toHaveCount(5);
  await page.screenshot({
    path: "test-results/expenses-mobile.png",
    fullPage: true,
  });
  if (
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  )
    throw new Error("Mobile page overflows horizontally");
  // Exceed the API's 100-row maximum to catch partial-page analytics regressions.
  for (let i = 0; i < 101; i++)
    await call("/expenses", {
      categoryId: category._id,
      description: `API pagination check ${i}`,
      amount: 1,
      paymentMethod: "Cash",
      expenseDate: businessDate(),
      note: "",
    });
  await page.goto(`${base}/expenses`);
  await expect(page.locator(".expense-summary-card").first()).toContainText(
    "651.00",
  );
  await expect(page.locator(".expense-summary-card").nth(1)).toContainText(
    "112",
  );
  // Purchases can list several items; the amount must equal their total.
  const mismatch = await page.request.post(`${base}/api/expenses`, {
    headers: { Origin: base },
    data: {
      categoryId: category._id,
      description: "Mismatched items",
      amount: 100,
      paymentMethod: "Cash",
      expenseDate: businessDate(),
      items: [{ name: "Sugar", quantity: "1 kg", amount: 60 }],
    },
  });
  if (mismatch.status() !== 400) throw new Error("Item total mismatch was accepted");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Add expense" });
  await form.getByRole("button", { name: "Purchase", exact: true }).click();
  await expect(form.getByText("Items bought", { exact: true })).toBeVisible();
  await form.getByLabel("Item 1 name").fill("Tender coconut");
  await form.getByLabel("Item 1 quantity").fill("40 pcs");
  await form.getByLabel("Item 1 cost").fill("1600");
  await form.getByLabel("Item 2 name").fill("Sugar");
  await form.getByLabel("Item 2 quantity").fill("2 kg");
  await form.getByLabel("Item 2 cost").fill("90");
  await form.getByLabel("Item 2 cost").press("Enter");
  await expect(form.getByLabel("Item 3 name")).toBeFocused();
  await form.getByLabel("Item 3 name").fill("Straws");
  await form.getByLabel("Item 3 cost").fill("40.50");
  await expect(form.locator(".expense-items-total")).toContainText("1,730.50");
  await form.getByRole("button", { name: "Remove item 3" }).click();
  await expect(form.locator(".expense-items-total")).toContainText("1,690.00");
  await form.getByRole("button", { name: "Cash", exact: true }).click();
  await page.screenshot({ path: "test-results/expense-items-form-mobile.png", fullPage: true });
  await form.getByRole("button", { name: "Save expense", exact: true }).click();
  await expect(page.getByText("Expense added successfully.")).toBeVisible();
  await page.getByLabel("Search expenses").fill("Sugar");
  await expect(page.locator(".expense-mobile-card")).toHaveCount(1);
  await expect(page.locator(".expense-mobile-card")).toContainText("Tender coconut 40 pcs, Sugar 2 kg");
  await expect(page.locator(".expense-mobile-card")).toContainText("1,690.00");
  await page.locator(".expense-mobile-card button").first().click();
  const details = page.getByRole("dialog", { name: "Expense details" });
  await expect(details.locator(".expense-detail-items li")).toHaveCount(2);
  await expect(details.locator(".expense-detail-items")).toContainText("40 pcs");
  await page.waitForTimeout(600);
  await page.screenshot({ path: "test-results/expense-items-details-mobile.png" });
  // Editing back to one amount clears the item list.
  await details.getByRole("button", { name: "Edit expense", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Edit expense" });
  await expect(edit.getByLabel("Item 2 name")).toHaveValue("Sugar");
  await edit.getByRole("button", { name: "Use one amount", exact: true }).click();
  await expect(edit.locator('[name="amount"]')).toHaveValue("1690");
  await edit.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByText("Expense updated successfully.")).toBeVisible();
  const saved = await (await page.request.get(`${base}/api/expenses?q=Tender`)).json();
  if (saved.data.items[0].items !== undefined && saved.data.items[0].items !== null)
    throw new Error("Switching to one amount kept the item list");
  if (errors.length) throw new Error(errors.join("; "));
  console.log(
    "PASS: authenticated expense create/edit/delete, validation, totals, search, pagination, custom dates, mobile filters and layout, itemised purchases; no browser runtime errors.",
  );
} finally {
  await browser?.close();
  server?.kill();
  await repl?.stop();
}
