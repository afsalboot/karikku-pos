// Bump the version to drop every older cache on activate.
const CACHE = "karikku-static-v5";
// The saved New sale page and its files, written by src/lib/offline/page-cache.js.
const PAGE_CACHE = "karikku-pages";
const PAGE_WAIT = 8000;

const savedPage = async () => (await caches.open(PAGE_CACHE)).match("/pos", { ignoreVary: true });

// Pages always come from the server when it answers. New sale opens from its
// saved copy when the server cannot be reached or takes too long.
async function openPage(request, pathname) {
  const saved = pathname === "/pos" ? await savedPage() : null;
  const network = fetch(request);
  try {
    if (!saved) return await network;
    const response = await Promise.race([
      network,
      new Promise((resolve) => setTimeout(resolve, PAGE_WAIT, null)),
    ]);
    if (response && response.status < 500) return response;
    network.catch(() => {});
    return saved;
  } catch {
    if (saved) return saved;
    if (pathname === "/" && (await savedPage())) return Response.redirect("/pos", 302);
    return caches.match("/offline.html");
  }
}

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
    event.respondWith(openPage(request, url.pathname));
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
  if (!cacheable) {
    // Logos saved with the New sale page, for when they cannot be fetched.
    if (request.method === "GET" && request.destination === "image" && url.origin === self.location.origin)
      event.respondWith(
        fetch(request).catch(async () => (await caches.match(request, { ignoreVary: true })) || Response.error()),
      );
    return;
  }
  event.respondWith(
    caches.match(request, { ignoreVary: true }).then(async (cached) => {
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
