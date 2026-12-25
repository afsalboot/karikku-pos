import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";

// Postgres tables in the "pos" schema, in foreign-key-safe insert order.
export const backupCollections = ["settings", "users", "categories", "expense_categories", "products", "customers", "day_sessions", "cash_movements", "expenses", "sales", "loyalty_transactions", "advance_orders", "table_orders", "table_calls", "counter_orders"];
// Tables cleared by a workspace reset, in foreign-key-safe delete order.
export const resetCollections = ["counter_orders", "table_calls", "table_orders", "advance_orders", "loyalty_transactions", "sales", "cash_movements", "expenses", "customers", "day_sessions"];
export const BACKUP_VERSION = 2;
const magic = Buffer.from("KARIKKU1");
export function encryptBackup(snapshot, password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 128) throw new Error("Use a backup password of 12–128 characters");
  const raw = Buffer.from(JSON.stringify(snapshot));
  if (raw.length > 50 * 1024 * 1024) throw new Error("This database exceeds the 50 MB application backup limit. Use a database backup tool.");
  const salt = randomBytes(16), iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", scryptSync(password, salt, 32), iv);
  cipher.setAAD(magic);
  const encrypted = Buffer.concat([cipher.update(gzipSync(raw)), cipher.final()]);
  return Buffer.concat([magic, salt, iv, cipher.getAuthTag(), encrypted]);
}
export function decryptBackup(buffer, password) {
  if (buffer.length < 53 || !buffer.subarray(0, 8).equals(magic)) throw new Error("Invalid Karikku backup file");
  const decipher = createDecipheriv("aes-256-gcm", scryptSync(password, buffer.subarray(8, 24), 32), buffer.subarray(24, 36));
  decipher.setAAD(magic); decipher.setAuthTag(buffer.subarray(36, 52));
  const raw = gunzipSync(Buffer.concat([decipher.update(buffer.subarray(52)), decipher.final()]), { maxOutputLength: 50 * 1024 * 1024 });
  const data = JSON.parse(raw.toString());
  // Older backups do not have these tables.
  if (data.collections) { data.collections.advance_orders ??= []; data.collections.table_orders ??= []; data.collections.table_calls ??= []; data.collections.counter_orders ??= []; }
  // Version 1 archives came from the retired MongoDB store and cannot be restored here.
  if (data.format !== "karikku-pos" || Number(data.version) !== BACKUP_VERSION || !data.collections || backupCollections.some(name => !Array.isArray(data.collections[name]))) throw new Error("Unsupported or incomplete backup");
  return data;
}
