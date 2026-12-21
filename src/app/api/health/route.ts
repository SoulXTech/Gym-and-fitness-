import { NextResponse } from "next/server";
import { queryOne } from "@/db/pool";

export async function GET() {
  try {
    const row = await queryOne<{ ok: number }>("SELECT 1 AS ok");
    return NextResponse.json({ ok: row?.ok === 1, database: "postgresql" });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "DB error" },
      { status: 500 }
    );
  }
}
