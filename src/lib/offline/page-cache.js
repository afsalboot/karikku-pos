"use client";

// Keeps a complete copy of the New sale page, with every script, style and font
// it needs, so sw.js can open it without a connection. The page holds the
// signed-in person's name and the shop settings, so signing out removes it.
export const PAGE_CACHE = "karikku-pages"; // also named in public/sw.js
const PAGE = "/pos";

export const clearSavedPage = () => globalThis.caches?.delete(PAGE_CACHE).catch(() => false);

// Build files named in a page, a script (lazy parts) or a stylesheet (fonts).
export function assetsIn(text, base) {
  const found = new Set();
  for (const [match] of text.matchAll(/(?:\/_next\/)?static\/[\w./~%-]+\.(?:js|css|woff2?|webp|png|jpe?g|svg)\b/g))
    found.add(match.startsWith("/") ? match : `/_next/${match}`);
  if (base.endsWith(".css"))
    for (const [, url] of text.matchAll(/url\(["']?([^"')]+)["']?\)/g))
      if (!/^(data:|https?:|#)/.test(url)) found.add(new URL(url, `http://x${base}`).pathname);
  return [...found];
}

export async function savePage() {
  if (!globalThis.caches || process.env.NODE_ENV !== "production") return false;
  const response = await fetch(PAGE, { cache: "no-store" });
  if (response.redirected) { await clearSavedPage(); return false; }
  if (!response.ok) return false;
  const html = await response.clone().text();
  const cache = await caches.open(PAGE_CACHE);
  const wanted = new Set(["/receipt-logo.jpeg"]);
  for (const [, url] of html.matchAll(/(\/_next\/image\?url=[^"\s\\]+)/g)) wanted.add(url.replaceAll("&amp;", "&"));
  const load = async (path) => {
    const saved = await cache.match(path, { ignoreVary: true });
    if (saved) return saved;
    const asset = await fetch(path);
    if (!asset.ok) return null;
    await cache.put(path, asset.clone());
    return asset;
  };
  await Promise.all([...wanted].map(load));
  let next = assetsIn(html, PAGE);
  next.forEach((path) => wanted.add(path));
  while (next.length) {
    const texts = await Promise.all(next.map(async (path) => {
      const asset = await load(path);
      // Without one of its files the page would open broken: keep the old copy.
      if (!asset && /\.(js|css)$/.test(path)) throw new Error("The New sale page could not be saved for offline use");
      return asset && /\.(js|css)$/.test(path) ? assetsIn(await asset.text(), path) : [];
    }));
    next = [...new Set(texts.flat())].filter((path) => !wanted.has(path));
    next.forEach((path) => wanted.add(path));
  }
  await cache.put(PAGE, response);
  // Files of earlier versions.
  const keep = new Set([...wanted, PAGE]);
  await Promise.all((await cache.keys()).map((request) => {
    const { pathname, search } = new URL(request.url);
    return keep.has(pathname + search) ? null : cache.delete(request);
  }));
  return true;
}
