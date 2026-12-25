// A weak connection: requests that are slow, hang or fail, and notifications
// in the Android app meanwhile. A small proxy between a real browser and the
// server plays the bad signal. Uses a disposable database and needs a
// production build (NEXT_DIST_DIR).
import { startTestDatabase, insertRows } from "./test-db.mjs";
import bcrypt from "bcryptjs";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { Agent, createServer, request as forward } from "node:http";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const port = 3151, base = "http://localhost:3152", real = `http://localhost:${port}`, googlePort = 3153;
let database, server, browser, checks = 0;
const check = (actual, expected, message) => { assert.deepEqual(actual, expected, message); checks += 1; };
const ok = (value, message) => { assert.ok(value, message); checks += 1; };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (test, message, ms = 20000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await test()) return void (checks += 1); assert.fail(message); };

// "good", "slow" (every answer 2.6 s late) or "dead" (nothing is ever answered).
let signal = "good";
const agent = new Agent({ keepAlive: true }), seen = [];
const proxy = createServer(async (request, response) => {
  const mode = signal, entry = { path: request.url, method: request.method, bytes: 0 };
  seen.push(entry);
  if (mode === "dead") return;
  if (mode === "slow") await wait(2600);
  const headers = { ...request.headers, host: `localhost:${port}` };
  if (headers.origin) headers.origin = real;
  const onward = forward(real + request.url, { method: request.method, headers, agent }, (reply) => {
    const location = reply.headers.location?.replace(real, base);
    response.writeHead(reply.statusCode, { ...reply.headers, ...(location ? { location } : {}) });
    reply.on("data", (part) => { entry.bytes += part.length; });
    reply.pipe(response);
  });
  onward.on("error", () => response.destroy());
  request.pipe(onward);
});

// Google: busy twice, then takes the message.
const pushes = [];
let busy = 0;
const google = createServer((request, response) => {
  let text = "";
  request.on("data", (part) => { text += part; }).on("end", () => {
    response.setHeader("Content-Type", "application/json");
    if (request.url === "/token") return response.end(JSON.stringify({ access_token: "test", expires_in: 3600 }));
    if (busy > 0) { busy -= 1; response.statusCode = 503; return response.end(JSON.stringify({ error: { status: "UNAVAILABLE" } })); }
    pushes.push(JSON.parse(text).message);
    response.end("{}");
  });
});

