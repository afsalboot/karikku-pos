// Real tablet emulator for Karikku POS.
//
//   npm run emulate                      -> http://localhost:3000/pos on a Galaxy Tab
//   npm run emulate -- --device=ipad-air --landscape --url=http://localhost:3000/dashboard
//
// Opens two Chromium windows: the device screen and a control panel. The device
// screen uses Chrome's own device emulation (the same engine as DevTools device
// mode): exact CSS viewport, device pixel ratio, mobile viewport rules, touch
// events instead of mouse events, (pointer: coarse) / (hover: none), tablet user
// agent and screen orientation. Status, navigation and browser bars are taken off
// the height the way the real device does, so "App" mode matches the Capacitor build.
// The login survives between runs (profile kept in .emulator-profile/).

import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IPAD_UA =
  "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

// Portrait CSS viewport of the full screen, as the device's browser reports it.
export const DEVICES = {
  "galaxy-tab-a": { name: "Galaxy Tab A8 / A9+ (10.5–11\")", os: "android", w: 800, h: 1280, dpr: 1.5 },
  "galaxy-tab-s9": { name: "Galaxy Tab S9 (11\")", os: "android", w: 800, h: 1280, dpr: 2 },
  "android-8": { name: "Android 8\" (Lenovo Tab M8)", os: "android", w: 600, h: 962, dpr: 1.33 },
  "ipad-mini": { name: "iPad mini (8.3\")", os: "ios", w: 744, h: 1133, dpr: 2 },
  "ipad-air": { name: "iPad / iPad Air (10.9\")", os: "ios", w: 820, h: 1180, dpr: 2 },
  "ipad-pro-11": { name: "iPad Pro 11\"", os: "ios", w: 834, h: 1194, dpr: 2 },
  "ipad-pro-13": { name: "iPad Pro 12.9\"", os: "ios", w: 1024, h: 1366, dpr: 2 },
};

// System UI that the page never gets, in CSS px: [top, bottom] in each mode.
const BARS = {
  android: { app: [24, 48], browser: [24 + 56, 48], full: [0, 0] }, // status bar, Chrome toolbar, nav/taskbar
  ios: { app: [24, 20], browser: [24 + 50, 20], full: [0, 0] }, // status bar, Safari toolbar, home indicator
};

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return fallback;
  return hit.includes("=") ? hit.slice(hit.indexOf("=") + 1) : true;
};

const state = {
  device: DEVICES[arg("device")] ? arg("device") : "galaxy-tab-a",
  landscape: Boolean(arg("landscape", false)),
  mode: ["app", "browser", "full"].includes(arg("mode")) ? arg("mode") : "app",
  zoom: arg("zoom", "fit"), // "fit" or a number such as 0.75
};
const startUrl = arg("url", "http://localhost:3000/pos");
const origin = new URL(startUrl).origin;

const PANEL_W = 380;
let screenSize = { w: 1920, h: 1040 };
let frame = { w: 16, h: 88 }; // device window border + title bar, measured below
let cdp, devicePage, panel;

function metrics() {
  const d = DEVICES[state.device];
  let [w, h] = [d.w, d.h];
  if (state.landscape) [w, h] = [h, w];
  const [top, bottom] = BARS[d.os][state.mode];
  const vh = h - top - bottom;
  const fit = Math.min(1, (screenSize.h - frame.h - 8) / vh, (screenSize.w - PANEL_W - frame.w - 24) / w);
  const scale = state.zoom === "fit" ? Math.floor(fit * 100) / 100 : Number(state.zoom) || 1;
  return { d, w, h, vh, top, bottom, scale };
}

async function applyEmulation() {
  const { d, w, h, vh, scale } = metrics();
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: w,
    height: vh,
    deviceScaleFactor: d.dpr,
    mobile: true,
    scale,
    screenWidth: w,
    screenHeight: h,
    screenOrientation: state.landscape
      ? { type: "landscapePrimary", angle: 90 }
      : { type: "portraitPrimary", angle: 0 },
  });
  await cdp.send("Emulation.setUserAgentOverride", {
    userAgent: d.os === "ios" ? IPAD_UA : ANDROID_UA,
    platform: d.os === "ios" ? "iPad" : "Linux armv8l",
    ...(d.os === "android" && {
      userAgentMetadata: {
        brands: [{ brand: "Chromium", version: "131" }, { brand: "Google Chrome", version: "131" }],
        fullVersion: "131.0.0.0",
        platform: "Android",
        platformVersion: "14.0.0",
        architecture: "arm",
        model: "SM-X710",
        mobile: false, // tablets report mobile: false
      },
    }),
  });
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await cdp.send("Emulation.setEmitTouchEventsForMouse", { enabled: true, configuration: "mobile" });
  // Size the window to the scaled screen so nothing spills or leaves a gap.
  try {
    const { windowId } = await cdp.send("Browser.getWindowForTarget");
    await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } });
    await cdp.send("Browser.setWindowBounds", {
      windowId,
      bounds: { left: PANEL_W + 8, top: 0, width: Math.ceil(w * scale) + frame.w, height: Math.ceil(vh * scale) + frame.h },
    });
  } catch {}
  await pushState();
}

