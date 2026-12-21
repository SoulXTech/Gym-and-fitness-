import { NextRequest, NextResponse } from "next/server";
import { demoUpdatePlan, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth(["admin"], "can_manage_plans");
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      name?: string;
      priceInr?: number;
      billingLabel?: string;
      durationDays?: number;
      ptSessionsIncluded?: number;
      freezeDaysAllowed?: number;
      features?: string[];
      cardTheme?: "white" | "tangerine" | "violet";
      isActive?: boolean;
    };

    if (isDemoStoreActive()) {
      demoUpdatePlan(Number(id), body);
      return NextResponse.json({ ok: true });
    }

    await queryOne(
      `UPDATE plans SET
         name = COALESCE($2, name),
         price_inr = COALESCE($3, price_inr),
         billing_label = COALESCE($4, billing_label),
         duration_days = COALESCE($5, duration_days),
         pt_sessions_included = COALESCE($6, pt_sessions_included),
         freeze_days_allowed = COALESCE($7, freeze_days_allowed),
         features = COALESCE($8, features),
         card_theme = COALESCE($9, card_theme),
         is_active = COALESCE($10, is_active)
       WHERE id = $1 RETURNING id`,
      [
        Number(id),
        body.name?.trim() ?? null,
        body.priceInr !== undefined ? Math.max(0, Number(body.priceInr)) : null,
        body.billingLabel?.trim() ?? null,
        body.durationDays !== undefined ? Math.max(1, Number(body.durationDays)) : null,
        body.ptSessionsIncluded !== undefined ? Math.max(0, Number(body.ptSessionsIncluded)) : null,
        body.freezeDaysAllowed !== undefined ? Math.max(0, Number(body.freezeDaysAllowed)) : null,
        body.features ?? null,
        body.cardTheme ?? null,
        body.isActive ?? null,
      ]
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update plan" },
      { status: 400 }
    );
  }
}
