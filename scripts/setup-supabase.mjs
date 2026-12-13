// One-time setup of a new Supabase project for Karikku POS.
//
// 1. In the Supabase dashboard: Connect > Transaction pooler, copy the URI
//    (port 6543) and fill in your database password.
// 2. Add it to .env.local as SETUP_DATABASE_URL=...
// 3. Run: npm run setup:supabase
//
// The script applies supabase/migrations (skipped if the schema already
// exists), creates or updates the least-privilege role "karikku_app", points
// DATABASE_URL in .env.local at that role, and removes SETUP_DATABASE_URL so
// the owner password does not stay on disk. Safe to run again.
import nextEnv from "@next/env";
import { randomBytes } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import postgres from "postgres";

nextEnv.loadEnvConfig(process.cwd());
const envPath = join(process.cwd(), ".env.local");
const ROLE = "karikku_app";

function fail(message) {
  console.error(`Setup stopped: ${message}`);
  process.exit(1);
}

const raw = process.env.SETUP_DATABASE_URL;
if (!raw) fail("add SETUP_DATABASE_URL to .env.local first (see the top of this file).");
let url;
try {
  url = new URL(raw);
} catch {
  fail("SETUP_DATABASE_URL is not a valid URL.");
}
if (url.password.includes("[YOUR-PASSWORD]") || !url.password)
  fail("replace [YOUR-PASSWORD] in SETUP_DATABASE_URL with your database password.");
// Pooler user names look like "postgres.<project-ref>".
const [owner, ref] = decodeURIComponent(url.username).split(".");
if (!ref || !url.hostname.endsWith("pooler.supabase.com"))
  fail("use the Transaction pooler URI (host ends in pooler.supabase.com, user postgres.<ref>).");
if (url.port !== "6543")
  console.warn(`Note: port ${url.port} is not the transaction pooler (6543); the app URL will use 6543.`);

const sql = postgres(raw, { prepare: false, max: 1, onnotice: () => {}, connect_timeout: 15 });
try {
  const [{ exists }] = await sql`select to_regclass('pos.settings') is not null as exists`;
  if (exists) console.log("Schema pos already exists; migrations skipped.");
  else {
    const dir = join(process.cwd(), "supabase", "migrations");
    const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
    await sql.begin(async (tx) => {
      for (const file of files) await tx.unsafe(await readFile(join(dir, file), "utf8"));
    });
    console.log(`Applied ${files.length} migrations.`);
  }

  // Hex only, so it is safe to inline in the DDL below.
  const password = randomBytes(24).toString("hex");
  const [{ found }] = await sql`select exists (select 1 from pg_roles where rolname = ${ROLE}) as found`;
  await sql.unsafe(
    `${found ? "alter" : "create"} role ${ROLE} with login password '${password}' noinherit nocreatedb nocreaterole`,
  );
  await sql.unsafe(`
    grant usage on schema pos to ${ROLE};
    grant select, insert, update, delete on all tables in schema pos to ${ROLE};
    grant usage, select on all sequences in schema pos to ${ROLE};
    grant execute on all functions in schema pos to ${ROLE};
    alter default privileges in schema pos grant select, insert, update, delete on tables to ${ROLE};
    alter default privileges in schema pos grant usage, select on sequences to ${ROLE};
    alter default privileges in schema pos grant execute on functions to ${ROLE};
  `);
  console.log(`Role ${ROLE} ${found ? "updated with a new password" : "created"}.`);
  await sql.end();

  const appUrl = `postgresql://${ROLE}.${ref}:${password}@${url.hostname}:6543/postgres`;
  // The pooler can take a few seconds to learn about a new role.
  let checked = false;
  for (let attempt = 1; attempt <= 6 && !checked; attempt++) {
    const app = postgres(appUrl, { prepare: false, max: 1, onnotice: () => {}, connect_timeout: 15 });
    try {
      await app`select count(*) from pos.users`;
      checked = true;
    } catch (error) {
      if (attempt === 6) fail(`the app role could not connect: ${error.message}`);
      await new Promise((r) => setTimeout(r, 5000));
    } finally {
      await app.end();
    }
  }
  console.log("App role connects and can read pos.users.");

  const lines = (await readFile(envPath, "utf8")).split(/\r?\n/);
  const kept = lines.filter((line) => !/^\s*(SETUP_DATABASE_URL|DATABASE_URL)\s*=|^# Supabase (Postgres|project)/.test(line));
  while (kept.length && kept.at(-1) === "") kept.pop();
  kept.push("", `# Supabase project ${ref} (transaction pooler, least-privilege role ${ROLE})`, `DATABASE_URL=${appUrl}`, "");
  await writeFile(envPath, kept.join("\n"));
  console.log("Updated DATABASE_URL in .env.local and removed SETUP_DATABASE_URL.");
  console.log("Next: npm run seed:admin, then restart the dev server.");
} catch (error) {
  await sql.end({ timeout: 1 }).catch(() => {});
  fail(error.message);
}