async function pushState() {
  if (!panel || panel.isClosed()) return;
  const m = metrics();
  const bp = m.w >= 1280 ? "xl (≥1280)" : m.w >= 1024 ? "lg (≥1024)" : m.w >= 768 ? "md (≥768)" : "base / phone (<768)";
  let url = "";
  try { url = devicePage.url(); } catch {}
  await panel.evaluate((s) => window.render(s), {
    ...state,
    w: m.w, vh: m.vh, h: m.h, dpr: m.d.dpr, scale: m.scale, bp, url,
    physical: `${Math.round(m.w * m.d.dpr)} × ${Math.round(m.h * m.d.dpr)}`,
    bars: `${m.top}px top, ${m.bottom}px bottom`,
  }).catch(() => {});
}

async function handle(action, value) {
  if (action === "device") state.device = value;
  if (action === "rotate") state.landscape = !state.landscape;
  if (action === "mode") state.mode = value;
  if (action === "zoom") state.zoom = value;
  if (action === "go") return devicePage.goto(new URL(value, origin).href).then(pushState);
  if (action === "reload") return devicePage.reload().then(pushState);
  if (action === "back") return devicePage.goBack().then(pushState);
  if (action === "shot") {
    const { w, vh } = metrics();
    const dir = path.resolve("test-results");
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `emulator-${state.device}-${w}x${vh}.png`);
    await devicePage.screenshot({ path: file });
    return file;
  }
  // Device or user agent changes need a reload so the server and CSS see the new device.
  const reload = action === "device";
  await applyEmulation();
  if (reload) await devicePage.reload().catch(() => {});
}

