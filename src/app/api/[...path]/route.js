import { endpoint } from "@/lib/http";
import { fail } from "@/lib/auth";
import { login, logout, me } from "@/services/auth";
import { products, categories } from "@/services/catalog";
import { sales } from "@/services/sales";
import { advanceOrders } from "@/services/advance-orders";
import { counterOrders } from "@/services/counter-orders";
import { expenses } from "@/services/expenses";
import { reports } from "@/services/reports";
import { daySessions } from "@/services/day-sessions";
import { users, settings, roles } from "@/services/admin";
import { customers } from "@/services/customers";
import { loyalty } from "@/services/loyalty";
import { backups } from "@/services/backups";
import { kitchen, orderBoard, customerDisplay } from "@/services/screens";
import { pushDevices } from "@/services/push";
import { menuBook, tableCalls, tableMenu, tableOrders } from "@/services/table-orders";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const dispatch = endpoint(async (request, context) => {
  const { path } = await context.params;
  const [resource, recordId, extra] = path;
  if (extra) fail(404, "Endpoint not found");
  const method = request.method;
  if (resource === "auth") {
    if (recordId === "login" && method === "POST") return login(request);
    if (recordId === "logout" && method === "POST") return logout();
    if (recordId === "me" && method === "GET") return me();
    fail(405, "Method not allowed");
  }
  const resources = {
    customers,
    products,
    categories,
    "expense-categories": (r, id) => categories(r, id, true),
    sales,
    "advance-orders": advanceOrders,
    "counter-orders": counterOrders,
    expenses,
    reports,
    dashboard: reports,
    "day-sessions": daySessions,
    users,
    roles,
    settings,
    loyalty,
    backups,
    kitchen,
    "order-board": orderBoard,
    "customer-display": customerDisplay,
    "menu-book": menuBook,
    table: tableMenu,
    "table-orders": tableOrders,
    "table-calls": tableCalls,
    "push-devices": pushDevices,
  };
  if (!resources[resource]) fail(404, "Endpoint not found");
  const collectionMethods = {
    customers: ["GET", "POST"],
    products: ["GET", "POST"],
    categories: ["GET", "POST"],
    "expense-categories": ["GET", "POST"],
    sales: ["GET", "POST"],
    "advance-orders": ["GET", "POST"],
    "counter-orders": ["GET", "POST"],
    expenses: ["GET", "POST"],
    users: ["GET", "POST"],
    roles: ["GET", "POST"],
    settings: ["GET", "PATCH"],
    reports: ["GET"],
    dashboard: ["GET"],
    "day-sessions": ["GET", "POST"],
    loyalty: ["GET", "POST", "PATCH"],
    backups: ["GET"],
    kitchen: ["GET", "POST"],
    "order-board": ["GET"],
    "customer-display": ["GET", "POST"],
    "menu-book": ["GET", "POST"],
    "table-orders": ["GET", "POST"],
    "push-devices": ["POST"],
  };
  const detailMethods = {
    backups: ["GET", "POST"],
    customers: ["GET", "PATCH"],
    products: ["GET", "PATCH"],
    categories: ["GET", "PATCH"],
    "expense-categories": ["GET", "PATCH"],
    sales: ["GET", "PATCH"],
    "advance-orders": ["GET", "PATCH"],
    "counter-orders": ["PATCH"],
    expenses: ["PATCH", "DELETE"],
    users: ["PATCH"],
    roles: ["PATCH", "DELETE"],
    loyalty: ["GET", "POST", "PATCH"],
    kitchen: ["PATCH"],
    table: ["GET", "POST", "PATCH"],
    "table-calls": ["PATCH"],
    "table-orders": ["PATCH"],
  };
  if (
    !(
      recordId ? detailMethods[resource] : collectionMethods[resource]
    )?.includes(method)
  )
    fail(405, "Method not allowed");
  return resources[resource](request, recordId);
});
export const GET = dispatch;
export const POST = dispatch;
export const PATCH = dispatch;
export const DELETE = dispatch;
