"use client";
import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import Select from "@/components/ui/select";
import { qrMatrix, qrPath, upiLink } from "@/lib/qr";
import { formatCurrency } from "@/lib/client";
import { useAwake, useLive } from "@/hooks/useLive";
import { cx } from "@/components/ui/kit";
import { Lost, ScreenOff, ScreenTools } from "./screen-bits";

const THANKS_FOR = 20000;
const askFor = { Cash: "Please pay in cash", Card: "Please pay by card", Split: "Please pay", UPI: "Scan to pay" };

// The customer's side of the counter: what is being billed, the total, the UPI
// QR code and then the thank-you with their token number.
export default function CustomerScreen({ counter }) {
  useAwake();
  const router = useRouter();
  const { data, error } = useLive(`/customer-display${counter ? `?counter=${counter}` : ""}`, { fast: 2000, slow: 5000 });
  const shown = data?.state;
  // The thank-you goes away by itself when no new sale follows.
  const [ended, setEnded] = useState(null);
  useEffect(() => {
    if (shown?.phase !== "paid") return;
    const timer = setTimeout(() => setEnded(shown), THANKS_FOR);
    return () => clearTimeout(timer);
  }, [shown]);
  const state = !shown || ended === shown ? { phase: "idle" } : shown;
  const items = state.items || [];
  const list = useRef(null);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }); }, [items.length]);
  if (data && !data.enabled)
    return <ScreenOff title="The customer display is off" text="An admin can turn it on in Settings, Checkout, Extra screens." />;
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <main className="customer-screen flex h-dvh flex-1 flex-col bg-rail pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-white" data-phase={state.phase}>
      <header className="flex shrink-0 items-center gap-3 px-5 py-3 md:px-8">
        {state.phase !== "idle" && <Image src="/logo.png" alt="" width={96} height={96} className="size-11 rounded-full bg-rail-2 object-contain" />}
        {state.phase !== "idle" && <p className="min-w-0 truncate font-display text-[20px] font-semibold md:text-[24px]">{data?.name}</p>}
        <div className="ml-auto flex items-center gap-2">
          <Lost show={Boolean(error)} />
          {data?.counters.length > 1 && (
            <div className="w-44 text-fg">
              <Select aria-label="Counter to follow" value={counter || ""} onChange={(e) => router.replace(`/customer-display${e.target.value ? `?counter=${e.target.value}` : ""}`)}>
                <option value="">Latest counter</option>
                {data.counters.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </Select>
            </div>
          )}
          <ScreenTools />
        </div>
      </header>
      {state.phase === "idle" && (
        <section className="grid flex-1 place-items-center p-6 text-center">
          <div className="flex flex-col items-center gap-5">
            <Image src="/logo.png" alt="" width={400} height={400} className="size-[min(44vw,40vh)] rounded-full bg-rail-2 object-contain" priority />
            <h1 className="font-display text-[clamp(30px,5vw,68px)] font-bold leading-tight">{data?.name}</h1>
            {data && <p className="text-[clamp(18px,2.2vw,30px)] text-rail-fg">Welcome! Your order shows here.</p>}
          </div>
        </section>
      )}
      {state.phase === "paid" && (
        <section className="grid flex-1 place-items-center p-6 text-center" aria-live="polite">
          <div className="flex flex-col items-center gap-4 animate-fade-in">
            <CheckCircle2 className="size-[clamp(64px,11vh,120px)] text-accent" aria-hidden="true" />
            <h1 className="font-display text-[clamp(34px,5vw,68px)] font-bold leading-tight">Thank you!</h1>
            {state.token && (
              <div className="customer-token rounded-sheet bg-accent px-10 py-5 text-on-accent">
                <p className="text-[clamp(18px,2vw,28px)] font-semibold">Your token number</p>
                <p className="font-display text-[clamp(80px,16vh,190px)] font-bold leading-none tabular-nums">{state.token}</p>
              </div>
            )}
            <p className="text-[clamp(20px,2.4vw,34px)] text-rail-fg">Paid <b className="text-white">{formatCurrency(state.total)}</b>{state.change > 0 && <> · Change <b className="text-white">{formatCurrency(state.change)}</b></>}</p>
          </div>
        </section>
      )}
      {["cart", "pay"].includes(state.phase) && (
        <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_auto] gap-4 px-4 pb-4 md:px-8 md:pb-8 landscape:grid-cols-[minmax(0,1fr)_minmax(300px,42%)] landscape:grid-rows-1">
          <section className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-sheet bg-surface text-fg" aria-label="Your order">
            <h1 className="flex shrink-0 items-baseline justify-between gap-3 border-b border-line px-5 py-3.5 font-display text-[22px] font-semibold md:px-7 md:text-[26px]">Your order<span className="font-sans text-[16px] font-normal text-fg-2">{count} {count === 1 ? "item" : "items"}</span></h1>
            <ul ref={list} className="m-0 min-h-0 flex-1 list-none overflow-y-auto px-5 py-2 md:px-7">
              {items.map((item, i) => (
                <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-b border-line-soft py-3 last:border-0">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <strong className="block text-[19px] font-semibold leading-7 md:text-[22px]"><span className="tabular-nums">{item.quantity}×</span> {item.name}</strong>
                    {item.detail && <span className="block text-[15px] text-fg-2 md:text-[17px]">{item.detail}</span>}
                  </span>
                  <b className="text-[19px] font-semibold leading-7 tabular-nums md:text-[22px]">{formatCurrency(item.total)}</b>
                </li>
              ))}
            </ul>
          </section>
          <section className="flex min-w-0 flex-col justify-center gap-4 rounded-sheet bg-rail-2 p-5 landscape:overflow-y-auto md:p-7" aria-label="To pay">
            {state.lines?.length > 0 && (
              <dl className="m-0 flex flex-col gap-1.5 text-[17px] text-rail-fg md:text-[19px]">
                {state.lines.map((line) => <div key={line.label} className="flex justify-between gap-4"><dt>{line.label}</dt><dd className="m-0 tabular-nums text-white">{line.amount < 0 ? `−${formatCurrency(-line.amount)}` : formatCurrency(line.amount)}</dd></div>)}
              </dl>
            )}
            <div className="customer-total flex flex-wrap items-end justify-between gap-x-4">
              <span className="text-[20px] md:text-[24px]">Total</span>
              <strong className="font-display text-[clamp(40px,5.4vw,84px)] font-bold leading-none tabular-nums">{formatCurrency(state.total)}</strong>
            </div>
            {state.phase === "pay" && <Pay state={state} upiId={data.upiId} name={data.name} />}
          </section>
        </div>
      )}
    </main>
  );
}

function Pay({ state, upiId, name }) {
  const amount = state.total;
  const qr = useMemo(() => (state.method === "UPI" && upiId && amount > 0 ? qrPath(qrMatrix(upiLink({ upiId, name, amount })).grid) : null), [state.method, upiId, name, amount]);
  return (
    <div className={cx("flex flex-col items-center gap-3 text-center", qr && "rounded-[20px] bg-white p-4 text-[#14211A]")}>
      {/* White in both themes: scanners need dark squares on a light background. */}
      {qr && <svg viewBox={`0 0 ${qr.size} ${qr.size}`} className="block aspect-square w-full max-w-[min(100%,46vh)] bg-white portrait:max-w-[34vh]" role="img" aria-label={`UPI QR code for ${formatCurrency(amount)}`} shapeRendering="crispEdges"><path d={qr.d} fill="#000" /></svg>}
      <p className={cx("font-semibold", qr ? "text-[17px]" : "text-[clamp(20px,2.4vw,32px)] text-accent")}>{askFor[state.method] || "Please pay"}{qr && " with any UPI app"}</p>
      {qr && <p className="-mt-2 break-all text-[14px] text-[#55655C]">{upiId}</p>}
    </div>
  );
}
