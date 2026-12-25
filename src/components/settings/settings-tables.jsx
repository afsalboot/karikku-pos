"use client";
import { useEffect, useState } from "react";
import { Download, ExternalLink, Plus, QrCode, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/modal";
import { SettingsCard as Card, ToggleRow, useSettingsDraft } from "./settings-ui";
import { ConfirmModal } from "@/components/ui/shared";
import { alert, btn, control, cx, fieldError, iconBtn, modalBody, modalFooter } from "@/components/ui/kit";
import { cardPicture, saveFile } from "@/lib/table-card";
import { newCode, nextTableName } from "@/lib/table-orders";
import { fileNames, zip } from "@/lib/zip";

export function OwnerAlertSettings() {
  return (
    <Card title="Notifications for the owner" description="Sent to the Android app on every admin’s phone, even when it is closed. Nothing is sent for what you did yourself.">
      <ToggleRow path="ownerAlerts.refunds" label="Refunds and cancelled bills" description="Also when only some items are returned. Shows the amount, the reason and who did it." />
      <ToggleRow path="ownerAlerts.cash" label="Cash difference" description="When the register is closed with more or less cash than expected." />
    </Card>
  );
}

export function QrMenuSettings() {
  const { draft, saved, set, errors } = useSettingsDraft();
  const { enabled, tables } = draft.qrMenu;
  const [renewing, setRenewing] = useState(null);
  const [card, setCard] = useState(null);
  const [drawing, setDrawing] = useState(false);
  const change = (next) => set("qrMenu.tables", next);
  const add = () => change([...tables, { id: newCode(8), name: nextTableName(tables), code: newCode() }]);
  // A code works only once it is saved, so only saved ones are given out.
  const unsaved = JSON.stringify(draft.qrMenu) !== JSON.stringify(saved.qrMenu);
  const cardOf = (table) => ({ table, shop: saved.businessName, ordering: saved.qrMenu.ordering, origin: window.location.origin });
  // Draws every table's card one after another; a phone may take a few seconds.
  async function downloadAll() {
    const { tables: ready } = saved.qrMenu, names = fileNames(ready.map((table) => `QR ${table.name}`), "png"), files = [];
    setDrawing(true);
    try {
      for (const [i, table] of ready.entries()) files.push({ name: names[i], bytes: new Uint8Array(await (await cardPicture(cardOf(table))).arrayBuffer()) });
      saveFile(new Blob([zip(files)], { type: "application/zip" }), "Table QR codes.zip");
    } catch (problem) {
      toast.error(problem.message);
    }
    setDrawing(false);
  }
  return (
    <Card title="QR menu" description="Put a QR code on each table. Customers scan it with their phone’s camera; there is nothing to install.">
      <ToggleRow path="qrMenu.enabled" label="QR menu" description="Customers see the menu, with sizes, prices and what is sold out." />
      <ToggleRow path="qrMenu.ordering" label="Order from the table" description="Customers send their order from their phone. It comes to the Tables page with a sound; staff accept it, and take payment at the counter. The register must be open." disabled={!enabled} />
      <ToggleRow path="qrMenu.calls" label="Call staff buttons" description="Customers tap “Call staff” or “Bring the bill” on their phone. Staff see it on the Tables page with a sound, and as a notification in the Android app. The register must be open." disabled={!enabled} />
      {enabled && (
        <div className="flex flex-col gap-2.5 pt-3" data-setting="qrMenu.tables">
          {!tables.length && <p className="text-[13.5px] text-fg-2">No tables yet. Add the first one.</p>}
          {tables.map((table, i) => {
            const problem = errors[`qrMenu.tables.${i}.name`], live = saved.qrMenu.enabled && saved.qrMenu.tables.find((one) => one.code === table.code);
            return (
              <div key={table.id} className="qr-table">
                <div className="flex items-center gap-1.5">
                  <input className={control} aria-label={`Table ${i + 1} name`} maxLength={30} aria-invalid={Boolean(problem)} value={table.name} onChange={(event) => change(tables.map((one, at) => (at === i ? { ...one, name: event.target.value } : one)))} />
                  {live && <button type="button" className={iconBtn} aria-label={`See and download the QR code of ${live.name}`} title="See and download its QR code" onClick={() => setCard(cardOf(live))}><QrCode size={18} /></button>}
                  <button type="button" className={iconBtn} aria-label={`Make a new code for ${table.name}`} title="Make a new code" onClick={() => setRenewing(table)}><RefreshCw size={17} /></button>
                  <button type="button" className={iconBtn} aria-label={`Remove ${table.name}`} title="Remove" onClick={() => change(tables.filter((one) => one.id !== table.id))}><Trash2 size={17} /></button>
                </div>
                {problem && <p className={fieldError}>{problem}</p>}
              </div>
            );
          })}
          {errors["qrMenu.tables"] && <p className={fieldError} role="alert">{errors["qrMenu.tables"]}</p>}
          <div className="flex flex-wrap gap-2.5">
            {tables.length < 100 && <button type="button" className={btn("secondary")} onClick={add}><Plus size={16} aria-hidden="true" />Add a table</button>}
            {tables.length > 0 && <button type="button" className={btn("secondary")} disabled={unsaved || drawing} onClick={downloadAll}><Download size={16} aria-hidden="true" />{drawing ? "Preparing…" : "Download all"}</button>}
          </div>
          {tables.length > 0 && unsaved && <p className="text-[13px] text-fg-2">Save your changes first, then download the codes.</p>}
        </div>
      )}
      {card && <CardModal card={card} onClose={() => setCard(null)} />}
      {renewing && <ConfirmModal title={`New code for ${renewing.name}?`} message="After you save, the QR code on that table stops working. Download the new one and swap it." confirmLabel="Make a new code" onClose={() => setRenewing(null)} onConfirm={() => { change(tables.map((one) => (one.id === renewing.id ? { ...one, code: newCode() } : one))); setRenewing(null); }} />}
    </Card>
  );
}

// One table's card, as it will look, to download.
function CardModal({ card, onClose }) {
  const [state, setState] = useState({ url: "", blob: null, error: "" });
  useEffect(() => {
    let url = "", gone = false;
    cardPicture(card).then((blob) => {
      if (gone) return;
      url = URL.createObjectURL(blob);
      setState({ url, blob, error: "" });
    }, (problem) => { if (!gone) setState({ url: "", blob: null, error: problem.message }); });
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [card]);
  return (
    <Modal title={`QR code for ${card.table.name}`} onClose={onClose}>
      <div className={cx(modalBody, "items-center")}>
        {state.error ? <p className={alert("danger")} role="alert">{state.error}</p> : (
          <div className="grid aspect-[2/3] w-full max-w-[290px] place-items-center overflow-hidden rounded-card bg-surface-3 text-[14px] text-fg-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {state.url ? <img className="qr-picture size-full" src={state.url} alt={`Card with the logo, the QR code and ${card.table.name}`} /> : "Drawing…"}
          </div>
        )}
      </div>
      <footer className={modalFooter}>
        <a className={btn("secondary")} href={`/t/${card.table.code}`} target="_blank" rel="noopener"><ExternalLink size={16} aria-hidden="true" />Open its menu</a>
        <button type="button" className={btn("primary")} disabled={!state.blob} onClick={() => saveFile(state.blob, fileNames([`QR ${card.table.name}`], "png")[0])}><Download size={17} aria-hidden="true" />Download</button>
      </footer>
    </Modal>
  );
}
