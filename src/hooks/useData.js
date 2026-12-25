"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, isUnreachable } from "@/lib/client";
import { onBack } from "@/lib/connection";
const RETRY_MS = [3000, 6000, 12000, 30000];
export function useData(path) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState({
    path: null,
    key: null,
    data: null,
    error: "",
  });
  const key = `${path}:${version}`;
  const tries = useRef({ path: null, count: 0 });
  useEffect(() => {
    if (!path) return undefined;
    const controller = new AbortController();
    let timer, stopBack;
    if (tries.current.path !== path) tries.current = { path, count: 0 };
    api(path, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        tries.current.count = 0;
        setState({ path, key, data, error: "" });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        // No answer: the page asks again by itself, and at once when the
        // connection is back.
        if (isUnreachable(error)) {
          const again = () => setVersion((v) => v + 1);
          timer = setTimeout(again, RETRY_MS[Math.min(tries.current.count++, RETRY_MS.length - 1)]);
          stopBack = onBack(again);
        }
        setState((previous) => ({
            path,
            key,
            // A failed background refresh must not blank an already usable view.
            data: previous.path === path ? previous.data : null,
            error: error.message,
          }));
      });
    return () => { controller.abort(); clearTimeout(timer); stopBack?.(); };
  }, [path, key]);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  return {
    data: state.path === path ? state.data : null,
    error: state.path === path ? state.error : "",
    // Keep rendered tables and cards mounted while an explicit mutation refreshes.
    // A new path still uses the normal initial loading state.
    loading: Boolean(path) && state.path !== path,
    refreshing: Boolean(path) && state.path === path && state.key !== key,
    refresh,
  };
}
export function useDebounce(value, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
