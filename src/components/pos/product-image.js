/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { ProductsIcon } from "@/components/ui/nav-icons";

// Without a photo, a product gets one of six soft tints (DESIGN.md 2.3),
// picked from its name so it keeps the same colour everywhere.
export function photoTint(key) {
  const text = String(key || "");
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return `var(--k-photo-${(hash % 6) + 1})`;
}

export default function ProductImage({ src, size = 42, fit = "contain", desktopFit, naturalOnMobile = false, tint }) {
  const [failed, setFailed] = useState(null);
  const natural = naturalOnMobile && src && failed !== src;
  const empty = !src || failed === src;
  return (
    <div
      className={`relative grid h-full w-full place-items-center ${tint ? "text-fg-2" : "text-fg-3"} ${natural ? "max-lg:block max-lg:h-auto" : ""}`}
      style={empty && tint ? { background: photoTint(tint) } : undefined}
    >
      {empty && <ProductsIcon size={size} strokeWidth={1.6} aria-hidden="true" />}
      {src && failed !== src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className={`absolute inset-0 h-full w-full object-center ${fit === "cover" ? "object-cover" : "object-contain"} ${desktopFit === "cover" ? "lg:object-cover" : ""} ${natural ? "max-lg:static max-lg:block max-lg:h-auto max-lg:max-w-full" : ""}`}
          onError={() => setFailed(src)}
        />
      )}
    </div>
  );
}
