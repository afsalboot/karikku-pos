"use client";
import { useMemo, useRef, useState } from "react";
import { ExternalLink, Plus, Printer, RefreshCw, Trash2 } from "lucide-react";
import { useReactToPrint } from "react-to-print";
import { SettingsCard as Card, ToggleRow, useSettingsDraft } from "./settings-ui";
import { ConfirmModal } from "@/components/ui/shared";
import { btn, control, cx, fieldError, iconBtn } from "@/components/ui/kit";
import { qrMatrix, qrPath } from "@/lib/qr";
import { printPages } from "@/lib/receipt-print";
import { newCode, nextTableName, tableAddress } from "@/lib/table-orders";

export function QrMenuSettings() {
  const { draft, saved, set, errors } = useSettingsDraft();
  const { enabled, tables } = draft.qrMenu;
  const [renewing, setRenewing] = useState(null);
  const [printing, setPrinting] = useState(false);
  const change = (next) => set("qrMenu.tables", next);
  const add = () => change([...tables, { id: newCode(8), name: nextTableName(tables), code: newCode() }]);
  // A code works only once it is saved, so only saved ones are printed.
  const unsaved = JSON.stringify(draft.qrMenu) !== JSON.stringify(saved.qrMenu);
  return (
    <Card title="QR menu" description="Put a QR code on each table. Customers scan it with their phone’s camera; there is nothing to install.">
      <ToggleRow path="qrMenu.enabled" label="QR menu" description="Customers see the menu, with sizes, prices and what is sold out." />
      <ToggleRow path="qrMenu.ordering" label="Order from the table" description="Customers send their order from their phone. It comes to the Tables page with a sound; staff accept it, and take payment at the counter. The register must be open." disabled={!enabled} />
      {enabled && (
        <div className="flex flex-col gap-2.5 pt-3" data-setting="qrMenu.tables">
          {!tables.length && <p className="text-[13.5px] text-fg-2">No tables yet. Add the first one.</p>}
          {tables.map((table, i) => {
            const problem = errors[`qrMenu.tables.${i}.name`], live = saved.qrMenu.enabled && saved.qrMenu.tables.some((one) => one.code === table.code);
            return (
              <div key={table.id} className="qr-table">
                <div className="flex items-center gap-1.5">
                  <input className={control} aria-label={`Table ${i + 1} name`} maxLength={30} aria-invalid={Boolean(problem)} value={table.name} onChange={(event) => change(tables.map((one, at) => (at === i ? { ...one, name: event.target.value } : one)))} />
                  {live && <a className={iconBtn} href={`/t/${table.code}`} target="_blank" rel="noopener" aria-label={`Open the menu of ${table.name}`} title="Open its menu"><ExternalLink size={17} /></a>}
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
            {tables.length > 0 && <button type="button" className={btn("secondary")} disabled={unsaved || printing} onClick={() => setPrinting(true)}><Printer size={16} aria-hidden="true" />Print QR codes</button>}
          </div>
          {tables.length > 0 && unsaved && <p className="text-[13px] text-fg-2">Save your changes first, then print the codes.</p>}
        </div>
      )}
      {printing && <QrSheet shop={saved.businessName} ordering={saved.qrMenu.ordering} tables={saved.qrMenu.tables} onDone={() => setPrinting(false)} />}
      {renewing && <ConfirmModal title={`New code for ${renewing.name}?`} message="After you save, the QR code on that table stops working. Print the new one and swap it." confirmLabel="Make a new code" onClose={() => setRenewing(null)} onConfirm={() => { change(tables.map((one) => (one.id === renewing.id ? { ...one, code: newCode() } : one))); setRenewing(null); }} />}
    </Card>
  );
}

// Six cards on each A4 page, to cut out. Black on white, as scanners need.
function QrSheet({ shop, ordering, tables, onDone }) {
  const sheet = useRef(null), started = useRef(false);
  const print = useReactToPrint({ contentRef: sheet, documentTitle: "Table QR codes", onAfterPrint: onDone, onPrintError: onDone, print: printPages });
  const codes = useMemo(() => tables.map((table) => ({ ...table, ...qrPath(qrMatrix(tableAddress(window.location.origin, table)).grid) })), [tables]);
  const pages = Array.from({ length: Math.ceil(codes.length / 6) }, (_, i) => codes.slice(i * 6, i * 6 + 6));
  return (
    <div className="fixed -left-[10000px] top-0" aria-hidden="true">
      <div ref={(element) => { sheet.current = element; if (element && !started.current) { started.current = true; print(); } }} className="qr-sheet bg-white text-black" style={{ width: "186mm", fontFamily: "Arial, sans-serif" }}>
        {pages.map((page, i) => (
          <div key={i} className={cx("grid grid-cols-2 gap-[4mm]", i > 0 && "break-before-page")}>
            {page.map((table) => (
              <div key={table.id} className="qr-card flex h-[86mm] flex-col items-center justify-center gap-[1.5mm] overflow-hidden rounded-[4mm] border border-solid border-black p-[3mm] text-center break-inside-avoid">
                <strong className="max-w-full truncate text-[13pt]">{shop}</strong>
                <svg viewBox={`0 0 ${table.size} ${table.size}`} className="size-[50mm] shrink-0" shapeRendering="crispEdges"><path d={table.d} fill="#000" /></svg>
                <span className="text-[11pt]">{ordering ? "Scan to see the menu and order" : "Scan to see the menu"}</span>
                <strong className="max-w-full truncate text-[20pt] leading-tight">{table.name}</strong>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
