"use client";

import { useEffect, useState } from "react";
import { Cloud, CloudOff, RefreshCw, SignalLow } from "lucide-react";
import { usePathname } from "next/navigation";
import { toast } from "sonner";
import { syncEssentialOfflineData } from "@/lib/offline/cache-manager";
import { sendOfflineSales } from "@/lib/offline/offline-sales";
import { savePage } from "@/lib/offline/page-cache";
import { useConnection } from "@/hooks/useConnection";
import { useOfflineSales } from "@/hooks/useOfflineSales";
import { onBack } from "@/lib/connection";

const PAGE_REFRESH_MS = 30 * 60000;

export default function NetworkStatus({ user }) {
  const pathname = usePathname();
  const pending = useOfflineSales().length;
  const connection = useConnection(), lost = connection === "lost", weak = connection === "weak";
  const [state, setState] = useState({
    online: true,
    syncing: false,
    error: false,
  });

  useEffect(() => {
    let active = true;
    let sequence = 0;
    let saved = { settings: "", at: 0 };
    // The saved New sale page holds the settings: renew it when they change.
    const keepPage = async (settings) => {
      const current = JSON.stringify(settings);
      if (current === saved.settings && Date.now() - saved.at < PAGE_REFRESH_MS) return;
      if (await savePage()) saved = { settings: current, at: Date.now() };
    };
    const update = async ({ synchronize = false, force = false } = {}) => {
      const current = ++sequence;
      const online = navigator.onLine;
      if (active)
        setState((previous) => ({
          ...previous,
          online,
          syncing: synchronize && online,
        }));
      let error = false;
      try {
        if (synchronize && online) {
          const [cache, queue] = await Promise.allSettled([
            syncEssentialOfflineData(),
            sendOfflineSales(user, { force }),
          ]);
          if (queue.value) toast.success(`${queue.value} offline ${queue.value === 1 ? "bill" : "bills"} sent`);
          if (cache.value?.settings.status === "fulfilled") keepPage(cache.value.settings.value).catch(() => {});
          error =
            cache.status === "rejected" ||
            queue.status === "rejected" ||
            (cache.status === "fulfilled" &&
              Object.values(cache.value).some(
                (result) => result.status === "rejected",
              ));
        }
      } catch {
        error = true;
      }
      if (active && current === sequence)
        setState({ online, syncing: false, error });
    };
    const online = () => update({ synchronize: true, force: true });
    const offline = () => update();
    const interval = window.setInterval(() => {
      if (!document.hidden) update({ synchronize: true });
    }, 30000);
    const stopBack = onBack(online);
    window.addEventListener("offline", offline);
    const initial = window.setTimeout(online, 0);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => {
      active = false;
      window.clearTimeout(initial);
      window.clearInterval(interval);
      stopBack();
      window.removeEventListener("offline", offline);
    };
    // The signed-in person cannot change without a new page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const label = !state.online
    ? "Offline"
    : lost
    ? "No answer"
    : weak
    ? "Weak signal"
    : state.error
      ? "Refresh failed"
      : state.syncing
        ? "Refreshing…"
        : pending
          ? `${pending} to send`
          : "Online";
  const description = !state.online
    ? "No connection. New sale still works: bills are saved on this device and sent when the connection returns."
    : lost
    ? "The server is not answering. The app keeps trying. New sale still works, but new table orders may show late."
    : weak
    ? "The connection is slow. New sale keeps working, and other pages can take longer."
    : state.error
      ? "Cached data could not refresh. Check your connection and retry the failed action."
      : pending
        ? "Bills taken offline are being sent. Open New sale to see them."
        : "Connected.";
  const Icon = !state.online || lost ? CloudOff : weak ? SignalLow : state.syncing ? RefreshCw : Cloud;
  const tone = !state.online || lost
    ? "bg-danger-soft text-danger"
    : weak || state.error || pending
      ? "bg-warning-soft text-warning"
      : "bg-brand-soft text-brand-fg";
  const healthy = state.online && connection === "good" && !state.error && !state.syncing && !pending;
  return (
    <div className="contents" role="status" aria-live="polite">
      <span
        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12px] font-semibold ${tone}`}
        title={description}
      >
        {healthy ? (
          <span className="size-[7px] rounded-full bg-success-dot" aria-hidden="true" />
        ) : (
          <Icon
            size={14}
            aria-hidden="true"
            className={Icon === RefreshCw ? "animate-spin" : ""}
          />
        )}
        {label}
      </span>
      {/* New sale has its own notice; this one would cover the cart button. */}
      {(!state.online || lost || state.error) && pathname !== "/pos" && (
        <span className="fixed inset-x-3 bottom-[calc(88px+env(safe-area-inset-bottom))] z-50 mx-auto max-w-xl rounded-control border border-danger/25 bg-danger-soft px-4 py-3 text-[13px] leading-snug text-danger-ink shadow-pop sm:inset-x-6 md:bottom-3">
          {description}
        </span>
      )}
    </div>
  );
}
