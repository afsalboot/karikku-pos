import nextEnv from "@next/env";
import bcrypt from "bcryptjs";
import { sql, closeDb } from "../src/lib/db.js";
import { getSettings } from "../src/services/settings.js";
import { passwordSchema } from "../src/lib/validation.js";
nextEnv.loadEnvConfig(process.cwd());
try {
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!passwordSchema.safeParse(password).success)
    throw new Error("Set SEED_ADMIN_PASSWORD to 8–12 characters");
  await getSettings();
  const username = (process.env.SEED_ADMIN_USERNAME || "admin").toLowerCase();
  if (!/^[a-z0-9._-]{1,60}$/.test(username))
    throw new Error("Invalid seed username");
  const [existing] = await sql`select 1 from pos.users where username = ${username}`;
  if (existing)
    console.log("Admin username already exists; password was not changed.");
  else {
    await sql`insert into pos.users ${sql({
      name: "Administrator",
      username,
      role: "ADMIN",
      active: true,
      passwordHash: await bcrypt.hash(password, 12),
    })}`;
    console.log("Administrator created.");
  }
  if (process.argv.includes("--demo")) {
    for (const [name, productNames] of [
      ["Fresh Juice", ["Mango Juice", "Lime Juice", "Orange Juice"]],
      ["Milk Shake", ["Avocado Shake", "Chocolate Shake"]],
      ["Falooda", ["Falooda"]],
      ["Mojito", []],
      ["Snacks", []],
      ["Ice Cream", []],
    ]) {
      const [category] = await sql`
        insert into pos.categories (name, normalized_name, active) values (${name}, ${name.toLowerCase()}, true)
        on conflict (normalized_name) do update set normalized_name = excluded.normalized_name
        returning _id`;
      for (const productName of productNames)
        await sql`
          insert into pos.products (name, category_id, base_price, active, variants_enabled, addons_enabled)
          select ${productName}, ${category._id}, 80, true, false, false
          where not exists (select 1 from pos.products where name = ${productName} and category_id = ${category._id})`;
    }
    console.log("Optional sample menu created.");
  }
} catch (error) {
  console.error(
    error.status
      ? error.message
      : error.severity
        ? "Database operation failed; check the configured database."
        : error.message,
  );
  process.exitCode = 1;
} finally {
  await closeDb();
}
