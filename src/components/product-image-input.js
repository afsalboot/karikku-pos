"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import {
  MAX_PRODUCT_IMAGE_BYTES,
  PRODUCT_IMAGE_TYPES,
} from "@/lib/product-images";
import { alert, label as fieldLabel, textBtn } from "@/components/ui/kit";

export default function ProductImageInput({
  imageUrl,
  file,
  onChange,
  disabled,
}) {
  const input = useRef(null);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const source = file ? preview : imageUrl;
  function select(event) {
    const selected = event.target.files?.[0];
    event.target.value = "";
    if (!selected) return;
    if (
      !PRODUCT_IMAGE_TYPES.includes(selected.type) ||
      !selected.size ||
      selected.size > MAX_PRODUCT_IMAGE_BYTES
    ) {
      setError("Choose a JPEG, PNG or WebP image up to 5 MB.");
      return;
    }
    setError("");
    setPreview(URL.createObjectURL(selected));
    onChange(selected);
  }
  return (
    <div className="flex flex-col items-start gap-2.5">
      <span className={fieldLabel}>
        Product image <small className="text-xs leading-relaxed text-fg-3">Optional</small>
      </span>
      <input
        ref={input}
        className="sr-only"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Choose product image"
        disabled={disabled}
        onChange={select}
        tabIndex={-1}
      />
      <button
        className="product-image-square group relative grid aspect-square w-36 place-items-center overflow-hidden rounded-xl border-2 border-dashed border-line-strong bg-surface-2 text-fg-3 transition-colors hover:border-brand hover:text-brand-fg disabled:opacity-50 has-[img]:border-solid"
        type="button"
        disabled={disabled}
        aria-label={source ? "Replace product image" : "Add product image"}
        onClick={() => input.current?.click()}
      >
        {source ? (
          <img className="absolute inset-0 size-full object-cover" src={source} alt="Product image preview" />
        ) : (
          <Plus size={34} strokeWidth={1.5} />
        )}
        {source && <span className="absolute inset-x-0 bottom-0 bg-black/55 py-1.5 text-center text-xs font-semibold text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">Change image</span>}
      </button>
      <small className="text-xs leading-relaxed text-fg-3">JPEG, PNG or WebP · Up to 5 MB</small>
      {source && (
        <button
          type="button"
          className={textBtn}
          disabled={disabled}
          onClick={() => {
            setPreview("");
            setError("");
            onChange(null);
          }}
        >
          Remove image
        </button>
      )}
      {error && (
        <p className={alert("danger")} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
