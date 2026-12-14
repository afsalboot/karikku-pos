// What a staff role can be allowed to do. Billing, the shop's own bills and the
// account page are open to every role; staff, settings and backups stay with
// Admin. Safe to import from client and server code.
export const PERMISSIONS = [
  { key: "dashboard", group: "Insights", label: "Dashboard", note: "Today's sales, best sellers and alerts" },
  { key: "reports", group: "Insights", label: "Reports", note: "Sales, product, expense and staff reports" },
  { key: "sales.refund", group: "Bills", label: "Refund and cancel bills", note: "Undo a paid bill and return the money" },
  { key: "products", group: "Menu", label: "Manage products", note: "Add, edit, price and hide products and categories" },
  { key: "customers", group: "Customers", label: "Customers", note: "See the customer list, add and edit customers" },
  { key: "expenses", group: "Money", label: "Record expenses", note: "Add expenses and see the ones they added" },
  { key: "expenses.manage", group: "Money", label: "Manage all expenses", note: "See everyone's, edit and delete, change categories" },
  { key: "day-closing", group: "Money", label: "Cash register", note: "Open and close the counter, cash in and out" },
];

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);

// Permissions that only make sense together with another one.
const requires = { "expenses.manage": "expenses" };

// Known keys only, in list order, with what each one needs added.
export function normalizePermissions(list = []) {
  const set = new Set(list.filter((key) => PERMISSION_KEYS.includes(key)));
  for (const [key, needs] of Object.entries(requires)) if (set.has(key)) set.add(needs);
  return PERMISSION_KEYS.filter((key) => set.has(key));
}

export const isAdmin = (user) => user?.role === "ADMIN";

// Admin can do everything; other roles get what their role lists.
export function can(user, permission) {
  if (!user) return false;
  if (isAdmin(user)) return true;
  return Array.isArray(user.permissions) && user.permissions.includes(permission);
}

// Where a role lands after signing in.
export const homePath = (user) => (can(user, "dashboard") ? "/dashboard" : "/pos");
