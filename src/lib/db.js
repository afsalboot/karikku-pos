import postgres from "postgres";
import { randomBytes } from "node:crypto";

// Supabase Postgres via the transaction pooler. Tables live in the private
// "pos" schema and every query names it explicitly.
const toCamel = (name) =>
  name.replace(/(?<=[a-z0-9])_([a-z0-9])/g, (_, c) => c.toUpperCase());
const fromCamel = (name) => name.replace(/([A-Z])/g, "_$1").toLowerCase();
// Mirror the previous document API: unset columns are omitted, not null.
const compact = (row) => {
  for (const key in row) if (row[key] === null) delete row[key];
  return row;
};
const number = (x) => Number(x);

export function createSql(url, options = {}) {
  return postgres(url, {
    prepare: false,
    max: Number(process.env.DATABASE_POOL_MAX) || 10,
    idle_timeout: 20,
    connect_timeout: 10,
    max_pipeline: 1,
    onnotice: () => {},
    types: {
      numeric: { to: 1700, from: [1700], serialize: String, parse: number },
      bigint: { to: 20, from: [20], serialize: String, parse: number },
    },
    transform: {
      undefined: null,
      column: { from: toCamel, to: fromCamel },
      row: { from: compact },
    },
    ...options,
  });
}

const cache = globalThis.__karikkuSql || (globalThis.__karikkuSql = { sql: null, url: null });

export function db() {
  const url = process.env.DATABASE_URL;
  if (!url)
    throw Object.assign(
      new Error("Database is not configured. Set DATABASE_URL in .env.local."),
      { status: 503 },
    );
  if (!cache.sql || cache.url !== url) {
    cache.sql = createSql(url);
    cache.url = url;
  }
  return cache.sql;
}

// Proxy so modules can `import { sql }` while the pool is created lazily.
export const sql = new Proxy(function () {}, {
  apply: (_target, _this, args) => db()(...args),
  get: (_target, key) => {
    const value = db()[key];
    return typeof value === "function" ? value.bind(db()) : value;
  },
});

export async function closeDb() {
  if (cache.sql) await cache.sql.end({ timeout: 5 });
  cache.sql = null;
  cache.url = null;
}

export const newId = () => randomBytes(12).toString("hex");

// Values for jsonb columns: the driver JSON-encodes parameters the server types as json/jsonb.
export const json = (value) => (value === undefined ? null : value);

// ILIKE pattern for a case-insensitive "contains" match.
export const contains = (value) =>
  `%${String(value).slice(0, 200).replace(/[\\%_]/g, "\\$&")}%`;

export const DB_UNAVAILABLE_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ENOTFOUND",
  "ETIMEDOUT",
  "CONNECT_TIMEOUT",
  "CONNECTION_CLOSED",
  "CONNECTION_ENDED",
  "CONNECTION_DESTROYED",
  "QUERY_TIMEOUT",
  "57P01",
  "53300",
]);

// Drop undefined keys so inserts use column defaults and updates leave fields as they are.
export const defined = (object) =>
  Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined));
