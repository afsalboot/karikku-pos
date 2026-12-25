"use client";
// Native behaviour for the Android app (Capacitor). Renders nothing, and does
// nothing in a normal browser: every plugin is loaded only inside the app.
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { safeReturnPath } from "@/lib/navigation";

// Native helper in android/app/src/main/java/com/karikku/pos/ShellColorPlugin.java.
const ShellColor = registerPlugin("ShellColor");

// On these screens Android Back leaves the app instead of going back.
const ROOT_PATHS = new Set(["/", "/login", "/pos", "/dashboard"]);

const escape = () =>
  (document.activeElement || document.body).dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }),
  );

// Close whatever is on top: a dialog, the profile menu, then any open
// drawer, picker or menu (they all close on Escape). True if one closed.
function closeTopLayer() {
  const dialog = [...document.querySelectorAll("dialog[open]")].at(-1);
  if (dialog) {
    // Same path as pressing Escape: the Modal's onCancel decides.
    const cancel = new Event("cancel", { cancelable: true });
    if (dialog.dispatchEvent(cancel)) dialog.close();
    return true;
  }
  const details = document.querySelector("details[open]");
  if (details) {
    details.open = false;
    return true;
  }
  if (document.querySelector('[aria-expanded="true"]')) {
    escape();
    return true;
  }
  return false;
}

const toBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

