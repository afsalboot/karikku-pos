import bcrypt from "bcryptjs";
import { sql, contains, defined } from "../lib/db.js";
import { admin, requireUser, publicUser, fail } from "../lib/auth.js";
import { body, ok, pagination } from "../lib/http.js";
import {
  id,
  userSchema,
  userUpdateSchema,
  settingSchema,
  roleSchema,
} from "../lib/validation.js";
import { PERMISSION_KEYS, normalizePermissions } from "../lib/permissions.js";
import { getSettings, clientSettings, transaction, saveSettingsData, defaults } from "./settings.js";
import { loyaltyConfig } from "./loyalty.js";
import { updateTiers } from "./loyalty-upkeep.js";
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
    // A page opened before tiers existed sends none: keep the saved ones.
    if (input.loyalty && !input.loyalty.tiers) input.loyalty.tiers = loyaltyConfig(current).tiers;
    // The same for newer switches inside these.
    for (const key of ["kitchen", "orderTypes", "qrMenu", "checkout"]) if (input[key]) input[key] = { ...current[key], ...input[key] };
    const next = await saveSettingsData(tx, input);
    if (input.loyalty) await updateTiers(tx, loyaltyConfig(next));
    return next;
  });
  return ok(clientSettings(saved, user), "Settings saved");
}

const roleId = /^(ADMIN|CASHIER|[a-f0-9]{24})$/;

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
      ${roleId.test(role || "") ? sql`and role = ${role}` : sql``}
      ${["true", "false"].includes(active) ? sql`and active = ${active === "true"}` : sql``}`;
    const sort = sql.unsafe(userSorts[url.searchParams.get("sort")] || userSorts.name);
    const [items, [{ total }], [summary]] = await Promise.all([
      sql`select u._id, u.name, u.username, u.role, u.active, r.name as role_name, r.permissions
          from pos.users u left join pos.roles r on r._id = u.role
          ${where} order by ${sort} offset ${skip} limit ${limit}`,
      sql`select count(*) as total from pos.users ${where}`,
      sql`select count(*) as total,
            count(*) filter (where active) as active,
            count(*) filter (where role = 'ADMIN') as admins,
            count(*) filter (where role <> 'ADMIN') as staff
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
    fields.role = /^(admin|cashier)$/i.test(fields.role) ? fields.role.toUpperCase() : fields.role.toLowerCase();
    const [role] = await tx`select _id, name, permissions from pos.roles where _id = ${fields.role}`;
    if (!role) fail(400, "Choose a role that still exists");
    const withRole = (row) => publicUser({ ...row, roleName: role.name, permissions: role.permissions });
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
      return withRole(saved);
    }
    const [{ count }] = await tx`select count(*) as count from pos.users`;
    if (count >= 500) fail(400, "User limit reached (500)");
    const [created] = await tx`insert into pos.users ${tx(defined({ ...fields, passwordHash }))} returning *`;
    return withRole(created);
  });
  return ok(
    result,
    recordId ? "User updated; existing sessions revoked" : "User created",
    recordId ? 200 : 201,
  );
}

// Staff roles. Admin always has every permission and cannot be changed;
// Cashier can get more or fewer permissions but keeps its name. Custom roles
// can be added, renamed and removed once nobody uses them.
export async function roles(request, recordId) {
  const actor = await requireUser();
  admin(actor);
  if (recordId && !roleId.test(recordId)) fail(400, "Invalid role identifier");
  const list = () => sql`
    select r._id, r.name, r.description, r.permissions, r.system, r.created_at,
      count(u._id)::int as users,
      (count(u._id) filter (where u.active))::int as active_users
    from pos.roles r left join pos.users u on u.role = r._id
    group by r._id
    order by (r._id = 'ADMIN') desc, r.system desc, r.created_at, r.name`;
  const shape = (role) => ({
    ...role,
    permissions: role._id === "ADMIN" ? PERMISSION_KEYS : normalizePermissions(role.permissions),
  });
  if (request.method === "GET") return ok((await list()).map(shape));
  const [target] = recordId ? await sql`select * from pos.roles where _id = ${recordId}` : [];
  if (recordId && !target) fail(404, "Role not found");
  if (target?._id === "ADMIN") fail(409, "Admin always has full access and cannot be changed");
  if (request.method === "DELETE") {
    if (target.system) fail(409, "Built-in roles cannot be deleted");
    const [{ users }] = await sql`select count(*)::int as users from pos.users where role = ${target._id}`;
    if (users) fail(409, `Move ${users === 1 ? "the 1 person" : `all ${users} people`} with this role to another role first`);
    await sql`delete from pos.roles where _id = ${target._id}`;
    return ok(null, "Role deleted");
  }
  const input = roleSchema.parse(await body(request));
  const value = {
    // Built-in roles keep their names so everyone knows what they are.
    name: target?.system ? target.name : input.name,
    description: input.description,
    permissions: normalizePermissions(input.permissions),
  };
  try {
    if (target) {
      await sql`update pos.roles set ${sql(value)} where _id = ${target._id}`;
    } else {
      const [{ count }] = await sql`select count(*)::int as count from pos.roles`;
      if (count >= 30) fail(400, "Role limit reached (30)");
      await sql`insert into pos.roles ${sql(value)}`;
    }
  } catch (error) {
    if (error.code === "23505") fail(409, "Another role already has this name");
    throw error;
  }
  const saved = (await list()).find((role) => (target ? role._id === target._id : role.name === value.name));
  return ok(shape(saved), target ? "Role saved" : "Role created", target ? 200 : 201);
}
