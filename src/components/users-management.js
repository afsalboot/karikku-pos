"use client";
import Select from "@/components/ui/select";
import { useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  Eye,
  EyeOff,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/layout/app-shell";
import { useData, useDebounce } from "@/hooks/useData";
import { api } from "@/lib/client";
import { EmptyState, ErrorBanner, Pagination } from "@/components/ui/shared";
import { usePhone, useDelayed } from "@/components/ui/use-media";
import { SettingsNavLinks } from "@/components/settings/settings-nav";
import "@/components/settings/settings.css";
import Modal from "@/components/modal";
import {
  alert,
  badge,
  btn,
  card,
  control,
  cx,
  hint,
  iconBtn,
  label as fieldLabel,
  menu as menuClass,
  menuItem,
  moreBtn,
  modalBody,
  modalFooter,
  pageLead,
  pageTitle,
  searchInput,
  searchWrap,
  sectionTitle,
  skeleton,
  table,
  tableScroll,
  td,
  th,
  tr,
} from "@/components/ui/kit";
const roleName = (role) => (role === "ADMIN" ? "Admin" : "Cashier");
const blankUser = () => ({
  name: "",
  username: "",
  role: "CASHIER",
  active: true,
});
const initials = (name) => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words.slice(0, 2).map((w) => w[0]).join("") : (words[0] || "").slice(0, 2))
    .toUpperCase() || "?";
};

function Avatar({ name }) {
  return (
    <span
      className="inline-grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-[12px] font-bold text-brand-ink"
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

function RoleBadge({ role }) {
  return (
    <span className={badge(role === "ADMIN" ? "brand" : "neutral")}>
      {roleName(role)}
    </span>
  );
}

function StatusDot({ active }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 text-[13px] font-medium",
        active ? "text-fg" : "text-danger-ink",
      )}
    >
      <span
        className={cx(
          "size-2 rounded-full",
          active ? "bg-success-dot" : "bg-danger",
        )}
        aria-hidden="true"
      />
      {active ? "Active" : "Inactive"}
    </span>
  );
}