async function send(cookie, path, method = "GET", body, headers = {}) {
  const response = await fetch(`${real}/api${path}`, { method, headers: { "Content-Type": "application/json", Origin: real, ...(cookie ? { Cookie: cookie } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, headers: response.headers, ...(await response.json()) };
}

try {
  await Promise.all([new Promise((done) => proxy.listen(3152, done)), new Promise((done) => google.listen(googlePort, done))]);
  database = await startTestDatabase();
  const { sql } = database, password = randomUUID().slice(0, 12), passwordHash = await bcrypt.hash(password, 10);
  await insertRows(sql, "users", [{ name: "Owner", username: "owner", passwordHash, role: "ADMIN", active: true }]);
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(port)], { windowsHide: true, stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, DATABASE_URL: database.url, JWT_SECRET: randomUUID().repeat(2), FCM_ENDPOINT: `http://localhost:${googlePort}`, FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: "shop-test", client_email: "push@shop-test", token_uri: `http://localhost:${googlePort}/token`, private_key: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }) }) } });
  for (let i = 0; i < 80 && !(await fetch(`${real}/login`).then((r) => r.ok, () => false)); i++) await wait(250);
  const owner = (await send(null, "/auth/login", "POST", { username: "owner", password })).headers.get("set-cookie").split(";")[0];
  const api = async (...args) => { const result = await send(owner, ...args); assert.ok(result.success, `${args[0]}: ${result.message}`); return result.data; };
  const juice = await api("/categories", "POST", { name: "Juice", active: true });
  const photo = "https://res.cloudinary.com/demo/image/upload/v1/karikku/products/one.jpg";
  const make = (name, basePrice, more) => api("/products", "POST", { name, basePrice, categoryId: juice._id, active: true, variantsEnabled: false, addonsEnabled: false, variants: [], addons: [], ...more });
  const karikku = await make("Karikku", 80, { imageUrl: photo });
  for (let i = 1; i <= 40; i++) await make(`Lime ${i}`, 50);
  const { _id, createdAt, updatedAt, loyaltyEnabled, lastIssuedSequence, ...current } = await api("/settings");
  await api("/settings", "PATCH", { ...current, qrMenu: { enabled: true, ordering: true, tables: [{ id: "aaaaaaa1", name: "Table 1", code: "tableonecode" }] } });
  await api("/day-sessions", "POST", { action: "open", openingCash: 100 });
  const order = async () => { const result = await send(null, "/table/tableonecode", "POST", { requestId: randomUUID(), guest: randomUUID(), name: "Nila", note: "", shownTotal: 80, items: [{ productId: karikku._id, quantity: 1, note: "" }] }); assert.equal(result.status, 201, result.message); return result.data; };

  // ---- The menu is sent again only when it changed ----
  const menu = "/products?view=pos&active=true&limit=500&page=1";
  const full = await send(owner, menu), version = full.headers.get("x-version"), again = await send(owner, menu, "GET", undefined, { "X-Known-Version": version });
  check([full.data.items.length, again.unchanged, again.data], [41, true, undefined]);
  await api(`/products/${karikku._id}`, "PATCH", { available: false });
  check((await send(owner, menu, "GET", undefined, { "X-Known-Version": version })).data.items.length, 41, "Sold out reaches a device that has the old menu");
  await api(`/products/${karikku._id}`, "PATCH", { available: true });

  // ---- The Android app, in a browser that pretends to be it ----
  await mkdir("test-results", { recursive: true });
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), errors = [], photos = [];
  context.setDefaultTimeout(20000);
  const [name, value] = owner.split("=");
  await context.addCookies([{ name, value, url: base }]);
  await context.route("https://res.cloudinary.com/**", (route) => { photos.push(route.request().url()); return route.fulfill({ contentType: "image/svg+xml", headers: { "Access-Control-Allow-Origin": "*" }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>' }); });
  await context.addInitScript(() => {
    const listeners = {};
    window.phone = { registers: 0, fire: (event, data) => (listeners[event] || []).forEach((run) => run(data)) };
    window.androidBridge = { postMessage() {} };
    const names = ["checkPermissions", "requestPermissions", "createChannel", "register", "getDeliveredNotifications", "removeDeliveredNotifications"];
    window.Capacitor = {
      PluginHeaders: [{ name: "PushNotifications", methods: [...names.map((name) => ({ name, rtype: "promise" })), { name: "addListener", rtype: "callback" }, { name: "removeListener", rtype: "callback" }] }],
      nativePromise: async (plugin, method) => {
        if (plugin !== "PushNotifications") return {};
        if (method === "register") {
          window.phone.registers += 1;
          // The first try has no connection to Google.
          setTimeout(() => (window.phone.registers === 1 ? window.phone.fire("registrationError", { error: "SERVICE_NOT_AVAILABLE" }) : window.phone.fire("registration", { value: "phone-token:".padEnd(60, "x") })), 20);
        }
        return method.endsWith("Permissions") ? { receive: "granted" } : method.startsWith("getDelivered") ? { notifications: [] } : {};
      },
      nativeCallback: (plugin, method, options, callback) => {
        if (method === "addListener") (listeners[options.eventName] ||= []).push(callback);
        return "1";
      },
    };
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => { if (!/not implemented/.test(error.message)) errors.push(error.message); });
  // Saving this phone's address fails the first time as well.
  let refused = 0;
  await context.route("**/api/push-devices", (route) => (refused++ ? route.continue() : route.abort()));
  await page.goto(`${base}/pos`);
  await page.locator(".pos-product-card").first().waitFor();
  const devices = async () => (await sql`select 1 from pos.push_devices`).length;
  await until(async () => (await devices()) === 1, "The phone is registered after both steps failed once", 40000);
  ok(refused >= 2 && (await page.evaluate(() => window.phone.registers)) >= 2, "Both were tried again");
  check([...new Set(photos)], [photo.replace("/upload/", "/upload/c_limit,w_400,f_auto,q_auto/")], "Small copies of the photos");

  // Google is busy: tried again, and kept for hours for a phone out of reach
  busy = 2;
  const first = await order();
  await until(() => pushes.length === 1, "Sent once Google answers");
  check([pushes[0].data.id, pushes[0].data.path, pushes[0].android.ttl, pushes[0].android.priority], [first._id, "/orders", "14400s", "HIGH"]);

  // The page cannot reach the server, but the notification gets through
  await page.getByText("New order from Table 1").waitFor();
  signal = "dead";
  const second = await order();
  await until(() => pushes.length === 2, "The second notification");
  const deliver = (message, changes = {}) => page.evaluate((data) => window.phone.fire("pushNotificationReceived", data), { title: message.notification.title, body: message.notification.body, data: { ...message.data, ...changes } });
  const toast = page.locator("[data-sonner-toast]").filter({ hasText: "1 × Karikku · ₹80" });
  check(await toast.count(), 0);
  await deliver(pushes[1], { id: "late", at: String(Date.now() - 3600000) });
  await wait(300);
  check(await toast.count(), 0, "An hour old: only the list on the server knows if it is still open");
  await deliver(pushes[1]);
  await toast.waitFor();
  await page.screenshot({ path: "test-results/weak-notification.png" });
  await deliver({ notification: { title: "Cash short by ₹20", body: "Closed by Anu" }, data: { path: "/day-closing", id: "owner-1", at: String(Date.now()) } });
  await page.getByText("Cash short by ₹20").waitFor();
  checks += 2;

  // ---- No answer: said clearly, and billing goes on ----
  await page.getByText("The server is not answering. You can keep billing.").waitFor();
  checks += 1;
  await page.screenshot({ path: "test-results/weak-lost.png" });
  signal = "good";
  await page.getByText("The server is not answering.").waitFor({ state: "detached" });
  ok(await page.evaluate(() => navigator.onLine), "The device thought it was online all along");
  await until(() => page.evaluate(async () => Boolean(await (await caches.open("karikku-pages")).match("/pos"))), "New sale is saved on the device", 40000);
  await until(() => page.evaluate(async () => (await (await caches.open("karikku-photos")).keys()).length === 1).then((there) => there || page.reload().then(() => wait(1500)).then(() => false)), "Photos are kept on the device");

  // Opening the app with a dead signal: New sale, from the saved copy
  signal = "dead";
  let started = Date.now();
  await page.goto(`${base}/`, { waitUntil: "commit" });
  await page.locator(".pos-product-card").first().waitFor();
  const opened = Date.now() - started;
  ok(page.url().endsWith("/pos") && opened < 15000, `Opened in ${opened} ms`);
  signal = "good";
  await page.reload();
  await page.locator(".pos-product-card").first().waitFor();

  // ---- A page that fails to load comes right by itself ----
  let fails = 2;
  await context.route("**/api/customers?**", (route) => (fails-- > 0 ? route.abort() : route.continue()));
  await page.goto(`${base}/customers`);
  await page.getByText("Unable to reach the server").first().waitFor();
  await page.getByText("Unable to reach the server").first().waitFor({ state: "detached" });
  ok(fails < 0, "Without a tap");

  // ---- Slow, but working ----
  signal = "slow";
  started = Date.now();
  await page.goto(`${base}/orders`);
  await page.locator(".table-card").waitFor();
  check(await page.locator(".table-card").getByRole("button", { name: "Accept" }).count(), 2, `Both orders are there (${Date.now() - started} ms)`);
  ok(second._id);
  signal = "good";
  const heavy = seen.filter((entry) => entry.path.startsWith("/api/products?view=pos") && entry.bytes);
  await page.goto(`${base}/pos`);
  await page.locator(".pos-product-card").first().waitFor();
  const before = seen.length;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await until(async () => seen.slice(before).some((entry) => entry.path.startsWith("/api/table-orders")), "The app refreshes when it is back");
  ok(heavy[0].bytes > 1000, "The first copy is the whole menu");
  check(errors, []);
  console.log(`Weak network: ${checks} checks passed (opened on a dead signal in ${opened} ms, menu ${heavy[0].bytes} bytes)`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  proxy.closeAllConnections();
  proxy.close();
  google.close();
  await database?.stop?.();
}
