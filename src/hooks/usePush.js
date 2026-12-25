"use client";
import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { api } from "@/lib/client";

// In the Android app: lets this phone get notifications for table orders, and
// for refunds and cash differences on an admin's phone.
// Older versions of the app do not have the plugin. True when the person
// said no to notifications.
export function usePush(on) {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (!on || !Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("PushNotifications")) return;
    let stopped = false;
    const handles = [];
    (async () => {
      const { PushNotifications } = await import("@capacitor/push-notifications");
      let { receive } = await PushNotifications.checkPermissions();
      if (receive.startsWith("prompt")) ({ receive } = await PushNotifications.requestPermissions());
      if (stopped) return;
      setBlocked(receive !== "granted");
      if (receive !== "granted") return;
      await PushNotifications.createChannel({ id: "table-orders", name: "Table orders", description: "New orders and calls from the QR codes on the tables", importance: 5, visibility: 1, vibration: true });
      await PushNotifications.createChannel({ id: "owner-alerts", name: "For the owner", description: "Refunds, cancelled bills and cash differences", importance: 4, visibility: 0, vibration: true });
      const handle = await PushNotifications.addListener("registration", ({ value }) => { api("/push-devices", { method: "POST", body: { token: value } }).catch(() => {}); });
      if (stopped) return handle.remove();
      handles.push(handle);
      await PushNotifications.register();
    })().catch(() => {});
    return () => {
      stopped = true;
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
