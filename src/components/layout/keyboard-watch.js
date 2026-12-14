// Marks <html data-keyboard="open"> while the on-screen keyboard is up on a
// touch phone or tablet, so fixed bottom bars (navigation, cart, save) step
// aside instead of floating over the field being typed in. The Android app
// also sets this from the native keyboard events (native-bridge.jsx).
const NOT_TYPED = new Set(["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "hidden", "image"]);

const typing = (el) =>
  el instanceof HTMLElement &&
  !el.matches("[readonly], :disabled") &&
  (el.isContentEditable || el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !NOT_TYPED.has(el.type)));

export function watchKeyboard() {
  // The Android app hears the real keyboard events; leave the flag to them.
  if (window.Capacitor?.isNativePlatform?.()) return undefined;
  const root = document.documentElement;
  const touch = matchMedia("(pointer: coarse)");
  const viewport = window.visualViewport;
  let full = viewport ? viewport.height : innerHeight;
  let timer = 0;
  const update = () => {
    const height = viewport ? viewport.height : innerHeight;
    full = Math.max(full, height);
    // A field has focus and the visible area shrank: the keyboard is up. A
    // hardware keyboard or a closed keyboard (Back) leaves the height alone.
    const open = touch.matches && typing(document.activeElement) && height < full - 120;
    if (open) root.dataset.keyboard = "open";
    else if (root.dataset.keyboard) delete root.dataset.keyboard;
  };
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(update, 60);
  };
  const resetFull = () => {
    full = 0;
    later();
  };
  document.addEventListener("focusin", later);
  document.addEventListener("focusout", later);
  viewport?.addEventListener("resize", update);
  addEventListener("resize", update);
  addEventListener("orientationchange", resetFull);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("focusin", later);
    document.removeEventListener("focusout", later);
    viewport?.removeEventListener("resize", update);
    removeEventListener("resize", update);
    removeEventListener("orientationchange", resetFull);
  };
}
