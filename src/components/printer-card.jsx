"use client";
import { useState, useSyncExternalStore } from "react";
import { Bluetooth, Check, LoaderCircle, Printer } from "lucide-react";
import { toast } from "sonner";
import { choosePrinter, chosenPrinter, pairedPrinters, printerSupport, printTest } from "@/lib/bluetooth-printer";
import { btn, card, cx, pill, sectionTitle } from "@/components/ui/kit";

const never = () => () => {};
// The Bluetooth printer of this one device, so it is kept on the device and
// not in the shop's settings. Cashiers find it on their account page.
export default function PrinterCard({ defaultSize = "80mm" }) {
  const support = useSyncExternalStore(never, printerSupport, () => "");
  if (!support) return null;
  return (
    <section className={cx(card, "bluetooth-printer flex flex-col gap-3.5 p-5")}>
      <header className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-control bg-info-soft text-info" aria-hidden="true"><Bluetooth size={19} /></span>
        <div className="min-w-0">
          <h2 className={cx(sectionTitle, "text-[16px]")}>Bluetooth printer on this device</h2>
          <p className="mt-0.5 text-[13px] text-fg-2">Prints straight away. Only for this phone or tablet.</p>
        </div>
      </header>
      {support === "ready" ? <Printers defaultSize={defaultSize} /> : (
        <p className="text-[13.5px] text-fg-2">
          {support === "update"
            ? "Install the newest Karikku POS app on this device to use this. Until then, receipts open Android's print screen."
            : "This works in the Karikku POS app for Android. In a browser, receipts open the print screen."}
        </p>
      )}
    </section>
  );
}

function Printers({ defaultSize }) {
  const [chosen, setChosen] = useState(chosenPrinter);
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function run(name, work) {
    setBusy(name);
    setError("");
    try {
      await work();
    } catch (problem) {
      setError(problem.message || "The printer did not answer");
    } finally {
      setBusy("");
    }
  }
  const save = (printer) => {
    choosePrinter(printer);
    setChosen(printer);
  };
  // Printers first; everything else that is paired can still be chosen.
  const search = () => run("search", async () => setFound((await pairedPrinters()).sort((a, b) => b.printer - a.printer)));
  return (
    <>
      {chosen && (
        <div className="flex flex-col gap-3 rounded-card border border-line p-3.5">
          <p className="flex items-center gap-2 text-[14.5px] font-semibold"><Printer size={17} className="shrink-0 text-brand-fg" aria-hidden="true" /><span className="min-w-0 truncate">{chosen.name}</span></p>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Paper width">
            <span className="mr-1 text-[13px] text-fg-2">Paper</span>
            {["58mm", "80mm"].map((size) => (
              <button key={size} type="button" className={pill} aria-pressed={chosen.size === size} onClick={() => save({ ...chosen, size })}>{size.replace("mm", " mm")}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button type="button" className={btn("primary")} disabled={Boolean(busy)} onClick={() => run("test", async () => { await printTest(chosen); toast.success("Sent to the printer"); })}>
              {busy === "test" ? "Printing…" : "Print a test"}
            </button>
            <button type="button" className={btn("secondary")} disabled={Boolean(busy)} onClick={() => save(null)}>Stop using it</button>
          </div>
        </div>
      )}
      {found && (found.length ? (
        <ul className="m-0 flex list-none flex-col divide-y divide-line-soft rounded-card border border-line p-0" aria-label="Paired devices">
          {found.map((device) => (
            <li key={device.address}>
              <button type="button" className="flex min-h-13 w-full items-center gap-3 px-3.5 py-2 text-left hover:bg-surface-2" onClick={() => { save({ address: device.address, name: device.name, size: chosen?.size || defaultSize }); setFound(null); }}>
                {device.printer ? <Printer size={17} className="shrink-0 text-fg-2" aria-hidden="true" /> : <Bluetooth size={17} className="shrink-0 text-fg-3" aria-hidden="true" />}
                <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium">{device.name}</span>
                {chosen?.address === device.address && <Check size={17} className="text-brand-fg" aria-label="In use" />}
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="text-[13.5px] text-fg-2">No paired devices. Open Bluetooth in Android settings, pair the printer (the code is often 0000 or 1234), then look again.</p>)}
      <button type="button" className={cx(btn("secondary"), "self-start")} disabled={Boolean(busy)} onClick={search}>
        {busy === "search" && <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}
        {chosen ? "Choose another printer" : "Choose a printer"}
      </button>
      {error && <p className="text-[13px] text-danger-ink" role="alert">{error}</p>}
    </>
  );
}
