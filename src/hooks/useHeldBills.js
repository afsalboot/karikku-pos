"use client";
import { useEffect, useState } from "react";
import { liveQuery } from "dexie";
import { listHeldBills } from "@/lib/offline/held-bills";

// The bills on hold on this device, kept current across tabs.
export function useHeldBills() {
  const [bills, setBills] = useState([]);
  useEffect(() => {
    const subscription = liveQuery(listHeldBills).subscribe({ next: setBills, error: () => setBills([]) });
    return () => subscription.unsubscribe();
  }, []);
  return bills;
}
