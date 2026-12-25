"use client";
import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { api } from "@/lib/client";

// In the Android app: lets this phone get notifications for table orders.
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
      await PushNotifications.createChannel({ id: "table-orders", name: "Table orders", description: "New orders from the QR codes on the tables", importance: 5, visibility: 1, vibration: true });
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

export async function clearNotifications() {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable("PushNotifications")) return;
  const { PushNotifications } = await import("@capacitor/push-notifications");
  await PushNotifications.removeAllDeliveredNotifications().catch(() => {});
}
