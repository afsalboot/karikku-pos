// Bump the version to drop every older cache on activate.
const CACHE = "karikku-static-v4";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.add("/offline.html")),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter(
                (key) => key.startsWith("karikku-static-") && key !== CACHE,
              )
              .map((key) => caches.delete(key)),
          ),
        ),
    ]),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method === "GET" &&
    request.mode === "navigate" &&
    url.origin === self.location.origin &&
    !url.pathname.startsWith("/api/")
  ) {
    event.respondWith(
      fetch(request).catch(() => caches.match("/offline.html")),
    );
    return;
  }
  // Only content-hashed build files are safe to serve cache-first: their
  // names change whenever their contents do. Everything else (dev chunks,
  // /logo.png, uploads) goes to the network so a redesign is never hidden
  // behind a stale copy.
  const cacheable =
    request.method === "GET" &&
    url.origin === self.location.origin &&
    url.pathname.startsWith("/_next/static/") &&
    !url.pathname.startsWith("/_next/static/development/") &&
    !url.search;
  if (!cacheable) return;
  event.respondWith(
    caches.match(request).then(async (cached) => {
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE);
        cache.put(request, response.clone());
      }
      return response;
    }),
  );
});
