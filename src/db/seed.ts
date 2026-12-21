import fs from "node:fs";
import path from "node:path";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnvLocal();

import { getPool } from "./pool";
import { bootstrapDatabaseIfNeeded } from "./bootstrap";

export async function seedDatabase() {
  await bootstrapDatabaseIfNeeded();
  console.log("Seeded IronDesk Gym demo database successfully.");
}

if (require.main === module) {
  seedDatabase()
    .then(async () => {
      await getPool().end();
    })
    .catch(async (err) => {
      console.error("Failed to seed database:", err);
      await getPool().end();
      process.exit(1);
    });
}
