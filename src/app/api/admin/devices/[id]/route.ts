import { NextRequest, NextResponse } from "next/server";
import { demoUpdateDevice, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth(["admin"]);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const body = (await req.json()) as { isActive?: boolean };

  if (isDemoStoreActive()) {
    demoUpdateDevice(id, body.isActive);
    return NextResponse.json({ ok: true });
  }

  await queryOne(
    `UPDATE hardware_devices SET is_active = COALESCE($2, is_active) WHERE id = $1 RETURNING id`,
    [id, body.isActive ?? null]
  );

  return NextResponse.json({ ok: true });
}
