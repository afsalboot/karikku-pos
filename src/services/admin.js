import bcrypt from "bcryptjs";
import { sql, contains, defined } from "../lib/db.js";
import { admin, requireUser, publicUser, fail } from "../lib/auth.js";
import { body, ok, pagination } from "../lib/http.js";
import {
  id,
  userSchema,
  userUpdateSchema,
  settingSchema,
} from "../lib/validation.js";
import { getSettings, clientSettings, transaction, saveSettingsData, defaults } from "./settings.js";
export async function settings(request) {
  const user = await requireUser();
  const query = new URL(request.url).searchParams;
  if (request.method === "GET" && query.has("export")) {
    admin(user);
    const { exportSettingsData } = await import("./settings-export.js");
    return exportSettingsData(query.get("export"));
  }
  if (request.method === "GET" && query.has("defaults")) {
    admin(user);
    const current = await getSettings();
    return ok({ ...clientSettings({...defaults, invoiceSequence: current.invoiceSequence, startingNumber: Math.max(1, current.invoiceSequence + 1)}, user), loyalty: defaults.loyalty });
  }
  if (request.method === "GET")
    return ok(clientSettings(await getSettings(), user));
  admin(user);
  // Receipt logos are data URLs and must not inherit the generic JSON size cap.
  const { _id, createdAt, updatedAt, __v, loyaltyEnabled, lastIssuedSequence, invoiceSequence, revision, ...submitted } = await request.json();
  const input = settingSchema.parse(submitted);
  const saved = await transaction(async (tx, current) => {
    if (
      input.startingNumber <= current.invoiceSequence &&
      input.startingNumber !== current.startingNumber
    )
      fail(
        400,
        "Starting number must be greater than the last issued invoice number",
      );
    return saveSettingsData(tx, input);
  });
  return ok(clientSettings(saved, user), "Settings saved");
}

const userSorts = {
  nameDesc: "name desc, _id desc",
  recent: "created_at desc, _id desc",
  name: "name asc, _id asc",
};

export async function users(request, recordId) {
  const actor = await requireUser();
  admin(actor);
  if (recordId) id.parse(recordId);
  if (request.method === "GET") {
    const url = new URL(request.url);
    const { page, limit, skip } = pagination(url);
    const q = url.searchParams.get("q");
    const role = url.searchParams.get("role");
    const active = url.searchParams.get("active");
    const where = sql`where true
      ${q ? sql`and (name ilike ${contains(q)} or username ilike ${contains(q)})` : sql``}
      ${["ADMIN", "CASHIER"].includes(role) ? sql`and role = ${role}` : sql``}
      ${["true", "false"].includes(active) ? sql`and active = ${active === "true"}` : sql``}`;
    const sort = sql.unsafe(userSorts[url.searchParams.get("sort")] || userSorts.name);
    const [items, [{ total }], [summary]] = await Promise.all([
      sql`select _id, name, username, role, active from pos.users ${where} order by ${sort} offset ${skip} limit ${limit}`,
      sql`select count(*) as total from pos.users ${where}`,
      sql`select count(*) as total,
            count(*) filter (where active) as active,
            count(*) filter (where role = 'ADMIN') as admins,
            count(*) filter (where role = 'CASHIER') as staff
          from pos.users`,
    ]);
    return ok({
      items: items.map(publicUser),
      total,
      page,
      pages: Math.ceil(total / limit),
      summary: summary || { total: 0, active: 0, admins: 0, staff: 0 },
    });
  }
  const input = (recordId ? userUpdateSchema : userSchema).parse(
    await body(request),
  );
  const passwordHash = input.password
    ? await bcrypt.hash(input.password, 12)
    : undefined;
  const result = await transaction(async (tx) => {
    const [liveActor] = await tx`
      select 1 from pos.users where _id = ${String(actor._id)} and active
        and role = 'ADMIN' and token_version = ${actor.tokenVersion}`;
    if (!liveActor) fail(403, "Your permissions changed. Sign in again.");
    const { password: _password, ...fields } = input;
    if (recordId) {
      const [target] = await tx`select * from pos.users where _id = ${recordId} for update`;
      if (!target) fail(404, "User not found");
      if (target.active && target.role === "ADMIN" && (!fields.active || fields.role !== "ADMIN")) {
        const [{ admins }] = await tx`select count(*) as admins from pos.users where active and role = 'ADMIN'`;
        if (admins <= 1) fail(409, "At least one active administrator is required");
      }
      const changes = {
        ...fields,
        ...(passwordHash ? { passwordHash, loginFailures: 0, lockedUntil: null } : {}),
        tokenVersion: target.tokenVersion + 1,
      };
      const [saved] = await tx`update pos.users set ${tx(defined(changes))} where _id = ${recordId} returning *`;
      return publicUser(saved);
    }
    const [{ count }] = await tx`select count(*) as count from pos.users`;
    if (count >= 500) fail(400, "User limit reached (500)");
    const [created] = await tx`insert into pos.users ${tx(defined({ ...fields, passwordHash }))} returning *`;
    return publicUser(created);
  });
  return ok(
    result,
    recordId ? "User updated; existing sessions revoked" : "User created",
    recordId ? 200 : 201,
  );
}
