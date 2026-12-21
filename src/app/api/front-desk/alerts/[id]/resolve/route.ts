import { NextRequest, NextResponse } from "next/server";
import { demoResolveAlert, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth(["admin", "front_desk"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  if (isDemoStoreActive()) {
    demoResolveAlert(id);
    return NextResponse.json({ ok: true });
  }

  await queryOne(
    `UPDATE access_alerts
     SET is_resolved = true, resolved_by = $2, resolved_at = NOW()
     WHERE id = $1 RETURNING id`,
    [id, auth.user.id]
  );

  return NextResponse.json({ ok: true });
}
