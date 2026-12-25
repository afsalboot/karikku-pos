"use client";
import Link from "next/link";
import { ArrowLeft, Bell, BellOff, Maximize, MonitorOff, Volume2, VolumeX, WifiOff } from "lucide-react";
import { cx } from "@/components/ui/kit";

const tool = "inline-grid size-11 shrink-0 place-items-center rounded-control transition-colors";
const tones = {
  // On the dark green customer-facing screens, and on normal pages.
  dark: "text-rail-fg hover:bg-white/10 hover:text-white",
  light: "border border-line bg-surface text-fg-2 hover:bg-surface-2 hover:text-fg",
};

const browserFullScreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {});
export function ScreenTools({ tone = "dark", sound, voice, onFull = browserFullScreen }) {
  const cls = cx(tool, tones[tone]);
  return (
    <div className="flex items-center gap-1.5">
      {sound && (
        <button type="button" className={cls} aria-pressed={sound.on} aria-label={sound.on ? "Turn sound off" : "Turn sound on"} title={sound.on ? "Sound is on" : "Sound is off"} onClick={sound.toggle}>
          {sound.on ? <Bell size={20} /> : <BellOff size={20} />}
        </button>
      )}
      {voice?.works && (
        <button type="button" className={cls} aria-pressed={voice.on} aria-label={voice.on ? "Stop saying the numbers" : "Say the numbers aloud"} title={voice.on ? "Numbers are said aloud" : "Say the numbers aloud"} onClick={voice.toggle}>
          {voice.on ? <Volume2 size={20} /> : <VolumeX size={20} />}
        </button>
      )}
      <button
        type="button"
        className={cls}
        aria-label="Full screen"
        title="Full screen"
        onClick={onFull}
      >
        <Maximize size={20} />
      </button>
      <Link href="/pos" className={cls} aria-label="Back to New sale" title="Back to New sale">
        <ArrowLeft size={20} />
      </Link>
    </div>
  );
}

export function ScreenOff({ title, text }) {
  return (
    <main className="grid min-h-dvh flex-1 place-items-center bg-bg p-6 text-center">
      <div className="flex max-w-md flex-col items-center gap-3">
        <span className="grid size-16 place-items-center rounded-2xl bg-surface-3 text-fg-2" aria-hidden="true"><MonitorOff size={30} /></span>
        <h1 className="font-display text-[24px] font-semibold">{title}</h1>
        <p className="text-[15px] text-fg-2">{text}</p>
        <Link href="/pos" className="mt-2 inline-flex min-h-12 items-center gap-2 rounded-control bg-brand px-5 font-semibold text-on-brand hover:text-on-brand"><ArrowLeft size={18} />Back to New sale</Link>
      </div>
    </main>
  );
}

export function Lost({ show, className = "" }) {
  if (!show) return null;
  return (
    <p role="status" className={cx("inline-flex items-center gap-2 rounded-full bg-warning-soft px-3 py-1.5 text-[13px] font-semibold text-warning", className)}>
      <WifiOff size={16} aria-hidden="true" />No connection. Trying again…
    </p>
  );
}
