import { can, isAdmin } from "./permissions.js";
const sections = new Set([
  "dashboard",
  "pos",
  "sales",
  "orders",
  "tables",
  "products",
  "customers",
  "expenses",
  "reports",
  "day-closing",
  "users",
  "settings",
  "account",
]);
// Full-screen pages outside the workspace: a second tablet or a TV.
const screens = new Set(["kitchen", "orders-ready", "customer-display", "menu-book"]);

// True when the first segment of a path is a page of the signed-in
// workspace. Anything else (such as the removed /help) is a 404.
export function isWorkspacePath(pathname) {
  const first = String(pathname || "").split("/")[1] || "";
  return sections.has(first) || first === "forbidden";
}

// Keep only known read-only destinations. Never carry action queries or user data.
export function safeReturnPath(value, fallback = "/pos") {
  if (
    typeof value !== "string" ||
    value.length > 200 ||
    !value.startsWith("/") ||
    /[\\%?#\s]/.test(value)
  )
    return fallback;
  const parts = value.slice(1).split("/");
  if (parts.length === 1 && (sections.has(parts[0]) || screens.has(parts[0]))) return value;
  if (
    parts.length === 2 &&
    parts[0] === "sales" &&
    /^[a-f0-9]{24}$/i.test(parts[1])
  )
    return value;
  return fallback;
}

// Billing, bills, the account page and the extra screens are open to every role. Staff and
// settings belong to Admin; everything else follows the role's permissions.
export function canAccessSection(user, section) {
  if (isAdmin(user) || ["pos", "sales", "orders", "tables", "account", ...screens].includes(section)) return true;
  if (["users", "settings"].includes(section)) return false;
  return can(user, section);
}
