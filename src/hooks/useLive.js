"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/client";
import { onBack } from "@/lib/connection";

const BUSY_FOR = 120000;

// Keeps asking the server for a screen's data: every `fast` ms while things
// change, every `slow` ms once nothing has for two minutes, and hardly ever
// while the page is hidden. Without a path it does nothing. What was on the screen stays when a try fails.
export function useLive(path, { fast = 5000, slow = 10000 } = {}) {
  const [state, setState] = useState({ path: null, data: null, error: "" });
  const again = useRef(() => {});
  useEffect(() => {
    if (!path) return;
    let stopped = false, timer, turn = 0, failed = 0, last = "", changed = Date.now();
    async function load() {
      clearTimeout(timer);
      const mine = ++turn;
      let data = null, error = "";
      try {
        data = await api(path, { signal: AbortSignal.timeout?.(15000) });
      } catch (e) {
        error = e.message || "Unable to reach the server";
      }
      if (stopped || mine !== turn) return;
      failed = data ? 0 : failed + 1;
      if (data) {
        // The server's clock is in every reply; only the rest counts as news.
        const { now, ...rest } = data, text = JSON.stringify(rest);
        if (text !== last) {
          last = text;
          changed = Date.now();
        }
        setState((old) => (old.path === path && !old.error && old.text === text ? old : { path, text, data: rest, error: "", clock: now ? now - Date.now() : 0 }));
      } else setState((old) => ({ ...(old.path === path ? old : { data: null }), path, error }));
      const usual = Date.now() - changed < BUSY_FOR ? fast : slow;
      // After a failure, soon again, also on screens that normally ask rarely.
      timer = setTimeout(load, document.hidden ? 60000 : failed ? Math.min(usual, failed * 4000) : usual);
    }
    again.current = load;
    const wake = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", wake);
    const stopBack = onBack(wake);
    load();
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      stopBack();
    };
  }, [path, fast, slow]);
  const refresh = useCallback(() => again.current(), []);
  const mine = state.path === path;
  return { data: mine ? state.data : null, error: mine ? state.error : "", clock: state.clock || 0, refresh };
}

export function useNow(every = 10000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return now;
}

// Keeps the tablet or TV from going to sleep, where the browser allows it.
export function useAwake() {
  useEffect(() => {
    let lock = null, stopped = false;
    const ask = async () => {
      if (document.hidden) return;
      try {
        const next = await navigator.wakeLock?.request("screen");
        if (stopped) next?.release();
        else lock = next;
      } catch {}
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", ask);
      lock?.release().catch(() => {});
    };
  }, []);
}

// Says things aloud with the device's own voice. Not every device has one: the
// Android app does not, Chrome does. Like sound, it needs one tap first.
const never = () => () => {};
export function useVoice(name) {
  const key = `karikku:voice:${name}`;
  const works = useSyncExternalStore(never, () => "speechSynthesis" in window, () => false);
  const [on, setOn] = useState(false);
  useEffect(() => {
    let saved = false;
    try { saved = localStorage.getItem(key) === "on"; } catch {}
    const timer = saved && setTimeout(() => setOn(true));
    return () => clearTimeout(timer);
  }, [key]);
  const speak = useCallback((text) => {
    const words = new SpeechSynthesisUtterance(text);
    words.lang = "en-IN";
    words.rate = 0.9;
    window.speechSynthesis.speak(words);
  }, []);
  function toggle() {
    const next = !on;
    setOn(next);
    try { localStorage.setItem(key, next ? "on" : "off"); } catch {}
    if (next) speak("Numbers will be said aloud");
    else window.speechSynthesis.cancel();
  }
  const say = useCallback((text) => { if (on && works) speak(text); }, [on, works, speak]);
  return { works, on, toggle, say };
}

// A short two-note bell. Browsers allow sound only after a tap, so it starts
// with the page's sound button, or the first tap when it was left on.
// `usual` is what a device that never chose does.
export function useChime(name, usual = false) {
  const key = `karikku:sound:${name}`;
  const [on, setOn] = useState(false);
  const audio = useRef(null);
  const play = useCallback(() => {
    const context = audio.current;
    if (!context || context.state !== "running") return;
    [880, 1318.5].forEach((frequency, i) => {
      const at = context.currentTime + i * 0.18, tone = context.createOscillator(), volume = context.createGain();
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, at);
      volume.gain.exponentialRampToValueAtTime(0.4, at + 0.02);
      volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.5);
      tone.connect(volume).connect(context.destination);
      tone.start(at);
      tone.stop(at + 0.55);
    });
  }, []);
  const start = useCallback(async () => {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    audio.current ||= new Context();
    await audio.current.resume().catch(() => {});
  }, []);
  useEffect(() => {
    let saved = usual;
    try { saved = (localStorage.getItem(key) || (usual ? "on" : "off")) === "on"; } catch {}
    if (!saved) return;
    const first = () => start();
    // After this render: the server cannot know what this device chose.
    const timer = setTimeout(() => setOn(true));
    document.addEventListener("pointerdown", first, { once: true });
    return () => {
      clearTimeout(timer);
      document.removeEventListener("pointerdown", first);
    };
  }, [key, usual, start]);
  useEffect(() => () => { audio.current?.close().catch(() => {}); audio.current = null; }, []);
  async function toggle() {
    const next = !on;
    setOn(next);
    try { localStorage.setItem(key, next ? "on" : "off"); } catch {}
    if (next) {
      await start();
      play();
    }
  }
  const ring = useCallback(() => { if (on) play(); }, [on, play]);
  return { on, toggle, ring };
}
