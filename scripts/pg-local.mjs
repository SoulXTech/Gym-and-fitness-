import fs from "node:fs";
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const dataDir = path.join(process.cwd(), ".pgdata");
const port = Number(process.env.PG_LOCAL_PORT || 5432);
const user = process.env.PG_LOCAL_USER || "postgres";
const password = process.env.PG_LOCAL_PASSWORD || "postgres";
const dbName = process.env.PG_LOCAL_DB || "irondesk";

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

async function main() {
  const alreadyInitialised = fs.existsSync(path.join(dataDir, "PG_VERSION"));
  if (!alreadyInitialised) {
    console.log("Initialising local PostgreSQL cluster in .pgdata ...");
    await pg.initialise();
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

  console.log(`PostgreSQL ready: postgresql://${user}:${password}@localhost:${port}/${dbName}`);

  const shutdown = async () => {
    console.log("Stopping local PostgreSQL...");
    await pg.stop().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("PostgreSQL failed:", err);
  process.exit(1);
});
