"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { liveQuery } from "dexie";
import { offlineDb } from "@/lib/offline/db";
import { syncCatalog } from "@/lib/offline/cache-manager";
import { catalogSnapshot, catalogPage } from "@/lib/catalog-search";

export function useOfflineProducts({
  query = "",
  category = "",
  page = 1,
  limit = 40,
}) {
  const [state, setState] = useState({
    products: [],
    categories: [],
    total: 0,
    ready: false,
    error: "",
  });
  const load = useCallback(async () => {
    const [products, categories] = await Promise.all([
      offlineDb.products.toArray(),
      offlineDb.categories.toArray(),
    ]);
    return {
      ...catalogSnapshot(products, categories),
      ready: true,
      error: "",
    };
  }, []);

  useEffect(() => {
    const subscription = liveQuery(load).subscribe({
      next: setState,
      error: () => setState((current) => ({
        ...current,
        ready: true,
        error: "Local catalog storage is unavailable. Check browser site-storage permissions and try again.",
      })),
    });
    return () => subscription.unsubscribe();
  }, [load]);

  useEffect(() => {
    let active = true;
    // Re-entering checkout must reflect changes made in Products immediately.
    // liveQuery observes subsequent refreshes, including other open tabs.
    syncCatalog({ force: true })
      .catch(() => {
        // With a saved menu, carry on with it: the shop can still sell.
        if (active)
          setState((current) => ({
            ...current,
            ready: true,
            error: current.products.length ? "" : "The catalog could not refresh. Check your connection and try again.",
          }));
      });
    return () => {
      active = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    try {
      await syncCatalog({ force: true });
      setState(await load());
    } catch {
      setState((current) => ({
        ...current,
        ready: true,
        error:
          "The catalog could not refresh. Check your connection and try again.",
      }));
    }
  }, [load]);

  return useMemo(
    () => ({
      data: state.ready ? catalogPage(state, { query, category, page, limit }) : null,
      categories: {
        data: state.ready ? state.categories : null,
        error: state.error,
        loading: !state.ready,
        refresh,
      },
      error: state.error,
      loading: !state.ready,
      refresh,
    }),
    [state, query, category, page, limit, refresh],
  );
}
