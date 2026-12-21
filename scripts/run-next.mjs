import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { ensureLocalPostgresStarted } from "./pg-local.mjs";

function ensureEnvFile() {
  const envPath = path.join(process.cwd(), ".env");
  const examplePath = path.join(process.cwd(), ".env.example");
  if (!fs.existsSync(envPath) && fs.existsSync(examplePath)) {
    fs.copyFileSync(examplePath, envPath);
    console.log("Created .env from .env.example");
  }
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

function shouldStartEmbeddedPg(databaseUrl) {
  if (!databaseUrl) return true;
  try {
    const parsed = new URL(databaseUrl);
    return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname === "::1";
  } catch {
    return false;
  }
}

async function main() {
  ensureEnvFile();

  const mode = process.argv[2] === "start" ? "start" : "dev";
  const extraArgs = process.argv.slice(3);

  let pgHandle = { startedByUs: false, stop: async () => {} };
  const dbUrl = process.env.DATABASE_URL;

  if (shouldStartEmbeddedPg(dbUrl)) {
    try {
      const parsed = dbUrl ? new URL(dbUrl) : null;
      const port = parsed?.port ? Number(parsed.port) : 5432;
      const dbName = parsed?.pathname?.replace(/^\//, "") || "irondesk";
      const user = parsed?.username || "postgres";
      const password = parsed?.password || "postgres";
      pgHandle = await ensureLocalPostgresStarted({ port, dbName, user, password });
    } catch (err) {
      console.warn(
        "Note: Could not auto-start embedded PostgreSQL:",
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  // Ensure schema and demo seed are applied (idempotent)
  const tsxBin = path.join(
    process.cwd(),
    "node_modules",
    "tsx",
    "dist",
    "cli.mjs"
  );
  if (fs.existsSync(tsxBin)) {
    const seedRun = spawnSync(process.execPath, [tsxBin, "src/db/seed.ts"], {
      stdio: "inherit",
    });
    if (seedRun.status !== 0) {
      await pgHandle.stop();
      process.exit(seedRun.status ?? 1);
    }
  }

  const nextBin = path.join(
    process.cwd(),
    "node_modules",
    "next",
    "dist",
    "bin",
    "next"
  );
  const nextArgs =
    mode === "dev"
      ? [nextBin, "dev", "--webpack", ...extraArgs]
      : [nextBin, "start", ...extraArgs];

  const child = spawn(process.execPath, nextArgs, { stdio: "inherit" });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    child.kill(signal || "SIGTERM");
    await pgHandle.stop();
    process.exit(0);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  child.on("exit", async (code) => {
    if (!shuttingDown) {
      await pgHandle.stop();
      process.exit(code ?? 0);
    }
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
