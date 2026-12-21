import { NextResponse } from "next/server";
import { hasDatabaseUrl, queryOne } from "@/db/pool";
import { isDemoStoreActive } from "@/db/demo-store";

export async function GET() {
  if (isDemoStoreActive()) {
    return NextResponse.json({
      ok: true,
      configured: hasDatabaseUrl(),
      mode: "demo",
      database: "in-memory-demo",
    });
  }

  try {
    const row = await queryOne<{ ok: number }>("SELECT 1 AS ok");
    return NextResponse.json({
      ok: row?.ok === 1,
      configured: true,
      mode: "postgresql",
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
