// Disposable PostgreSQL cluster for isolated tests (replaces the in-memory MongoDB).
// Usage: const db = await startTestDatabase(); ... db.url ... await db.stop();
import EmbeddedPostgres from "embedded-postgres";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSql } from "../src/lib/db.js";

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

export async function applyMigrations(sql) {
  const dir = join(process.cwd(), "supabase", "migrations");
  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort())
    await sql.unsafe(await readFile(join(dir, file), "utf8"));
}

export async function startTestDatabase() {
  const databaseDir = await mkdtemp(join(tmpdir(), "karikku-pg-"));
  const port = await freePort();
  const password = "karikku-test";
  const pg = new EmbeddedPostgres({
    databaseDir,
    user: "postgres",
    password,
    port,
    persistent: false,
    // Like Supabase. Windows would otherwise pick an encoding without ₹ or Malayalam.
    initdbFlags: ["--encoding=UTF8"],
    onLog: () => {},
    onError: () => {},
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase("karikku_test");
  const url = `postgresql://postgres:${password}@127.0.0.1:${port}/karikku_test`;
  const sql = createSql(url, { max: 4 });
  await applyMigrations(sql);
  const extra = [];
  return {
    url,
    sql,
    // Another empty database on the same cluster with the schema applied.
    async createDatabase(name) {
      await pg.createDatabase(name);
      const databaseUrl = `postgresql://postgres:${password}@127.0.0.1:${port}/${name}`;
      const other = createSql(databaseUrl, { max: 2 });
      extra.push(other);
      await applyMigrations(other);
      return { url: databaseUrl, sql: other };
    },
    async stop() {
      for (const other of extra) await other.end({ timeout: 5 }).catch(() => {});
      await sql.end({ timeout: 5 }).catch(() => {});
      await pg.stop().catch(() => {});
      await rm(databaseDir, { recursive: true, force: true }).catch(() => {});
      // On Windows a Postgres child sometimes outlives its parent and keeps the
      // output pipe, and with it this process, open. The work is done: leave.
      setTimeout(() => process.exit(), 5000).unref();
    },
  };
}

// Insert fixture rows (camelCase keys) and return them; e.g. insertRows(sql, "users", [{...}]).
export async function insertRows(sql, table, rows) {
  const inserted = [];
  // One statement per row: fixtures may set different columns.
  for (const row of Array.isArray(rows) ? rows : [rows])
    inserted.push(...(await sql`insert into ${sql(`pos.${table}`)} ${sql(row)} returning *`));
  return inserted;
}
