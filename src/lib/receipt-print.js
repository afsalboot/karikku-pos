import { Capacitor } from "@capacitor/core";
// Match Oushadhi's roll printing: use the selected sheet from its top edge.
// The receipt's end mark protects its footer gap from blank-tail trimming.
export async function printThermalReceipt(iframe) {
  const doc = iframe.contentDocument;
  const win = iframe.contentWindow;
  if (!doc || !win) throw new Error("Receipt print window is unavailable");
  const receipts = [...doc.querySelectorAll(".receipt")];
  if (!receipts.length) throw new Error("Receipt content is unavailable");
  const width = receipts[0].style.width === "58mm" ? "58mm" : "80mm";
  const contentWidth = width === "58mm" ? "50mm" : "72mm";
  const style = doc.createElement("style");
  style.id = "thermal-receipt-page";
  style.textContent = `
    @page { size: auto; margin: 0; }
    html, body { width: ${width} !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; background: white !important; }
    body > div, .invoice-print-sheet { width: ${contentWidth} !important; max-width: 100% !important; margin: 0 !important; padding: 0 !important; animation: none !important; transform: none !important; opacity: 1 !important; box-shadow: none !important; }
    .receipt { width: ${contentWidth} !important; max-width: 100% !important; height: auto !important; min-height: 0 !important; box-sizing: border-box !important; padding: 0 2mm !important; margin: 0 !important; }
    .receipt .receipt-brand { width: 36mm !important; max-width: 70% !important; aspect-ratio: auto !important; overflow: visible !important; margin: 0 auto 1mm !important; }
    .receipt .receipt-brand img { display: block !important; width: 100% !important; height: auto !important; max-width: 100% !important; margin: 0 !important; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .receipt-extra-copy { display: block !important; break-before: page; }
    .receipt, .receipt * { animation: none !important; opacity: 1 !important; color: black !important; }
    .receipt .receipt-invert, .receipt .receipt-invert * { color: white !important; }
  `;
  doc.head.appendChild(style);
  // The font variables (Inter, Kaushan Script) live on the app's <html>.
  doc.documentElement.className = document.documentElement.className;
  await doc.fonts?.ready;
  await Promise.all([...doc.images].map(img => img.decode().catch(() => {})));
  // Flatten the existing artwork crop into a self-contained print image.
  // This avoids overflow clipping and negative image margins in print drivers.
  for (const img of doc.querySelectorAll(".receipt-brand img")) {
    try {
      if (!img.naturalWidth) throw new Error("Receipt logo did not load");
      const canvas = doc.createElement("canvas");
      canvas.width = 900;
      canvas.height = 622;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Receipt logo rendering is unavailable");
      context.fillStyle = "white";
      context.fillRect(0, 0, 900, 622);
      context.drawImage(img, 65, 237, 900, 622, 0, 0, 900, 622);
      // Thermal drivers can dither near-black JPEG pixels into faint dots.
      // Send opaque, pure black/white artwork instead of grey antialiasing.
      const artwork = context.getImageData(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < artwork.data.length; i += 4) {
        const luminance = 0.299 * artwork.data[i] + 0.587 * artwork.data[i + 1] + 0.114 * artwork.data[i + 2];
        const ink = luminance < 180 ? 0 : 255;
        artwork.data[i] = artwork.data[i + 1] = artwork.data[i + 2] = ink;
        artwork.data[i + 3] = 255;
      }
      context.putImageData(artwork, 0, 0);
      img.src = canvas.toDataURL("image/png");
      img.width = 900;
      img.height = 622;
      await img.decode();
    } catch {
      const label = doc.createElement("strong");
      label.textContent = img.alt || "Karikku Juice Shop";
      img.replaceWith(label);
    }
  }
  if (Capacitor.isNativePlatform()) {
    // Android WebViews ignore print(); hand the prepared receipt to the
    // system print service instead (Bluetooth/Wi-Fi printer apps plug in there).
    const { Printer } = await import("@capgo/capacitor-printer");
    await Printer.printHtml({ name: doc.title || "Receipt", html: standaloneHtml(doc) });
    return;
  }
  win.focus();
  win.print();
}

// Ordinary paper (the tables' QR codes), not the receipt roll.
export async function printPages(iframe) {
  const doc = iframe.contentDocument, style = doc.createElement("style");
  style.textContent = "@page { size: A4; margin: 12mm; } html, body { margin: 0 !important; padding: 0 !important; background: white !important; }";
  doc.head.appendChild(style);
  if (Capacitor.isNativePlatform()) {
    const { Printer } = await import("@capgo/capacitor-printer");
    await Printer.printHtml({ name: doc.title, html: standaloneHtml(doc) });
    return;
  }
  iframe.contentWindow.focus();
  iframe.contentWindow.print();
}

// The print iframe's styles inlined, so the native printer needs no network.
function standaloneHtml(doc) {
  const css = [...doc.styleSheets]
    .map((sheet) => {
      try {
        return [...sheet.cssRules].map((rule) => rule.cssText).join("\n");
      } catch {
        return ""; // A cross-origin sheet; the receipt does not rely on one.
      }
    })
    .join("\n");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${doc.title}</title><style>${css}</style></head><body>${doc.body.innerHTML}</body></html>`;
}
