// Bump the version to drop every older cache on activate.
const CACHE = "karikku-static-v6";
// The saved New sale page and its files, written by src/lib/offline/page-cache.js.
const PAGE_CACHE = "karikku-pages";
const PAGE_WAIT = 4000;
// Without a saved copy: how long a page may stay blank before the person is
// told there is no connection.
const BLANK_WAIT = 20000;
// Product photos, kept after the first time they are seen.
const PHOTOS = "karikku-photos", PHOTO_LIMIT = 600;
const late = (ms) => new Promise((resolve) => setTimeout(resolve, ms, null));

const savedPage = async () => (await caches.open(PAGE_CACHE)).match("/pos", { ignoreVary: true });

// Pages always come from the server when it answers. New sale opens from its
// saved copy when the server cannot be reached or takes too long.
async function openPage(request, pathname) {
  // Opening the app ("/") on a weak signal leads to New sale, too.
  const ready = pathname === "/pos" || pathname === "/" ? await savedPage() : null;
  const instead = () => (!ready ? caches.match("/offline.html") : pathname === "/" ? Response.redirect("/pos", 302) : ready);
  const network = fetch(request);
  network.catch(() => {});
  try {
    const response = await Promise.race([network, late(ready ? PAGE_WAIT : BLANK_WAIT)]);
    if (response && (response.status < 500 || !ready)) return response;
    return instead();
  } catch {
    return instead();
  }
}

// Moving between pages inside the app. A request that hangs would leave a grey
// page for ever; giving up makes the app open the page in full, as above.
async function openPart(request, pathname) {
  const network = fetch(request);
  network.catch(() => {});
  const wait = pathname === "/pos" && (await savedPage()) ? PAGE_WAIT : BLANK_WAIT;
  return (await Promise.race([network, late(wait)])) || Response.error();
}

async function photo(request) {
  const cache = await caches.open(PHOTOS), saved = await cache.match(request.url);
  if (saved) return saved;
  let response;
  try {
    response = await fetch(request.url, { mode: "cors", credentials: "omit", headers: { Accept: request.headers.get("accept") || "image/*" } });
  } catch {
    return fetch(request);
  }
  if (response.ok) {
    const copy = response.clone();
    cache.put(request.url, copy).then(async () => {
      const keys = await cache.keys();
      await Promise.all(keys.slice(0, Math.max(0, keys.length - PHOTO_LIMIT)).map((key) => cache.delete(key)));
    }).catch(() => {});
  }
  return response;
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
  if (request.method === "GET" && request.destination === "image" && url.origin === "https://res.cloudinary.com") {
    event.respondWith(photo(request));
    return;
  }
  if (request.method === "GET" && url.origin === self.location.origin && request.headers.get("RSC") === "1" && !request.headers.get("Next-Router-Prefetch")) {
    event.respondWith(openPart(request, url.pathname));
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
