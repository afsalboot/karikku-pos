"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { priceMoment } from "@/lib/happy-hour";

const CHECK_MS = 15000;
// The offers running now. `moment` keeps its identity until an offer starts or
// ends, so the cart is priced again only then. `at` is when it was last checked
// and goes with the bill. `paused` holds prices still while the customer pays.
export function usePriceMoment(config, paused = false) {
  const [at, setAt] = useState(() => Date.now());
  const key = JSON.stringify(priceMoment(config, new Date(at)));
  const moment = useMemo(() => JSON.parse(key), [key]);
  useEffect(() => {
    if (paused) return;
    const check = () => { if (document.visibilityState === "visible") setAt(Date.now()); };
    const timer = setInterval(check, CHECK_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [paused]);
  // Looks at the clock now. Returns the new moment, or null when nothing changed.
  const checkNow = useCallback(() => {
    const now = Date.now(), next = JSON.stringify(priceMoment(config, new Date(now)));
    setAt(now);
    return next === key ? null : JSON.parse(next);
  }, [config, key]);
  return { moment, at, checkNow };
}
