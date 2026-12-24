"use client";
import { useEffect, useState } from "react";
import { liveQuery } from "dexie";
import { listOfflineSales } from "@/lib/offline/offline-sales";

// Bills on this device that the server does not have yet, across tabs.
export function useOfflineSales() {
  const [sales, setSales] = useState([]);
  useEffect(() => {
    const subscription = liveQuery(listOfflineSales).subscribe({ next: setSales, error: () => setSales([]) });
    return () => subscription.unsubscribe();
  }, []);
  return sales;
}
