import { NextResponse } from "next/server";
import { hasDatabaseUrl, queryOne } from "@/db/pool";

export async function GET() {
  if (!hasDatabaseUrl()) {
    return NextResponse.json(
      {
        ok: false,
        configured: false,
        error: "DATABASE_URL (or POSTGRES_URL) is not set in environment variables.",
      },
      { status: 503 }
    );
  }

  try {
    const row = await queryOne<{ ok: number }>("SELECT 1 AS ok");
    return NextResponse.json({
      ok: row?.ok === 1,
      configured: true,
      database: "postgresql",
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        configured: true,
        error: err instanceof Error ? err.message : "Database connection failed",
      },
      { status: 503 }
    );
  }
}
