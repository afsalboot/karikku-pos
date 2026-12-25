"use client";
import { useEffect, useState } from "react";
import { Download, ExternalLink, Plus, QrCode, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/modal";
import { ChoiceCards, FormField, SettingsCard as Card, ToggleRow, useSettingsDraft } from "./settings-ui";
import { ConfirmModal } from "@/components/ui/shared";
import { alert, btn, control, cx, fieldError, iconBtn, modalBody, modalFooter } from "@/components/ui/kit";
import { cardPicture, saveFile } from "@/lib/table-card";
import { newCode, nextTableName } from "@/lib/table-orders";
import { fileNames, zip } from "@/lib/zip";

export function NotificationSettings() {
  const { draft } = useSettingsDraft();
  return <>
    <Card title="Closing time" description="So nobody goes home with the cash register still open.">
      <ToggleRow path="closing.remind" label="Remind to close the cash register" description="From closing time, a yellow button stays on every staff screen until the register is closed. A tap opens the Cash register page. Shown to everyone whose role can use the cash register." />
      {draft.closing.remind && <div className="sm-grid pt-3"><FormField path="closing.time" label="Closing time" type="time" /></div>}
    </Card>
    <Card title="Notifications for the owner" description="Admins get these in the Android app, even when it is closed. You are not told about what you did yourself.">
      <ToggleRow path="ownerAlerts.refunds" label="Refunds and cancelled bills" description="Shows the amount, the reason and who did it. Also when only some items are returned." />
      <ToggleRow path="ownerAlerts.cash" label="Cash difference" description="When the register is closed with more or less cash than there should be." />
    </Card>
  </>;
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
  const first = "Turn on QR menu first.";
  return (
    <>
    <Card title="QR menu" description="Customers scan the code on their table with the phone’s camera. They don’t install anything.">
      <ToggleRow path="qrMenu.enabled" label="QR menu" description="Customers see your menu, with prices and what is sold out." />
      <ToggleRow path="qrMenu.ordering" label="Order from the table" description="Customers send an order from their phone. Staff accept it on the Orders page, and the customer pays at the counter. Works while the register is open." disabled={!enabled} why={first} />
      {enabled && draft.qrMenu.ordering && (
        <ChoiceCards path="qrMenu.payFirst" label="When do customers pay?" choices={[[false, "After serving", "They get the order first, and pay before they leave."], [true, "Before serving", "They pay first. Staff can tap Served only when the bill is paid."]]} />
      )}
      <ToggleRow path="qrMenu.calls" label="Call staff buttons" description="Customers can tap “Call staff” or “Bring the bill”. Staff get a sound on the Orders page and a notification in the Android app. Works while the register is open." disabled={!enabled} why={first} />
    </Card>
    {enabled && (
      <Card title="Your tables" description="Each table has its own QR code. Print it and put it on the table.">
        <div className="flex flex-col gap-2.5" data-setting="qrMenu.tables">
          {!tables.length && <p className="text-[13.5px] text-fg-2">No tables yet. Add the first one.</p>}
          {tables.map((table, i) => {
            const problem = errors[`qrMenu.tables.${i}.name`], live = saved.qrMenu.enabled && saved.qrMenu.tables.find((one) => one.code === table.code);
            return (
              <div key={table.id} className="qr-table">
                <div className="flex items-center gap-1.5">
                  <input className={control} aria-label={`Table ${i + 1} name`} maxLength={30} aria-invalid={Boolean(problem)} value={table.name} onChange={(event) => change(tables.map((one, at) => (at === i ? { ...one, name: event.target.value } : one)))} />
                  {live && <button type="button" className={cx(btn("secondary"), "shrink-0 px-3.5")} aria-label={`QR code of ${live.name}`} onClick={() => setCard(cardOf(live))}><QrCode size={17} aria-hidden="true" />QR code</button>}
                  <button type="button" className={iconBtn} aria-label={`Remove ${table.name}`} title="Remove" onClick={() => change(tables.filter((one) => one.id !== table.id))}><Trash2 size={17} /></button>
                </div>
                {problem && <p className={fieldError}>{problem}</p>}
              </div>
            );
          })}
          {errors["qrMenu.tables"] && <p className={fieldError} role="alert">{errors["qrMenu.tables"]}</p>}
          <div className="flex flex-wrap gap-2.5">
            {tables.length < 100 && <button type="button" className={btn("secondary")} onClick={add}><Plus size={16} aria-hidden="true" />Add a table</button>}
            {tables.length > 0 && <button type="button" className={btn("secondary")} disabled={unsaved || drawing} onClick={downloadAll}><Download size={16} aria-hidden="true" />{drawing ? "Getting them ready…" : "Download all QR codes"}</button>}
          </div>
          {tables.length > 0 && unsaved && <p className="text-[13px] text-fg-2">Save your changes first. Then you can see and download the QR codes.</p>}
        </div>
      </Card>
    )}
      {card && <CardModal card={card} onClose={() => setCard(null)} onRenew={tables.some((one) => one.id === card.table.id) ? () => { setRenewing(card.table); setCard(null); } : undefined} />}
      {renewing && <ConfirmModal title={`New code for ${renewing.name}?`} message="After you save, the code now on that table stops working. Download the new one and put it there." confirmLabel="Make a new code" onClose={() => setRenewing(null)} onConfirm={() => { change(tables.map((one) => (one.id === renewing.id ? { ...one, code: newCode() } : one))); setRenewing(null); }} />}
    </>
  );
}

// One table's card, as it will look, to download.
function CardModal({ card, onClose, onRenew }) {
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
        {onRenew && <p className="text-center text-[13px] text-fg-2">Is someone ordering who isn’t at the table?<button type="button" className="mx-auto flex min-h-11 items-center gap-1.5 font-semibold text-brand-fg hover:underline" onClick={onRenew}><RefreshCw size={15} aria-hidden="true" />Make a new code</button></p>}
      </div>
      <footer className={modalFooter}>
        <a className={btn("secondary")} href={`/t/${card.table.code}`} target="_blank" rel="noopener"><ExternalLink size={16} aria-hidden="true" />See the menu</a>
        <button type="button" className={btn("primary")} disabled={!state.blob} onClick={() => saveFile(state.blob, fileNames([`QR ${card.table.name}`], "png")[0])}><Download size={17} aria-hidden="true" />Download</button>
      </footer>
    </Modal>
  );
}
