"use client";
import { useSyncExternalStore } from "react";

const subscribe = (onChange) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};
// False only when the device knows it has no network. True does not prove the
// server can be reached.
export const useOnline = () => useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
