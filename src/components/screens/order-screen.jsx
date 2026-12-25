"use client";
import Image from "next/image";
import { useCallback, useEffect, useRef } from "react";
import { useAwake, useChime, useLive, useVoice } from "@/hooks/useLive";
import { cx } from "@/components/ui/kit";
import { Lost, ScreenOff, ScreenTools } from "./screen-bits";

// "12" is read as twelve; "AB3" from an offline bill letter by letter.
const spoken = (token) => (/^\d+$/.test(token) ? token : token.replace(/([A-Z])/g, "$1 "));

// For a TV or tablet facing the customers: which token numbers to collect.
export default function OrderScreen() {
  useAwake();
  const { data, error } = useLive("/order-board");
  const sound = useChime("orders");
  const voice = useVoice("orders");
  const seen = useRef(null);
  const { ring } = sound, { say } = voice, times = data?.sayTimes || 1;
  // After the bell. Not stopped by the next update: every number is said.
  const call = useCallback((tokens) => {
    ring();
    setTimeout(() => tokens.forEach((token) => { for (let i = 0; i < times; i += 1) say(`Token ${spoken(token)} is ready`); }), 700);
  }, [ring, say, times]);
  useEffect(() => {
    if (!data) return;
    const fresh = seen.current ? data.ready.filter((token) => !seen.current.includes(token)) : [];
    seen.current = data.ready;
    if (fresh.length) call(fresh.toReversed());
  }, [data, call]);
  if (data && !data.enabled)
    return <ScreenOff title="The order screen is off" text="It needs Token numbers, the Kitchen screen and the “Order ready” screen turned on in Settings, under Tokens and kitchen and Extra screens." />;
  const ready = data?.ready || [], preparing = data?.preparing || [];
  return (
    <main className="order-screen flex min-h-dvh flex-1 flex-col bg-rail pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-white">
      <header className="flex items-center gap-4 px-5 py-4 md:px-10 md:py-6">
        <Image src="/logo.png" alt="" width={96} height={96} className="size-12 rounded-full bg-rail-2 object-contain md:size-16" priority />
        <p className="min-w-0 truncate font-display text-[clamp(20px,2.6vw,40px)] font-semibold">{data?.name}</p>
        <div className="ml-auto flex items-center gap-3"><Lost show={Boolean(error)} /><ScreenTools sound={sound} voice={voice} /></div>
      </header>
      <div className="grid flex-1 grid-cols-1 gap-4 px-4 pb-4 landscape:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:gap-6 md:px-10 md:pb-10">
        <section className="flex min-w-0 flex-col gap-5 rounded-sheet bg-accent p-5 text-on-accent md:p-9" aria-label="Ready to collect">
          <h1 className="font-display text-[clamp(26px,3.8vw,64px)] font-bold leading-tight">Ready to collect</h1>
          {ready.length ? (
            <ul className="m-0 flex list-none flex-wrap content-start items-start gap-3 p-0 md:gap-5" aria-live="polite">
              {ready.map((token, i) => (
                // Tapped by staff when nobody came: the same call again.
                <li key={token} className="flex"><button type="button" aria-label={`Call token ${token} again`} title="Tap to call this number again" onClick={() => call([token])} className={cx("cursor-pointer transition-transform active:scale-95 min-w-[2ch] rounded-[20px] bg-white/45 px-5 py-2 text-center font-display font-bold leading-none tabular-nums animate-pop-in md:px-8 md:py-4", i === 0 ? "text-[clamp(72px,13vw,220px)]" : "text-[clamp(48px,7vw,120px)]")}>{token}</button></li>
              ))}
            </ul>
          ) : <p className="text-[clamp(18px,2vw,32px)]">Your number shows here when your order is ready.</p>}
        </section>
        <section className="flex min-w-0 flex-col gap-5 rounded-sheet bg-rail-2 p-5 md:p-9" aria-label="Being made">
          <h2 className="font-display text-[clamp(22px,3vw,48px)] font-bold leading-tight">Being made</h2>
          {preparing.length ? (
            <ul className="m-0 flex list-none flex-wrap content-start gap-x-7 gap-y-3 p-0">
              {preparing.slice(0, 24).map((token) => <li key={token} className="font-display text-[clamp(34px,4.6vw,76px)] font-semibold leading-tight tabular-nums text-rail-fg">{token}</li>)}
              {preparing.length > 24 && <li className="self-center text-[clamp(18px,2vw,30px)] text-rail-fg">and {preparing.length - 24} more</li>}
            </ul>
          ) : <p className="text-[clamp(16px,1.8vw,28px)] text-rail-fg">No orders waiting.</p>}
        </section>
      </div>
    </main>
  );
}