export default function UsersManagement() {
  const { user } = useAuth();
  const router = useRouter();
  const phone = usePhone();
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [active, setActive] = useState("");
  const [sort, setSort] = useState("name");
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState(null);
  const [reset, setReset] = useState(null);
  const [menu, setMenu] = useState(null);
  const [pending, setPending] = useState(false);
  const q = useDebounce(query);
  const result = useData(
    `/users?page=${page}&q=${encodeURIComponent(q)}&role=${role}&active=${active}&sort=${sort}`,
  );
  const slow = useDelayed(result.loading);
  const filters = Boolean(query || role || active || sort !== "name");
  const clear = () => {
    setQuery("");
    setRole("");
    setActive("");
    setSort("name");
    setPage(1);
  };

  async function save(input) {
    setPending(true);
    try {
      await api(editor._id ? `/users/${editor._id}` : "/users", {
        method: editor._id ? "PATCH" : "POST",
        body: input,
      });
      toast.success(
        editor._id ? "User details updated" : "User created successfully",
      );
      if (editor._id === user._id) {
        router.replace("/login");
        router.refresh();
      }
      setEditor(null);
      result.refresh();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setPending(false);
    }
  }

  async function resetPassword(password) {
    setPending(true);
    try {
      await api(`/users/${reset._id}`, {
        method: "PATCH",
        body: {
          name: reset.name,
          username: reset.username,
          role: reset.role,
          active: reset.active,
          password,
        },
      });
      toast.success("Password updated successfully");
      setReset(null);
      result.refresh();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setPending(false);
    }
  }

  async function toggle(target) {
    setPending(true);
    try {
      await api(`/users/${target._id}`, {
        method: "PATCH",
        body: {
          name: target.name,
          username: target.username,
          role: target.role,
          active: !target.active,
        },
      });
      toast.success(target.active ? "User deactivated" : "User activated");
      setMenu(null);
      result.refresh();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setPending(false);
    }
  }

  const summary = result.data?.summary;
  const counts = summary
    ? `${summary.total} ${summary.total === 1 ? "user" : "users"} · ${summary.active} active · ${summary.admins} ${summary.admins === 1 ? "admin" : "admins"}`
    : "Staff accounts and what each role can do";
  const items = result.data?.items || [];
  const addButton = (
    <button className={btn("primary")} onClick={() => setEditor(blankUser())}>
      <Plus size={17} aria-hidden="true" />
      {phone ? "Add" : "Add user"}
    </button>
  );
  const actions = (item) => (
    <div className="relative inline-block">
      <button
        className={moreBtn}
        aria-label={`Actions for ${item.name}`}
        aria-expanded={menu === item._id}
        onClick={() => setMenu(menu === item._id ? null : item._id)}
      >
        <MoreHorizontal size={20} />
      </button>
      {menu === item._id && (
        <div className={cx(menuClass, "text-left")}>
          <button
            className={menuItem}
            onClick={() => {
              setEditor(item);
              setMenu(null);
            }}
          >
            <Pencil size={15} aria-hidden="true" />
            Edit user
          </button>
          <button
            className={menuItem}
            onClick={() => {
              setReset(item);
              setMenu(null);
            }}
          >
            <RotateCcw size={15} aria-hidden="true" />
            Reset password
          </button>
          {item._id !== user._id && (
            <button
              className={menuItem}
              onClick={() => toggle(item)}
              disabled={pending}
            >
              <UserCheck size={15} aria-hidden="true" />
              {item.active ? "Deactivate user" : "Activate user"}
            </button>
          )}
        </div>
      )}
    </div>
  );
  const you = (item) =>
    item._id === user._id && (
      <em className={cx(badge("info"), "not-italic")}>You</em>
    );

  return (
    <div className="settings-modern flex min-w-0 flex-col gap-4">
      {phone ? (
        <header className="flex items-center gap-1.5">
          <Link
            href="/settings"
            className={cx(iconBtn, "bg-surface text-fg")}
            aria-label="All settings"
          >
            <ChevronLeft size={22} />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[22px] font-semibold leading-tight">
              Users and roles
            </h1>
            <p className="truncate text-[12px] text-fg-2">{counts}</p>
          </div>
          {addButton}
        </header>
      ) : (
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-[1_1_260px]">
            <h1 className={pageTitle}>Users and roles</h1>
            <p className={pageLead}>{counts}</p>
          </div>
        </header>
      )}
      <div className="sm-layout">
        {!phone && (
          <div>
            <SettingsNavLinks current="users" />
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-3">
          <section
            className={cx(card, "flex min-w-0 flex-col gap-3.5 p-4 md:p-5")}
          >
            {!phone && (
              <div className="flex items-center gap-3">
                <h2 className={cx(sectionTitle, "flex-1")}>Staff accounts</h2>
                {addButton}
              </div>
            )}
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
              <label className={cx(searchWrap, "col-span-2 lg:col-span-1")}>
                <Search size={17} aria-hidden="true" />
                <input
                  className={searchInput}
                  type="search"
                  aria-label="Search users"
                  placeholder="Search by name or username"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <Select
                className="w-full"
                aria-label="Filter by role"
                value={role}
                onChange={(e) => {
                  setRole(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All roles</option>
                <option value="ADMIN">Admin</option>
                <option value="CASHIER">Cashier</option>
              </Select>
              <Select
                className="w-full"
                aria-label="Filter by status"
                value={active}
                onChange={(e) => {
                  setActive(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All statuses</option>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </Select>
              <Select
                className="w-full max-lg:hidden"
                aria-label="Sort users"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                <option value="name">Name A–Z</option>
                <option value="nameDesc">Name Z–A</option>
                <option value="recent">Recently added</option>
              </Select>
              {filters && (
                <button
                  className={cx(
                    btn("dangerText", "sm"),
                    "max-lg:col-span-2 max-lg:justify-self-start",
                  )}
                  onClick={clear}
                >
                  Clear
                </button>
              )}
            </div>

            {result.loading ? (
              <div
                className="flex flex-col gap-2.5"
                role="status"
                aria-label="Loading users"
              >
                {slow &&
                  Array.from({ length: 4 }, (_, i) => (
                    <i key={i} className={cx(skeleton, "block h-14")} />
                  ))}
              </div>
            ) : result.error ? (
              <ErrorBanner message={result.error} retry={result.refresh} />
            ) : items.length ? (
              <>
                {phone ? (
                  <ul className="-mx-4 border-t border-line-soft">
                    {items.map((item) => (
                      <li
                        key={item._id}
                        className="flex min-h-16 items-center gap-3 border-b border-line-soft px-4 py-2.5 last:border-b-0"
                      >
                        <Avatar name={item.name} />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <strong className="flex items-center gap-2 truncate text-[15px] font-semibold">
                            <span className="truncate">{item.name}</span>
                            {you(item)}
                          </strong>
                          <small className="truncate text-[12px] text-fg-2">
                            @{item.username} · {roleName(item.role)}
                          </small>
                        </span>
                        <StatusDot active={item.active} />
                        {actions(item)}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div
                    className={cx(
                      tableScroll,
                      "rounded-card border border-line md:overflow-visible",
                    )}
                  >
                    <table className={table}>
                      <thead>
                        <tr>
                          {["Name", "Role", "Status", "Last active", ""].map(
                            (h, i) => (
                              <th
                                key={i}
                                className={cx(
                                  th,
                                  i === 0 && "rounded-tl-card",
                                  i === 4 && "rounded-tr-card text-right",
                                )}
                              >
                                {h || <span className="sr-only">Actions</span>}
                              </th>
                            ),
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item) => (
                          <tr key={item._id} className={tr}>
                            <td className={td}>
                              <div className="flex items-center gap-3">
                                <Avatar name={item.name} />
                                <span className="flex min-w-0 flex-col">
                                  <strong className="flex items-center gap-2 font-semibold">
                                    {item.name}
                                    {you(item)}
                                  </strong>
                                  <small className="text-xs text-fg-2">
                                    @{item.username}
                                  </small>
                                </span>
                              </div>
                            </td>
                            <td className={td}>
                              <RoleBadge role={item.role} />
                            </td>
                            <td className={td}>
                              <StatusDot active={item.active} />
                            </td>
                            <td className={cx(td, "text-fg-2")}>—</td>
                            <td className={cx(td, "text-right")}>
                              {actions(item)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <Pagination
                  data={result.data}
                  page={page}
                  setPage={setPage}
                  className="-mx-4 -mb-4 md:-mx-5 md:-mb-5"
                />
              </>
            ) : (
              <EmptyState
                icon={Users}
                message={filters ? "No users found" : "No users added yet"}
                description={
                  filters
                    ? "Try changing your search or filters."
                    : "Add staff accounts to give your team access to the POS."
                }
              >
                {filters ? (
                  <button className={btn("secondary")} onClick={clear}>
                    Clear filters
                  </button>
                ) : (
                  <button
                    className={btn("primary")}
                    onClick={() => setEditor(blankUser())}
                  >
                    <Plus size={17} aria-hidden="true" />
                    Add user
                  </button>
                )}
              </EmptyState>
            )}
          </section>
          <section className={cx(card, "p-5 sm:p-6")} aria-labelledby="roles-title">
            <h2 id="roles-title" className="font-display text-[18px] font-semibold">Roles and permissions</h2>
            <div className="mt-3 divide-y divide-line-soft border-t border-line-soft">
              {[
                ["Admin", "Every screen, including settings and users", summary?.admins],
                ["Cashier", "New sale and sales; cash register when allowed in Settings", summary?.staff],
              ].map(([name, text, count]) => (
                <div key={name} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold">{name}</p>
                    <p className="text-[13px] text-fg-2">{text}</p>
                  </div>
                  {count !== undefined && (
                    <span className="text-[13px] text-fg-2">
                      {count} {count === 1 ? "user" : "users"}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
      {editor && (
        <UserForm
          editor={editor}
          pending={pending}
          onClose={() => setEditor(null)}
          onSave={save}
        />
      )}
      {reset && (
        <ResetForm
          item={reset}
          pending={pending}
          onClose={() => setReset(null)}
          onSave={resetPassword}
        />
      )}
    </div>
  );
}

function PasswordInput({ show, onToggle, ...props }) {
  return (
    <span className="relative block">
      <input
        className={cx(control, "pr-11")}
        type={show ? "text" : "password"}
        minLength="8"
        maxLength="12"
        {...props}
      />
      <button
        type="button"
        className={cx(
          iconBtn,
          "absolute right-0 top-1/2 size-11 -translate-y-1/2",
        )}
        onClick={onToggle}
        aria-label="Show password"
      >
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </span>
  );
}

function UserForm({ editor, pending, onClose, onSave }) {
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const submit = (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = f.get("password");
    if (password !== f.get("confirm")) {
      setError("Passwords do not match.");
      return;
    }
    onSave({
      name: f.get("name"),
      username: f.get("username"),
      role: f.get("role"),
      active: f.get("active") === "true",
      ...(password ? { password } : {}),
    });
  };
  return (
    <Modal
      title={editor._id ? "Edit user" : "Add user"}
      description={
        editor._id
          ? "Update this staff account and access."
          : "Create a new staff account and assign access."
      }
      onClose={pending ? () => {} : onClose}
    >
      <form onSubmit={submit}>
        <fieldset className={cx(modalBody, "m-0 border-0")} disabled={pending}>
          <label className={fieldLabel}>
            Full name *
            <input
              name="name"
              className={control}
              required
              maxLength="100"
              defaultValue={editor.name}
              autoFocus
              placeholder="Enter employee name"
            />
          </label>
          <label className={fieldLabel}>
            Username *
            <input
              name="username"
              className={control}
              required
              pattern="[a-zA-Z0-9._-]+"
              maxLength="60"
              defaultValue={editor.username}
              placeholder="karikku.staff1"
            />
          </label>
          <label className={fieldLabel}>
            {editor._id
              ? "New password (leave blank to keep it)"
              : "Password *"}
            <PasswordInput
              name="password"
              required={!editor._id}
              show={show}
              onToggle={() => setShow(!show)}
            />
          </label>
          <label className={fieldLabel}>
            {editor._id ? "Confirm new password" : "Confirm password *"}
            <input
              name="confirm"
              className={control}
              required={!editor._id}
              type={show ? "text" : "password"}
              minLength="8"
              maxLength="12"
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={fieldLabel}>
              Role
              <Select name="role" defaultValue={editor.role}>
                <option value="ADMIN">Admin</option>
                <option value="CASHIER">Cashier</option>
              </Select>
            </label>
            <label className={fieldLabel}>
              Status
              <Select name="active" defaultValue={String(editor.active)}>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </Select>
            </label>
          </div>
          <p className={hint}>
            Admins can use every screen. Cashiers sell and see sales.
          </p>
          {error && <p className={alert("danger")}>{error}</p>}
        </fieldset>
        <footer className={modalFooter}>
          <button type="button" className={btn("secondary")} onClick={onClose}>
            Cancel
          </button>
          <button className={btn("primary")} disabled={pending}>
            {pending ? "Saving…" : editor._id ? "Save changes" : "Create user"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function ResetForm({ item, pending, onClose, onSave }) {
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const submit = (e) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (f.get("password") !== f.get("confirm")) {
      setError("Passwords do not match.");
      return;
    }
    onSave(f.get("password"));
  };
  return (
    <Modal
      title="Reset password"
      description={`Set a new password for ${item.name}.`}
      onClose={pending ? () => {} : onClose}
    >
      <form onSubmit={submit}>
        <fieldset className={cx(modalBody, "m-0 border-0")} disabled={pending}>
          <label className={fieldLabel}>
            New password *
            <PasswordInput
              name="password"
              required
              autoFocus
              show={show}
              onToggle={() => setShow(!show)}
            />
          </label>
          <label className={fieldLabel}>
            Confirm password *
            <input
              name="confirm"
              className={control}
              required
              type={show ? "text" : "password"}
              minLength="8"
              maxLength="12"
            />
          </label>
          {error && <p className={alert("danger")}>{error}</p>}
        </fieldset>
        <footer className={modalFooter}>
          <button type="button" className={btn("secondary")} onClick={onClose}>
            Cancel
          </button>
          <button className={btn("primary")} disabled={pending}>
            {pending ? "Updating…" : "Update password"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
