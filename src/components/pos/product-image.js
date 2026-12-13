/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { GlassWater } from "lucide-react";

export default function ProductImage({ src, size = 42, fit = "contain", desktopFit, naturalOnMobile = false }) {
  const [failed, setFailed] = useState(null);
  const natural = naturalOnMobile && src && failed !== src;
  return (
    <div className={`relative grid h-full w-full place-items-center text-fg-3 ${natural ? "max-lg:block max-lg:h-auto" : ""}`}>
      {(!src || failed === src) && <GlassWater size={size} strokeWidth={1.5} aria-hidden="true" />}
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
