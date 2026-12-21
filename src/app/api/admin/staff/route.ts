import { NextRequest, NextResponse } from "next/server";
import { demoCreateStaff, isDemoStoreActive } from "@/db/demo-store";
import { withTransaction } from "@/db/pool";
import { hashPassword, normalizePhone } from "@/lib/auth/password";
import { requireApiAuth, StaffPermissions } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(["admin"], "can_manage_staff");
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      fullName?: string;
      email?: string;
      phone?: string;
      password?: string;
      role?: "admin" | "front_desk" | "trainer";
      specialty?: string;
      shiftLabel?: string;
      permissions?: Partial<StaffPermissions>;
    };

    const fullName = (body.fullName || "").trim();
    const phone = normalizePhone(body.phone || "");
    const email = (body.email || "").trim() || null;
    const role = body.role || "front_desk";
    const password = body.password || "irondesk123";

    if (fullName.length < 2 || phone.length < 8) {
      return NextResponse.json(
        { error: "Staff name and valid phone are required." },
        { status: 400 }
      );
    }

    if (isDemoStoreActive()) {
      const id = demoCreateStaff({
        fullName,
        email,
        phone,
        password,
        role,
        specialty: (body.specialty || "").trim() || null,
        shiftLabel: (body.shiftLabel || "").trim() || null,
        permissions: body.permissions || {},
      });
      return NextResponse.json({ ok: true, id }, { status: 201 });
    }

    const userId = await withTransaction(async (client) => {
      const res = await client.query<{ id: string }>(
        `INSERT INTO users (full_name, email, phone, password_hash, role, is_active)
         VALUES ($1, $2, $3, $4, $5, true) RETURNING id`,
        [fullName, email, phone, hashPassword(password), role]
      );
      const id = res.rows[0].id;

      const p = body.permissions || {};
      const isFD = role === "front_desk" || role === "admin";
      await client.query(
        `INSERT INTO staff_permissions (
           user_id, can_register_members, can_log_payments, can_freeze_renew,
           can_enroll_hardware, can_manage_trials, can_override_access,
           can_manage_plans, can_manage_staff, specialty, shift_label
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          id,
          p.can_register_members ?? isFD,
          p.can_log_payments ?? isFD,
          p.can_freeze_renew ?? isFD,
          p.can_enroll_hardware ?? isFD,
          p.can_manage_trials ?? isFD,
          p.can_override_access ?? (role === "admin"),
          p.can_manage_plans ?? (role === "admin"),
          p.can_manage_staff ?? (role === "admin"),
          (body.specialty || "").trim() || null,
          (body.shiftLabel || "").trim() || null,
        ]
      );
      return id;
    });

    return NextResponse.json({ ok: true, id: userId }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not add staff account" },
      { status: 400 }
    );
  }
}
