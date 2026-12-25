"use client";
import Select from "@/components/ui/select";
import { useRef, useState, useSyncExternalStore } from "react";
import { ChevronDown, Download, FolderOpen, CloudUpload, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, formatDate } from "@/lib/client";
import { useData } from "@/hooks/useData";
import Modal from "@/components/modal";
import { SettingsCard as Card } from "./settings-ui";
import { offlineDb } from "@/lib/offline/db";
import "./backup-settings.css";
import { alert, btn, cx, modalBody, modalFooter } from "@/components/ui/kit";

const labels = { sales: "Bills", expenses: "Expenses", customers: "Customers and their balances", day_sessions: "Days in the cash register", cash_movements: "Cash put in and taken out", loyalty_transactions: "Rewards earned and used", advance_orders: "Advance orders", table_orders: "Table orders", counter_orders: "Orders paid after serving" };
const CONFIRM = "DELETE ALL RECORDS";
const never = () => () => {};
export default function BackupSettings() {
  // Phones cannot pick a folder: there the file always goes to Downloads.
  const folders = useSyncExternalStore(never, () => Boolean(window.showDirectoryPicker), () => false);
  const result = useData("/backups"), config = result.data;
  const [password, setPassword] = useState(""), [repeat, setRepeat] = useState(""), [destination, setDestination] = useState("local");
  const [folder, setFolder] = useState(null), [pending, setPending] = useState(""), [error, setError] = useState("");
  const [backup, setBackup] = useState(null), [saved, setSaved] = useState(false), [resetOpen, setResetOpen] = useState(false);
  const [adminPassword, setAdminPassword] = useState(""), [confirmation, setConfirmation] = useState("");
  const lock = useRef(false);
  async function chooseFolder() {
    try { setFolder(await window.showDirectoryPicker({ mode: "readwrite", id: "karikku-backups" })); }
    catch (e) { if (e.name !== "AbortError") toast.error("This folder can’t be used. Choose another one."); }
  }
  async function create() {
    if (lock.current) return;
    lock.current = true; setPending("backup"); setError(""); setBackup(null); setSaved(false);
    try {
      const data = await api("/backups/create", { method: "POST", body: { password, destination } });
      if (data.content) {
        const bytes = Uint8Array.from(atob(data.content), c => c.charCodeAt(0));
        if (folder) {
          const handle = await folder.getFileHandle(data.filename, { create: true });
          const writer = await handle.createWritable(); await writer.write(bytes); await writer.close();
        } else {
          const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
          const link = document.createElement("a"); link.href = url; link.download = data.filename; link.click();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
        }
      }
      setBackup({ filename: data.filename, backupToken: data.backupToken, drive: data.drive });
      setPassword(""); setRepeat(""); result.refresh();
      toast.success(data.content ? "Backup saved. Check that you can find the file." : "Backup saved to Google Drive");
    } catch (e) { setError(e.message); }
    finally { setPending(""); lock.current = false; }
  }
  async function google(action) {
    if (lock.current) return;
    lock.current = true; setPending(action); setError("");
    try {
      const data = await api(`/backups/google-${action}`, { method: "POST", body: {} });
      if (action === "connect") window.location.assign(data.url);
      else { result.refresh(); toast.success("Google Drive disconnected"); }
    } catch (e) { setError(e.message); }
    finally { lock.current = false; setPending(""); }
  }
  async function reset() {
    if (lock.current || !backup || !saved) return;
    lock.current = true; setPending("reset"); setError("");
    try {
      await api("/backups/reset", { method: "POST", body: { backupToken: backup.backupToken, password: adminPassword, confirmation, backupSaved: saved } });
      try { await offlineDb.delete(); } catch { /* Login refresh rebuilds the cache. */ }
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    } catch (e) { setError(e.message); }
    finally { lock.current = false; setPending(""); }
  }
  const { configured, folderUrl } = config?.google || {}, connected = configured && config.google.connected, drive = destination !== "local", busy = Boolean(pending);
  // Why the button cannot be pressed yet.
  const missing = drive && !connected ? "Connect Google Drive below first." : !password ? "" : password.length < 12 ? "The password needs at least 12 characters." : !repeat ? "Type the password again." : password !== repeat ? "The two passwords are not the same." : "";
  return <div className="backup-settings flex flex-col gap-3">
    {result.error && <p className={cx(alert("danger"), "flex flex-wrap items-center justify-between gap-3")} role="alert">{result.error}<button type="button" className={btn("secondary")} onClick={result.refresh}>Try again</button></p>}
    <Card title="Backup" description="One locked file with everything: bills, products, customers, settings and staff accounts. It is made only when you press the button.">
      <div className="sm-grid">
        <label>Where to save it<Select value={destination} disabled={busy} onChange={e => setDestination(e.target.value)}><option value="local">On this device</option><option value="google">Google Drive</option><option value="both">This device and Google Drive</option></Select></label>
        {destination !== "google" && folders && <div><span className="backup-label">Folder (you can skip this)</span><button type="button" className={btn("secondary")} disabled={busy} onClick={chooseFolder}><FolderOpen size={16} aria-hidden="true"/>{folder ? folder.name : "Choose a folder"}</button><small>{folder ? "Used until you close this page." : "Without one, the file goes to Downloads."}</small></div>}
      </div>
      <div className="sm-grid"><label>Backup password<input type="password" autoComplete="new-password" minLength={12} maxLength={128} value={password} disabled={busy} onChange={e => setPassword(e.target.value)} placeholder="At least 12 characters" /></label><label>Type the password again<input type="password" autoComplete="new-password" maxLength={128} value={repeat} disabled={busy} onChange={e => setRepeat(e.target.value)} /></label></div>
      <p className="sm-info">Write this password down and keep it safe. Without it, nobody can open the backup.</p>
      <button type="button" className={btn("primary")} disabled={busy || password.length < 12 || password !== repeat || (drive && !connected)} onClick={create}><Download size={16} aria-hidden="true"/>{pending === "backup" ? "Making the backup…" : "Make a backup"}</button>
      <small role="status">{missing}</small>
      {config?.lastBackup && <p className="text-[13px] text-fg-2">Last backup: {formatDate(config.lastBackup.createdAt)}, {{ local: "on a device", google: "in Google Drive", both: "on a device and in Google Drive" }[config.lastBackup.destination] || config.lastBackup.destination}</p>}
      {backup && <div className="backup-ready"><strong>{backup.filename}</strong>{backup.drive && <a href={backup.drive.folderUrl} target="_blank" rel="noreferrer">Open the backup folder in Google Drive</a>}<label className="backup-check"><input type="checkbox" checked={saved} onChange={e => setSaved(e.target.checked)} />I can find the backup file, and I have its password.</label></div>}
    </Card>
    <Card title="Google Drive" description="Keep backups in your own Google Drive, in a folder called Karikku POS Backups.">
      <p className="text-[14px] font-semibold">{!config ? "Checking…" : connected ? "Connected" : configured ? "Not connected" : "Not ready to use yet"}</p>
      {folderUrl && <p><a href={folderUrl} target="_blank" rel="noreferrer">Open the backup folder</a></p>}
      {config && !configured && <><p className="text-[13px] text-fg-2">The person who set up this app has to prepare it once. Until then, save backups on this device.</p><details className="backup-setup"><summary>Show the steps for that person<ChevronDown size={16} aria-hidden="true"/></summary><p>Enable the Google Drive API, create a Web application OAuth client, and set these values on the server:</p><ul><li><code>GOOGLE_DRIVE_CLIENT_ID</code></li><li><code>GOOGLE_DRIVE_CLIENT_SECRET</code></li><li><code>GOOGLE_DRIVE_REDIRECT_URI</code>: the website address followed by <code>/api/backups/google-callback</code></li><li><code>BACKUP_TOKEN_KEY</code>: a random 64-character hexadecimal key</li></ul><p>Register the same redirect address with Google and restart the server. A Connect button then shows here.</p></details></>}
      {configured && <div className="backup-actions"><button type="button" className={btn("secondary")} disabled={busy} onClick={() => google("connect")}><CloudUpload size={16} aria-hidden="true"/>{connected ? "Connect again" : "Connect Google Drive"}</button>{connected && <button type="button" className={btn("secondary")} disabled={busy} onClick={() => google("disconnect")}>Disconnect</button>}</div>}
    </Card>
    <section className="sm-danger"><h2>Delete all records</h2><p>Only for starting the shop from zero, for example after trying the app out. This cannot be undone.</p>
      <p><b>Deleted:</b> everything in this list, even if the register is open now. Everyone has to sign in again.</p>
      <dl className="backup-counts">{Object.entries(config?.counts || {}).map(([name, count]) => <div key={name}><dt>{labels[name]}</dt><dd>{count}</dd></div>)}</dl>
      <p><b>Kept:</b> products, categories, settings, bill numbers and staff accounts.</p>
      <button type="button" className={btn("danger")} disabled={busy || !backup || !saved} onClick={() => { setResetOpen(true); setError(""); setAdminPassword(""); setConfirmation(""); }}><Trash2 size={16} aria-hidden="true"/>Delete all records</button>{!(backup && saved) && <small>{backup ? "Tick the box under your new backup first." : "Make a backup above first."}</small>}</section>
    {error && !resetOpen && <p className={alert("danger")} role="alert">{error}</p>}
    {resetOpen && <Modal title="Delete all records?" closable={!pending} onClose={() => setResetOpen(false)}><div className={cx(modalBody, "backup-settings")}><p>All bills, customers, expenses and register days are deleted for good. Products, settings and staff accounts stay. Your backup is <strong>{backup.filename}</strong></p><label>Your admin password<input type="password" autoComplete="current-password" disabled={busy} value={adminPassword} onChange={e => setAdminPassword(e.target.value)} /></label><label>Type {CONFIRM} to confirm<input disabled={busy} value={confirmation} onChange={e => setConfirmation(e.target.value)} autoComplete="off" /></label>{error && <p className={alert("danger")} role="alert">{error}</p>}</div><footer className={modalFooter}><button type="button" className={btn("secondary")} disabled={busy} onClick={() => setResetOpen(false)}>Cancel</button><button type="button" className={btn("danger")} disabled={busy || !adminPassword || confirmation !== CONFIRM} onClick={reset}>{pending === "reset" ? "Deleting…" : "Delete everything listed"}</button></footer></Modal>}
  </div>;
}
