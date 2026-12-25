"use client";
import { useSyncExternalStore } from "react";
import { connection, onConnection } from "@/lib/connection";
import { useOnline } from "./useOnline";

// "good", "weak", "lost" (no answer from the server) or "offline" (no network).
export function useConnection() {
  const online = useOnline(), state = useSyncExternalStore(onConnection, connection, () => "good");
  return online ? state : "offline";
}
