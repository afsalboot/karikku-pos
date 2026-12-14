import { cookies } from "next/headers";
import { cache } from "react";
import { sql } from "./db.js";
import { COOKIE, verifyToken } from "./jwt.js";
import { timed } from "./request-timing.js";
import { can } from "./permissions.js";
export function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
// Deduplicate layout/page verification only within a server render, never across requests.
export const currentUser = cache(async function currentUser() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  let payload;
  try {
    payload = await verifyToken(token);
  } catch {
    return null;
  }
  if (!/^[a-f0-9]{24}$/i.test(payload.sub || "")) return null;
  const [user] = await timed("auth_read", () => sql`
    select u._id, u.name, u.username, u.role, u.active, u.token_version, u.created_at, u.updated_at,
      r.name as role_name, coalesce(r.permissions, '[]'::jsonb) as permissions
    from pos.users u left join pos.roles r on r._id = u.role
    where u._id = ${payload.sub}`);
  return user?.active && user.tokenVersion === payload.version ? user : null;
});
export async function requireUser() {
  const user = await currentUser();
  if (!user) fail(401, "Please sign in to continue");
  return user;
}
export function admin(user) {
  if (user.role !== "ADMIN") fail(403, "Administrator access required");
}
// Fails with 403 unless the user's role has this permission (Admin has all).
export function allow(user, permission, message = "Your role does not have access to this") {
  if (!can(user, permission)) fail(403, message);
}
export const publicUser = (user) => ({
  _id: String(user._id),
  name: user.name,
  username: user.username,
  role: user.role,
  roleName: user.roleName || (user.role === "ADMIN" ? "Admin" : user.role === "CASHIER" ? "Cashier" : "Staff"),
  permissions: user.role === "ADMIN" ? [] : user.permissions || [],
  active: user.active,
});
