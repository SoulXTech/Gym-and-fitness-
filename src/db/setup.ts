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
import { SCHEMA_SQL } from "./schema-sql";

export async function runSchemaSetup() {
  await getPool().query(SCHEMA_SQL);
}

if (require.main === module) {
  runSchemaSetup()
    .then(async () => {
      console.log("Database schema ready.");
      await getPool().end();
    })
    .catch(async (err) => {
      console.error("Failed to setup schema:", err);
      await getPool().end();
      process.exit(1);
    });
}
