import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { sql } from "../lib/db.js";
import { body, ok } from "../lib/http.js";
import { loginSchema } from "../lib/validation.js";
import { fail, requireUser, currentUser, publicUser } from "../lib/auth.js";
import { COOKIE, REMEMBER_SECONDS, SESSION_SECONDS, signToken } from "../lib/jwt.js";
const attempts =
  globalThis.__loginAttempts || (globalThis.__loginAttempts = new Map());
export async function login(request) {
  const input = loginSchema.parse(await body(request));
  const now = Date.now();
  for (const [key, value] of attempts)
    if (value.until < now) attempts.delete(key);
  const entry = attempts.get(input.username) || {
    count: 0,
    until: now + 15 * 60000,
  };
  if (entry.count >= 10 || attempts.size > 10000)
    fail(429, "Too many login attempts. Try again in 15 minutes.");
  entry.count++;
  attempts.set(input.username, entry);
  const [user] = await sql`
    select u.*, r.name as role_name, coalesce(r.permissions, '[]'::jsonb) as permissions
    from pos.users u left join pos.roles r on r._id = u.role
    where u.username = ${input.username}`;
  if (user?.lockedUntil?.getTime() > now)
    fail(429, "Too many login attempts. Try again in 15 minutes.");
  const valid =
    user && (await bcrypt.compare(input.password, user.passwordHash));
  if (!valid || !user.active) {
    if (user)
      await sql`
        update pos.users set
          login_failures = login_failures + 1,
          locked_until = case when login_failures + 1 >= 10
            then ${new Date(now + 15 * 60000)}::timestamptz else locked_until end
        where _id = ${user._id}`;
    fail(401, "Invalid credentials");
  }
  const token = await signToken(user, input.remember ? REMEMBER_SECONDS : SESSION_SECONDS);
  await sql`update pos.users set login_failures = 0, locked_until = null where _id = ${user._id}`;
  attempts.delete(input.username);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    // Without "Keep me signed in" the cookie also ends with the browser
    // session; signing out still revokes either kind via token_version.
    ...(input.remember ? { maxAge: REMEMBER_SECONDS } : {}),
  });
  return ok(publicUser(user), "Signed in");
}
export async function logout() {
  const user = await currentUser();
  if (user)
    await sql`update pos.users set token_version = token_version + 1 where _id = ${user._id}`;
  (await cookies()).delete(COOKIE);
  return ok(null, "Signed out");
}
export async function me() {
  return ok(publicUser(await requireUser()));
}
