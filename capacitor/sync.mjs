// Prepares the Android project: records the shop address for the offline
// page, then copies web assets, config and plugins into android/.
//   CAP_SERVER_URL=https://pos.example.com npm run app:sync
import { writeFileSync } from "node:fs";
import { execSync } from "node:child_process";

const url = process.env.CAP_SERVER_URL || "http://localhost:3000";
new URL(url); // Fail early on a malformed address.
writeFileSync(
  new URL("./www/server.js", import.meta.url),
  `window.KARIKKU_SERVER_URL = ${JSON.stringify(url)};\n`,
);
console.log(`App will load ${url}`);
execSync("npx cap sync android", { stdio: "inherit", env: process.env });
