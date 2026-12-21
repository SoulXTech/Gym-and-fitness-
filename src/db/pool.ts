import { Pool, PoolClient, QueryResultRow } from "pg";

declare global {
  var __ironDeskPgPool: Pool | undefined;
  var __ironDeskDbReadyPromise: Promise<void> | undefined;
}

export function resolveDatabaseUrl(): string | null {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    null
  );
}

export function hasDatabaseUrl(): boolean {
  return Boolean(resolveDatabaseUrl());
}

function getDatabaseUrl(): string {
  const url = resolveDatabaseUrl();
  if (!url) {
    throw new Error(
      "DATABASE_URL is not set. Add DATABASE_URL (or POSTGRES_URL) in your environment variables."
    );
  }
  return url;
}

function shouldUseSsl(connectionString: string): boolean {
  if (connectionString.includes("sslmode=disable")) return false;
  if (connectionString.includes("sslmode=require")) return true;
  try {
    const parsed = new URL(connectionString);
    const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
    return !localHosts.has(parsed.hostname);
  } catch {
    return false;
  }
}

export function getPool(): Pool {
  if (!globalThis.__ironDeskPgPool) {
    const connectionString = getDatabaseUrl();
    const useSsl = shouldUseSsl(connectionString);
    globalThis.__ironDeskPgPool = new Pool({
      connectionString,
      max: process.env.VERCEL ? 5 : 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    });
  }
  return globalThis.__ironDeskPgPool;
}

export async function ensureInitialized(): Promise<void> {
  if (!globalThis.__ironDeskDbReadyPromise) {
    globalThis.__ironDeskDbReadyPromise = import("./bootstrap")
      .then(({ bootstrapDatabaseIfNeeded }) => bootstrapDatabaseIfNeeded())
      .catch((err) => {
        globalThis.__ironDeskDbReadyPromise = undefined;
        throw err;
      });
  }
  await globalThis.__ironDeskDbReadyPromise;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<T[]> {
  await ensureInitialized();
  const result = await getPool().query<T>(text, params);
  return result.rows;
}

export async function queryOne<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  await ensureInitialized();
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
