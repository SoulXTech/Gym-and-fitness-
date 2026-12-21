import { NextRequest, NextResponse } from "next/server";
import { demoUpdateStaff, isDemoStoreActive } from "@/db/demo-store";
import { withTransaction } from "@/db/pool";
import { requireApiAuth, StaffPermissions } from "@/lib/auth/session";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth(["admin"], "can_manage_staff");
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      role?: "admin" | "front_desk" | "trainer";
      isActive?: boolean;
      specialty?: string;
      shiftLabel?: string;
      permissions?: Partial<StaffPermissions>;
    };

    if (isDemoStoreActive()) {
      demoUpdateStaff(id, body);
      return NextResponse.json({ ok: true });
    }

    await withTransaction(async (client) => {
      if (body.role !== undefined || body.isActive !== undefined) {
        await client.query(
          `UPDATE users
           SET role = COALESCE($2, role),
               is_active = COALESCE($3, is_active)
           WHERE id = $1`,
          [id, body.role ?? null, body.isActive ?? null]
        );
      }

      if (body.permissions || body.specialty !== undefined || body.shiftLabel !== undefined) {
        const p = body.permissions || {};
        await client.query(
          `INSERT INTO staff_permissions (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
          [id]
        );
        await client.query(
          `UPDATE staff_permissions SET
             can_register_members = COALESCE($2, can_register_members),
             can_log_payments = COALESCE($3, can_log_payments),
             can_freeze_renew = COALESCE($4, can_freeze_renew),
             can_enroll_hardware = COALESCE($5, can_enroll_hardware),
             can_manage_trials = COALESCE($6, can_manage_trials),
             can_override_access = COALESCE($7, can_override_access),
             can_manage_plans = COALESCE($8, can_manage_plans),
             can_manage_staff = COALESCE($9, can_manage_staff),
             specialty = COALESCE($10, specialty),
             shift_label = COALESCE($11, shift_label)
           WHERE user_id = $1`,
          [
            id,
            p.can_register_members ?? null,
            p.can_log_payments ?? null,
            p.can_freeze_renew ?? null,
            p.can_enroll_hardware ?? null,
            p.can_manage_trials ?? null,
            p.can_override_access ?? null,
            p.can_manage_plans ?? null,
            p.can_manage_staff ?? null,
            body.specialty ?? null,
            body.shiftLabel ?? null,
          ]
        );
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update staff" },
      { status: 400 }
    );
  }
}
