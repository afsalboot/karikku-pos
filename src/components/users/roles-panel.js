"use client";
// Roles and what each can do. Admin is fixed at full access; Cashier and any
// custom role get a checklist of permissions. Taking orders, looking up bills
// and the account page are open to every role, so they are not on the list.
import { useState } from "react";
import { toast } from "sonner";
import { ChevronRight, Lock, Plus, ShieldCheck, Trash2, UserRound } from "lucide-react";
import Modal from "@/components/modal";
import { api } from "@/lib/client";
import { PERMISSIONS, normalizePermissions } from "@/lib/permissions";
import { alert, badge, btn, card, control, cx, hint, label as fieldLabel, modalBody, modalFooter, skeleton, switchInput } from "@/components/ui/kit";
import { ErrorBanner } from "@/components/ui/shared";

const tones = ["bg-brand-soft text-brand-ink", "bg-warning-soft text-warning", "bg-info-soft text-info", "bg-surface-3 text-fg"];
const tone = (role, index) => (role._id === "ADMIN" ? "bg-brand text-on-brand" : tones[index % tones.length]);
const people = (n) => `${n} ${n === 1 ? "person" : "people"}`;

// Short summary such as "Dashboard, Reports +2 more".
function accessSummary(role) {
  if (role._id === "ADMIN") return "Full access, including staff, settings and backups";
  const names = PERMISSIONS.filter((p) => role.permissions.includes(p.key)).map((p) => p.label);
  if (!names.length) return "New sale and bills only";
  return names.length > 2 ? `${names.slice(0, 2).join(", ")} +${names.length - 2} more` : names.join(", ");
}

