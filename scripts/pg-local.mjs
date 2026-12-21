import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function isPortOpen(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const done = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(500);
    socket.on("connect", () => done(true));
    socket.on("timeout", () => done(false));
    socket.on("error", () => done(false));
  });
}

function removeStalePidIfDead(dataDir) {
  const pidPath = path.join(dataDir, "postmaster.pid");
  if (!fs.existsSync(pidPath)) return;
  try {
    const firstLine = fs.readFileSync(pidPath, "utf8").split(/\r?\n/)[0]?.trim();
    const pid = Number(firstLine);
    if (Number.isInteger(pid) && pid > 0) {
      try {
        process.kill(pid, 0);
        return; // process still alive
      } catch {
        // stale pid file from an ungraceful shutdown
      }
    }
    fs.unlinkSync(pidPath);
  } catch {
    // ignore
  }
}

export async function ensureLocalPostgresStarted(options = {}) {
  const dataDir = path.join(process.cwd(), ".pgdata");
  const port = Number(options.port || process.env.PG_LOCAL_PORT || 5432);
  const user = options.user || process.env.PG_LOCAL_USER || "postgres";
  const password = options.password || process.env.PG_LOCAL_PASSWORD || "postgres";
  const dbName = options.dbName || process.env.PG_LOCAL_DB || "irondesk";

  if (await isPortOpen(port, "127.0.0.1")) {
    return { startedByUs: false, stop: async () => {} };
  }

  const { default: EmbeddedPostgres } = await import("embedded-postgres");

  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user,
    password,
    port,
    persistent: true,
    autoRehydrateSymlinks: true,
    onLog: (msg) => process.stdout.write(`[pg] ${msg}\n`),
    onError: (err) => process.stderr.write(`[pg:err] ${String(err)}\n`),
  });

  const alreadyInitialised = fs.existsSync(path.join(dataDir, "PG_VERSION"));
  if (!alreadyInitialised) {
    console.log("Initialising local PostgreSQL cluster in .pgdata ...");
    await pg.initialise();
  } else {
    removeStalePidIfDead(dataDir);
  }

  console.log(`Starting local PostgreSQL on port ${port} ...`);
  await pg.start();

  const client = pg.getPgClient("postgres");
  await client.connect();
  try {
    const res = await client.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [dbName]
    );
    if (res.rowCount === 0) {
      await client.end();
      await pg.createDatabase(dbName);
      console.log(`Created database "${dbName}".`);
    } else {
      await client.end();
      console.log(`Database "${dbName}" is ready.`);
    }
  } catch (err) {
    await client.end().catch(() => {});
    throw err;
  }

  console.log(
    `PostgreSQL ready: postgresql://${user}:${password}@localhost:${port}/${dbName}`
  );

  return {
    startedByUs: true,
    stop: async () => {
      await pg.stop().catch(() => {});
    },
  };
}

const isDirectEntry =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  ensureLocalPostgresStarted()
    .then(({ startedByUs, stop }) => {
      if (!startedByUs) {
        console.log("PostgreSQL is already listening on port 5432.");
        return;
      }
      const shutdown = async () => {
        console.log("Stopping local PostgreSQL...");
        await stop();
        process.exit(0);
      };
      process.on("SIGINT", shutdown);
      process.on("SIGTERM", shutdown);
    })
    .catch((err) => {
      console.error("PostgreSQL failed:", err);
      process.exit(1);
    });
}
