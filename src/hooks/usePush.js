"use client";
import { useEffect, useEffectEvent, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { api, isUnreachable } from "@/lib/client";
import { onBack } from "@/lib/connection";

const RETRY_MS = [5000, 15000, 30000, 60000];

// In the Android app: lets this phone get notifications for table orders, and
// for refunds and cash differences on an admin's phone.
// Older versions of the app do not have the plugin. True when the person
// said no to notifications.
// `onPush` gets the ones that arrive while the app is open: Android shows
// nothing for those.
export function usePush(on, onPush) {
  const [blocked, setBlocked] = useState(false);
  const received = useEffectEvent((notification) => onPush?.(notification));
  useEffect(() => {
    if (!on || !Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("PushNotifications")) return;
    let stopped = false, timer, tries = 0, waiting = null;
    const handles = [];
    // Both steps need a connection. One failed try used to leave the phone
    // without notifications until the app was opened again.
    const attempt = (work) => {
      clearTimeout(timer);
      waiting = null;
      work().catch((error) => { if (!error?.status || isUnreachable(error)) later(work); });
    };
    const later = (work) => {
      if (stopped) return;
      clearTimeout(timer);
      waiting = work;
      timer = setTimeout(attempt, RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)], work);
    };
    const stopWaiting = onBack(() => { if (waiting) attempt(waiting); });
    (async () => {
      const { PushNotifications } = await import("@capacitor/push-notifications");
      let { receive } = await PushNotifications.checkPermissions();
      if (receive.startsWith("prompt")) ({ receive } = await PushNotifications.requestPermissions());
      if (stopped) return;
      setBlocked(receive !== "granted");
      if (receive !== "granted") return;
      await PushNotifications.createChannel({ id: "table-orders", name: "Table orders", description: "New orders and calls from the QR codes on the tables", importance: 5, visibility: 1, vibration: true });
      await PushNotifications.createChannel({ id: "owner-alerts", name: "For the owner", description: "Refunds, cancelled bills and cash differences", importance: 4, visibility: 0, vibration: true });
      const listen = async (event, run) => {
        const handle = await PushNotifications.addListener(event, (value) => { if (!stopped) run(value); });
        if (stopped) handle.remove();
        else handles.push(handle);
      };
      await listen("registration", ({ value }) => { tries = 0; attempt(() => api("/push-devices", { method: "POST", body: { token: value } })); });
      await listen("registrationError", () => later(() => PushNotifications.register()));
      await listen("pushNotificationReceived", (notification) => received(notification));
      if (!stopped) await PushNotifications.register();
    })().catch(() => {});
    return () => {
      stopped = true;
      clearTimeout(timer);
      stopWaiting();
      handles.forEach((handle) => handle.remove());
    };
  }, [on]);
  return on && blocked;
}

// Table orders only: the owner's notifications (see push.js) stay to be read.
export async function clearNotifications() {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("PushNotifications")) return;
  const { PushNotifications } = await import("@capacitor/push-notifications");
  try {
    const { notifications } = await PushNotifications.getDeliveredNotifications();
    const old = notifications.filter(({ tag }) => !tag?.startsWith("owner-"));
    if (old.length) await PushNotifications.removeDeliveredNotifications({ notifications: old });
  } catch {}
}
