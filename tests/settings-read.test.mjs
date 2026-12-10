import test from "node:test";
import assert from "node:assert/strict";
import { startTestDatabase } from "../scripts/test-db.mjs";
import { getSettings } from "../src/services/settings.js";
import { closeDb } from "../src/lib/db.js";

test("settings reads are fresh, read-only and do not wait on checkout's row lock", async () => {
  const testDb = await startTestDatabase();
  const previousUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = testDb.url;
  const { sql } = testDb;
  try {
    const initial = await Promise.all(Array.from({ length: 4 }, () => getSettings()));
    assert.ok(initial.every(value => value._id === "shop"));
    assert.equal((await sql`select count(*) as count from pos.settings`)[0].count, 1, "Concurrent first reads create one settings record");
    await sql`update pos.settings set data = data || '{"businessName":"Latest settings"}'::jsonb where _id = 'shop'`;
    const [before] = await sql`select * from pos.settings where _id = 'shop'`;
    const fresh = await getSettings();
    assert.equal(fresh.businessName, "Latest settings", "No stale cross-request settings cache");
    const [after] = await sql`select * from pos.settings where _id = 'shop'`;
    assert.equal(after.updatedAt.getTime(), before.updatedAt.getTime(), "Reads do not write");

    // Hold checkout's settings lock in an open transaction and read concurrently.
    let release;
    const held = new Promise(resolve => { release = resolve; });
    let locked;
    const lockReady = new Promise(resolve => { locked = resolve; });
    const writer = sql.begin(async tx => {
      await tx`update pos.settings set revision = revision + 1 where _id = 'shop'`;
      locked();
      await held;
      throw new Error("rollback");
    }).catch(() => {});
    await lockReady;
    let timer;
    try {
      const value = await Promise.race([
        getSettings(),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Settings read waited on the checkout lock")), 2000); }),
      ]);
      assert.equal(value.revision, before.revision, "Reader sees committed data while checkout holds an uncommitted write");
    } finally {
      clearTimeout(timer);
      release();
      await writer;
    }
  } finally {
    await closeDb();
    await testDb.stop();
    if (previousUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = previousUrl;
  }
});