const PANEL_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Tablet emulator</title><style>
*{box-sizing:border-box}body{margin:0;font:14px/1.4 Inter,system-ui,Segoe UI,sans-serif;background:#f3f5f0;color:#14211a}
header{background:#0f2219;color:#fff;padding:14px 16px}header b{font-size:16px}header small{display:block;color:#b7d2c1;margin-top:2px}
main{padding:12px 14px 24px;display:grid;gap:12px}section{background:#fff;border:1px solid #e2e7e0;border-radius:14px;padding:12px}
h2{margin:0 0 8px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:#4a5750}
.grid{display:grid;gap:6px}.row{display:flex;gap:6px;flex-wrap:wrap}
button{min-height:44px;border:1px solid #e2e7e0;background:#fff;border-radius:10px;padding:8px 12px;font:inherit;color:#14211a;cursor:pointer;text-align:left}
button:hover{border-color:#b7d2c1}button.on{background:#1d5c3f;border-color:#1d5c3f;color:#fff}
.row button{flex:1;text-align:center}.primary{background:#f2b544;border-color:#f2b544;color:#0f2219;font-weight:600}
dl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:4px 10px}dt{color:#4a5750}dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums}
.bp{display:inline-block;background:#e4f0e8;color:#17533a;border-radius:999px;padding:2px 10px}
.url{font-size:12px;color:#4a5750;word-break:break-all;margin-top:8px}#msg{font-size:12px;color:#1f7a4d;min-height:16px}
</style></head><body><header><b>Karikku tablet emulator</b><small>Click = touch. Real viewport, density and system bars.</small></header><main>
<section><h2>Screen</h2><dl>
<dt>Viewport</dt><dd id="vp"></dd><dt>Breakpoint</dt><dd><span class="bp" id="bp"></span></dd>
<dt>Screen</dt><dd id="scr"></dd><dt>Pixels</dt><dd id="px"></dd><dt>Bars</dt><dd id="bars"></dd><dt>Zoom</dt><dd id="zm"></dd></dl>
<div class="url" id="url"></div></section>
<section><h2>Device</h2><div class="grid" id="devices"></div></section>
<section><h2>Orientation &amp; mode</h2><div class="row"><button class="primary" data-a="rotate">⟳ Rotate</button></div>
<div class="row" style="margin-top:6px"><button data-a="mode" data-v="app">App</button><button data-a="mode" data-v="browser">Browser</button><button data-a="mode" data-v="full">Full</button></div></section>
<section><h2>Zoom on this monitor</h2><div class="row"><button data-a="zoom" data-v="fit">Fit</button><button data-a="zoom" data-v="0.5">50%</button><button data-a="zoom" data-v="0.75">75%</button><button data-a="zoom" data-v="1">100%</button></div></section>
<section><h2>Pages</h2><div class="row" id="pages"></div>
<div class="row" style="margin-top:6px"><button data-a="back">← Back</button><button data-a="reload">Reload</button><button data-a="shot">Screenshot</button></div><div id="msg"></div></section>
</main><script>
const DEVICES=${JSON.stringify(Object.fromEntries(Object.entries(DEVICES).map(([k, v]) => [k, v.name])))};
const PAGES=["pos","dashboard","sales","products","customers","expenses","reports","day-closing","settings","login"];
devices.innerHTML=Object.entries(DEVICES).map(([k,n])=>'<button data-a="device" data-v="'+k+'">'+n+'</button>').join("");
pages.innerHTML=PAGES.map(p=>'<button data-a="go" data-v="/'+p+'">'+p+'</button>').join("");
document.addEventListener("click",async e=>{const b=e.target.closest("button");if(!b)return;
msg.textContent="";const r=await window.emu(b.dataset.a,b.dataset.v);if(r)msg.textContent="Saved "+r;});
window.render=s=>{vp.textContent=s.w+" × "+s.vh+" CSS px";bp.textContent=s.bp;scr.textContent=s.w+" × "+s.h+" @"+s.dpr+"x";
px.textContent=s.physical;bars.textContent=s.bars;zm.textContent=Math.round(s.scale*100)+"% "+(s.zoom==="fit"?"(fit)":"");url.textContent=s.url;
document.querySelectorAll("button[data-a=device]").forEach(b=>b.classList.toggle("on",b.dataset.v===s.device));
document.querySelectorAll("button[data-a=mode]").forEach(b=>b.classList.toggle("on",b.dataset.v===s.mode));
document.querySelectorAll("button[data-a=zoom]").forEach(b=>b.classList.toggle("on",b.dataset.v===String(s.zoom)));};
</script></body></html>`;

// --- launch -----------------------------------------------------------------
const panelBrowser = await chromium.launch({
  headless: false,
  args: [`--window-size=${PANEL_W},1000`, "--window-position=0,0"],
});
const panelContext = await panelBrowser.newContext({ viewport: null });
panel = await panelContext.newPage();
await panel.exposeFunction("emu", (a, v) => handle(a, v).catch((e) => console.error(e.message)));
await panel.setContent(PANEL_HTML);
screenSize = await panel.evaluate(() => ({ w: screen.availWidth, h: screen.availHeight }));

const deviceContext = await chromium.launchPersistentContext(path.resolve(".emulator-profile"), {
  headless: false,
  viewport: null,
  args: [`--app=${startUrl}`, `--window-position=${PANEL_W + 8},0`, "--window-size=900,900"],
});
devicePage = deviceContext.pages()[0] ?? (await deviceContext.newPage());
if (devicePage.url() === "about:blank") await devicePage.goto(startUrl);
await devicePage.waitForLoadState("domcontentloaded").catch(() => {});
frame = await devicePage.evaluate(() => ({
  w: Math.max(0, outerWidth - innerWidth),
  h: Math.max(0, outerHeight - innerHeight),
}));
cdp = await deviceContext.newCDPSession(devicePage);
await applyEmulation();
await devicePage.reload();
devicePage.on("framenavigated", (f) => f === devicePage.mainFrame() && pushState());

if (arg("selftest", false)) {
  // Report what the page itself sees for every device, then exit.
  for (const key of Object.keys(DEVICES)) {
    for (const landscape of [false, true]) {
      Object.assign(state, { device: key, landscape });
      await applyEmulation();
      await devicePage.reload();
      const seen = await devicePage.evaluate(() => ({
        vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio,
        coarse: matchMedia("(pointer: coarse)").matches, noHover: matchMedia("(hover: none)").matches,
        touch: navigator.maxTouchPoints, overflowX: document.documentElement.scrollWidth > innerWidth,
        ua: navigator.userAgent.includes("iPad") ? "iPad" : navigator.userAgent.includes("Android") ? "Android" : "desktop",
      }));
      const { w, vh } = metrics();
      const ok = Math.abs(seen.vw - w) <= 1 && Math.abs(seen.vh - vh) <= 1 && seen.coarse && seen.touch > 0;
      console.log(`${ok ? "PASS" : "FAIL"} ${key} ${landscape ? "landscape" : "portrait"}: expected ${w}x${vh}, page sees ${JSON.stringify(seen)}`);
      if (!ok) process.exitCode = 1;
    }
  }
  await handle("shot");
  await deviceContext.close().catch(() => {});
  await panelBrowser.close().catch(() => {});
  process.exit(process.exitCode ?? 0);
}

const quit = async () => {
  await deviceContext.close().catch(() => {});
  await panelBrowser.close().catch(() => {});
  process.exit(0);
};
devicePage.on("close", quit);
panel.on("close", quit);
process.on("SIGINT", quit);
console.log(`Tablet emulator running: ${DEVICES[state.device].name} at ${startUrl}. Close either window to stop.`);
