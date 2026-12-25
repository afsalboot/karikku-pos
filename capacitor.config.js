// Capacitor wraps the running Karikku POS server in an Android app.
// The app is server-rendered (API routes, cookie auth), so the WebView loads
// the live site rather than a static bundle. Set the address when syncing:
//
//   CAP_SERVER_URL=https://pos.example.com npx cap sync android
//
// Without it, the app loads http://localhost:3000. On an emulator or a USB
// device, run `adb reverse tcp:3000 tcp:3000` first so that reaches `npm run dev`.
const serverUrl = process.env.CAP_SERVER_URL || "http://localhost:3000";
const { hostname, protocol } = new URL(serverUrl);

/** @type {import('@capacitor/cli').CapacitorConfig} */
const config = {
  appId: "com.karikku.pos",
  appName: "Karikku POS",
  // Local pages only: the launch screen and the "can't reach the shop" page.
  webDir: "capacitor/www",
  server: {
    url: serverUrl,
    // Plain http is only for local development; production must be https
    // so the secure session cookie is sent.
    cleartext: protocol === "http:",
    allowNavigation: [hostname],
    errorPath: "error.html",
  },
  // The WebView's own colour, seen while a slow first page loads after the
  // native launch screen hides: the splash green, never a white flash.
  backgroundColor: "#0f2219",
  android: {
    // Lets Chrome's remote inspector (chrome://inspect) attach in debug builds.
    webContentsDebuggingEnabled: true,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 3000,
      launchAutoHide: true,
      launchFadeOutDuration: 200,
      backgroundColor: "#0f2219",
      showSpinner: false,
      androidScaleType: "CENTER_INSIDE",
      // Plain green, no logo (see android/app/src/main/res/drawable/launch_background.xml).
      androidSplashResourceName: "launch_background",
    },
    SystemBars: {
      // Pad the WebView under the status and navigation bars until the page
      // opts into edge-to-edge with viewport-fit=cover.
      insetsHandling: "native",
    },
    // With the app open, its own alert and sound tell about a new order.
    PushNotifications: {
      presentationOptions: [],
    },
    Keyboard: {
      resizeOnFullScreen: true,
    },
  },
};

export default config;
