// Usage: set BACKUP_PASSWORD (and RESTORE_DATABASE_URL for --apply) in the shell.
// node scripts/restore-backup.mjs path/to/file.kbackup [--apply]
// Inspection is the default. Apply only restores into a database whose "pos" tables are EMPTY.
// RESTORE_DATABASE_URL must be a role that may insert into the pos schema (e.g. the app role).
import { readFile } from "node:fs/promises";
import { createSql } from "../src/lib/db.js";
import { decryptBackup, backupCollections } from "../src/lib/backup-archive.js";

let sql;
try {
  const path = process.argv[2];
  if (!path || !process.env.BACKUP_PASSWORD) throw new Error("Provide a .kbackup file and BACKUP_PASSWORD. No database changes have been made.");
  const data = decryptBackup(await readFile(path), process.env.BACKUP_PASSWORD);
  console.log("Verified encrypted Karikku backup:", data.createdAt);
  console.table(Object.fromEntries(backupCollections.map(name => [name, data.collections[name].length])));
  if (process.argv.includes("--apply")) {
    if (!process.env.RESTORE_DATABASE_URL) throw new Error("Set RESTORE_DATABASE_URL explicitly for the target database");
    sql = createSql(process.env.RESTORE_DATABASE_URL, { max: 1 });
    await sql.begin(async tx => {
      for (const name of backupCollections) {
        const [{ count }] = await tx`select count(*) as count from ${tx(`pos.${name}`)}`;
        if (count) throw new Error("Restore target must be empty. Existing databases are never overwritten.");
      }
      for (const name of backupCollections) {
        const rows = data.collections[name];
        if (rows.length)
          await tx`insert into ${tx(`pos.${name}`)} select * from jsonb_populate_recordset(null::${tx(`pos.${name}`)}, ${rows}::jsonb)`;
      }
      await tx`update pos.users set token_version = token_version + 1, login_failures = 0, locked_until = null`;
    });
    console.log("Restore completed. Configure the application to use this database and sign in. Reconnect Google Drive if needed.");
  } else console.log("Inspection only. Use --apply with an empty target database to restore.");
} catch (error) { console.error("Backup operation failed:", error.message); process.exitCode = 1; }
finally { await sql?.end({ timeout: 5 }); }
