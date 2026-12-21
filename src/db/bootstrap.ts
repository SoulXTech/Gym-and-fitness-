import { getPool } from "./pool";
import { SCHEMA_SQL } from "./schema-sql";
import { insertDemoData } from "./seed-data";

const ADVISORY_LOCK_KEY = 83920144;

export async function bootstrapDatabaseIfNeeded(): Promise<void> {
  const pool = getPool();
  const tableCheck = await pool.query<{ tbl: string | null }>(
    `SELECT to_regclass('public.users') AS tbl`
  );
  if (tableCheck.rows[0]?.tbl) {
    const countCheck = await pool.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM users`
    );
    if ((countCheck.rows[0]?.cnt ?? 0) > 0) {
      return;
    }
  }

  const client = await pool.connect();
  try {
    await client.query(`SELECT pg_advisory_lock($1)`, [ADVISORY_LOCK_KEY]);
    await client.query(SCHEMA_SQL);

    const existing = await client.query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM users`
    );
    if ((existing.rows[0]?.cnt ?? 0) === 0) {
      await client.query("BEGIN");
      try {
        await insertDemoData(client);
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      }
    }
  } finally {
    await client
      .query(`SELECT pg_advisory_unlock($1)`, [ADVISORY_LOCK_KEY])
      .catch(() => {});
    client.release();
  }
}