// WebViews ignore <a download>. Save the file to the app cache and open the
// Android share sheet, so it can go to Files, Drive, WhatsApp or email.
async function saveFile(blob, filename) {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import("@capacitor/filesystem"),
    import("@capacitor/share"),
  ]);
  const name = filename.replace(/[\\/:*?"<>|]+/g, "-") || "download";
  const { uri } = await Filesystem.writeFile({
    path: name,
    data: await toBase64(blob),
    directory: Directory.Cache,
  });
  try {
    await Share.share({ title: name, files: [uri], dialogTitle: "Save or send file" });
  } catch {
    // Closing the share sheet without choosing an app is not an error.
  }
}

// Set once the status bar plugin has loaded; re-run on every navigation.
let syncBars = () => {};

export default function NativeBridge() {
  const pathname = usePathname(), router = useRouter();
  // Tapping a notification opens its page, also when the tap started the app.
  // Signed out, that page asks to sign in first and then opens.
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("PushNotifications")) return;
    let handle, stopped = false;
    import("@capacitor/push-notifications")
      .then(({ PushNotifications }) => PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
        const path = safeReturnPath(notification.data?.path, "");
        if (path) router.push(path);
      }))
      .then((added) => { if (stopped) added.remove(); else handle = added; })
      .catch(() => {});
    return () => { stopped = true; handle?.remove(); };
  }, [router]);
  useEffect(() => {
    syncBars();
  }, [pathname]);
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const root = document.documentElement;
    root.dataset.native = Capacitor.getPlatform();
    const cleanups = [];
    let disposed = false;
    const listen = (target, type, handler, options) => {
      target.addEventListener(type, handler, options);
      cleanups.push(() => target.removeEventListener(type, handler, options));
    };
    const keep = (promise) =>
      promise.then((handle) => {
        if (disposed) handle.remove();
        else cleanups.push(() => handle.remove());
      });

    (async () => {
      const [
        { App },
        { StatusBar, Style },
        { SplashScreen },
        { Keyboard },
        { Haptics, ImpactStyle },
        { Browser },
        { Printer },
      ] = await Promise.all([
        import("@capacitor/app"),
        import("@capacitor/status-bar"),
        import("@capacitor/splash-screen"),
        import("@capacitor/keyboard"),
        import("@capacitor/haptics"),
        import("@capacitor/browser"),
        import("@capgo/capacitor-printer"),
      ]);
      if (disposed) return;
      // The launch splash starts itself as soon as the page paints
      // (launch-splash.jsx); this is the fallback if that hide failed.
      SplashScreen.hide().catch(() => {});
      // The status bar stays dark over the splash; restore it when it ends.
      listen(window, "karikku-splash-end", () => syncBars());

      // Status bar icons follow what sits under them: dark icons on the white
      // top bar, light icons in dark mode and on the sign-in page's dark band.
      syncBars = () => {
        const splash = Boolean(root.dataset.splash);
        const darkTop =
          splash ||
          root.dataset.theme === "dark" ||
          (location.pathname === "/login" && innerWidth < 768);
        StatusBar.setStyle({ style: darkTop ? Style.Dark : Style.Light }).catch(() => {});
        // WebView < 140 can't draw under the system bars, so Capacitor pads the
        // page and the window shows through: colour it like the bar beneath.
        const strip =
          splash || (location.pathname === "/login" && innerWidth < 768)
            ? "#0f2219"
            : root.dataset.theme === "dark"
              ? "#16201b"
              : "#ffffff";
        ShellColor.setColor({ color: strip }).catch(() => {});
      };
      cleanups.push(() => (syncBars = () => {}));
      syncBars();
      const themeWatch = new MutationObserver(syncBars);
      themeWatch.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
      cleanups.push(() => themeWatch.disconnect());

      // Android Back: close the top layer, else go back, else minimise.
      // Minimise rather than exit so an unfinished sale stays in memory.
      keep(
        App.addListener("backButton", ({ canGoBack }) => {
          if (closeTopLayer()) return;
          if (canGoBack && !ROOT_PATHS.has(location.pathname)) history.back();
          else App.minimizeApp();
        }),
      );

      // Fixed bottom bars hide while the keyboard is up (see globals.css).
      keep(Keyboard.addListener("keyboardWillShow", () => (root.dataset.keyboard = "open")));
      keep(Keyboard.addListener("keyboardWillHide", () => delete root.dataset.keyboard));

      // A light tap when an item goes into the cart or its quantity changes.
      listen(
        document,
        "click",
        (event) => {
          const target = event.target instanceof Element ? event.target : null;
          if (target?.closest(".pos-product-card, .pos-quantity button"))
            Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
        },
        true,
      );

      // Links to other sites open in an in-app browser tab, not the POS view.
      listen(
        document,
        "click",
        (event) => {
          const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
          if (!link || link.hasAttribute("download")) return;
          const url = new URL(link.href, location.href);
          if (!/^https?:$/.test(url.protocol) || url.origin === location.origin) return;
          event.preventDefault();
          Browser.open({ url: url.href }).catch(() => {});
        },
        true,
      );

      // Downloads: remember each blob behind an object URL, because the
      // screens revoke the URL right after clicking the hidden link.
      const blobs = new Map();
      const createObjectURL = URL.createObjectURL;
      const revokeObjectURL = URL.revokeObjectURL;
      URL.createObjectURL = function (object) {
        const url = createObjectURL.call(URL, object);
        if (object instanceof Blob) blobs.set(url, object);
        return url;
      };
      URL.revokeObjectURL = function (url) {
        setTimeout(() => blobs.delete(url), 60_000);
        return revokeObjectURL.call(URL, url);
      };
      const nativeClick = HTMLAnchorElement.prototype.click;
      const download = (link) => {
        const name = link.getAttribute("download") || link.href.split("/").pop() || "download";
        const blob = blobs.get(link.href);
        const file = blob
          ? Promise.resolve(blob)
          : fetch(link.href, { credentials: "include" }).then((r) => r.blob());
        file.then((b) => saveFile(b, name)).catch(() => {});
      };
      HTMLAnchorElement.prototype.click = function () {
        if (this.hasAttribute("download")) return download(this);
        return nativeClick.call(this);
      };
      listen(
        document,
        "click",
        (event) => {
          const link = event.target instanceof Element ? event.target.closest("a[download]") : null;
          if (!link) return;
          event.preventDefault();
          download(link);
        },
        true,
      );
      cleanups.push(() => {
        URL.createObjectURL = createObjectURL;
        URL.revokeObjectURL = revokeObjectURL;
        HTMLAnchorElement.prototype.click = nativeClick;
      });

      // window.print() is a no-op in a WebView; print the page natively
      // (Reports). Receipts print through src/lib/receipt-print.js.
      const webPrint = window.print;
      window.print = () => {
        Printer.printWebView({ name: document.title }).catch(() => {});
      };
      cleanups.push(() => (window.print = webPrint));
    })();

    return () => {
      disposed = true;
      cleanups.forEach((cleanup) => cleanup());
    };
  }, []);
  return null;
}