export function RolesCard({ roles, onChanged }) {
  const [editing, setEditing] = useState(null);
  const list = roles.data || [];
  return (
    <section className={cx(card, "flex flex-col gap-3 p-4 md:p-5")} aria-labelledby="roles-title">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-[1_1_220px]">
          <h2 id="roles-title" className="font-display text-[18px] font-semibold">Roles and permissions</h2>
          <p className="text-[13px] text-fg-2">Choose what each kind of staff can open. Changes apply straight away.</p>
        </div>
        <button className={btn("secondary")} onClick={() => setEditing({ name: "", description: "", permissions: [] })}>
          <Plus size={17} aria-hidden="true" />
          Add role
        </button>
      </div>
      {roles.loading && !roles.data ? (
        <div className="flex flex-col gap-2" role="status" aria-label="Loading roles">
          {[0, 1].map((i) => <i key={i} className={cx(skeleton, "block h-16")} />)}
        </div>
      ) : roles.error ? (
        <ErrorBanner message={roles.error} retry={roles.refresh} />
      ) : (
        <ul className="grid min-w-0 grid-cols-1 gap-2 xl:grid-cols-2">
          {list.map((role, index) => {
            const locked = role._id === "ADMIN";
            const body = (
              <>
                <span className={cx("grid size-11 shrink-0 place-items-center rounded-[12px]", tone(role, index))} aria-hidden="true">
                  {locked ? <ShieldCheck size={20} /> : <UserRound size={20} />}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <strong className="min-w-0 truncate text-[15px] font-semibold">{role.name}</strong>
                    {role.system && <span className={badge("neutral")}>Built-in</span>}
                  </span>
                  <small className="line-clamp-2 text-[12.5px] text-fg-2">{accessSummary(role)}</small>
                  <small className="text-[12px] text-fg-3">{people(role.users)}</small>
                </span>
                {locked ? <Lock size={17} className="shrink-0 text-fg-3" aria-hidden="true" /> : <ChevronRight size={18} className="shrink-0 text-fg-2" aria-hidden="true" />}
              </>
            );
            const row = "role-row flex min-h-18 w-full items-center gap-3 rounded-card border border-line px-3.5 py-3 text-left";
            return (
              <li key={role._id} className="min-w-0">
                {locked ? (
                  <div className={cx(row, "bg-surface-2")} aria-label={`${role.name}: full access, cannot be changed`}>{body}</div>
                ) : (
                  <button type="button" className={cx(row, "bg-surface transition-colors hover:bg-surface-2")} aria-label={`Edit role ${role.name}`} onClick={() => setEditing(role)}>
                    {body}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className={hint}>Every role can take orders in New sale, look up bills and change their own password.</p>
      {editing && (
        <RoleForm
          role={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}
    </section>
  );
}

function RoleForm({ role, onClose, onSaved }) {
  const editing = Boolean(role._id);
  const [form, setForm] = useState({ name: role.name, description: role.description || "", permissions: role.permissions || [] });
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const groups = [...new Set(PERMISSIONS.map((p) => p.group))];
  const allOn = form.permissions.length === PERMISSIONS.length;

  function toggle(key, on) {
    setForm((f) => {
      let next = on ? [...f.permissions, key] : f.permissions.filter((k) => k !== key);
      // Managing all expenses needs recording them; turning recording off turns both off.
      if (!on && key === "expenses") next = next.filter((k) => k !== "expenses.manage");
      return { ...f, permissions: normalizePermissions(next) };
    });
    setError("");
  }

  async function save(event) {
    event.preventDefault();
    if (!form.name.trim()) return setError("Give the role a name");
    setPending(true);
    try {
      await api(editing ? `/roles/${role._id}` : "/roles", { method: editing ? "PATCH" : "POST", body: form });
      toast.success(editing ? "Role saved" : "Role created");
      onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (!confirmDelete) return setConfirmDelete(true);
    setPending(true);
    try {
      await api(`/roles/${role._id}`, { method: "DELETE" });
      toast.success("Role deleted");
      onSaved();
    } catch (e) {
      setError(e.message);
      setConfirmDelete(false);
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      title={editing ? `Edit ${role.name}` : "Add role"}
      description={editing ? "Choose what people with this role can open." : "Name the role, then switch on what it can open."}
      onClose={pending ? () => {} : onClose}
    >
      <form onSubmit={save} noValidate>
        <fieldset className={cx(modalBody, "m-0 border-0")} disabled={pending}>
          <label className={fieldLabel}>
            Role name
            <input
              className={control}
              maxLength={40}
              autoFocus={!editing}
              disabled={role.system}
              placeholder="For example, Shift supervisor"
              value={form.name}
              onChange={(e) => {
                setForm((f) => ({ ...f, name: e.target.value }));
                setError("");
              }}
            />
            {role.system && <span className={hint}>Built-in roles keep their name.</span>}
          </label>
          <label className={fieldLabel}>
            <span>What they do <span className="font-normal text-fg-3">(optional)</span></span>
            <input
              className={control}
              maxLength={160}
              placeholder="Runs the counter on evening shifts"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </label>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[15px] font-semibold">Permissions</h3>
            <button
              type="button"
              className={btn("ghost", "sm")}
              onClick={() => setForm((f) => ({ ...f, permissions: allOn ? [] : PERMISSIONS.map((p) => p.key) }))}
            >
              {allOn ? "Turn all off" : "Turn all on"}
            </button>
          </div>
          <div className="flex flex-col gap-3" role="group" aria-label="Permissions">
            {groups.map((group) => (
              <div key={group} className="overflow-hidden rounded-card border border-line">
                <p className="bg-surface-2 px-3.5 py-2 text-[12px] font-semibold uppercase tracking-wide text-fg-2">{group}</p>
                {PERMISSIONS.filter((p) => p.group === group).map((p) => {
                  const on = form.permissions.includes(p.key);
                  return (
                    <label key={p.key} className="role-permission flex min-h-14 cursor-pointer items-center gap-3 border-t border-line-soft px-3.5 py-2.5">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <strong className="text-[14.5px] font-semibold">{p.label}</strong>
                        <small className="text-[12.5px] text-fg-2">{p.note}</small>
                      </span>
                      <input type="checkbox" role="switch" className={switchInput} aria-label={p.label} checked={on} onChange={(e) => toggle(p.key, e.target.checked)} />
                    </label>
                  );
                })}
              </div>
            ))}
          </div>
          <p className={hint}>Staff, settings and backups stay with Admin.</p>
          {error && <p className={alert("danger")} role="alert">{error}</p>}
        </fieldset>
        <footer className={cx(modalFooter, "flex-wrap")}>
          {editing && !role.system && (
            <button type="button" className={cx(btn(confirmDelete ? "danger" : "dangerText"), "mr-auto")} onClick={remove} disabled={pending}>
              <Trash2 size={16} aria-hidden="true" />
              {confirmDelete ? "Tap again to delete" : "Delete role"}
            </button>
          )}
          <button type="button" className={btn("secondary")} onClick={onClose}>Cancel</button>
          <button className={btn("primary")} disabled={pending}>{pending ? "Saving…" : editing ? "Save role" : "Create role"}</button>
        </footer>
      </form>
    </Modal>
  );
}
