import { NextRequest, NextResponse } from "next/server";
import { demoCreatePlan, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(["admin"], "can_manage_plans");
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      name?: string;
      priceInr?: number;
      billingLabel?: string;
      durationDays?: number;
      ptSessionsIncluded?: number;
      freezeDaysAllowed?: number;
      features?: string[];
      cardTheme?: "white" | "tangerine" | "violet";
    };

    const name = (body.name || "").trim();
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!name || !slug) {
      return NextResponse.json({ error: "Plan name is required." }, { status: 400 });
    }

    if (isDemoStoreActive()) {
      const id = demoCreatePlan({
        name,
        slug,
        priceInr: Math.max(0, Number(body.priceInr || 0)),
        billingLabel: (body.billingLabel || "per cycle").trim(),
        durationDays: Math.max(1, Number(body.durationDays || 30)),
        ptSessionsIncluded: Math.max(0, Number(body.ptSessionsIncluded || 0)),
        freezeDaysAllowed: Math.max(0, Number(body.freezeDaysAllowed || 0)),
        features: body.features?.length ? body.features : ["Full floor access"],
        cardTheme: body.cardTheme || "white",
      });
      return NextResponse.json({ ok: true, id }, { status: 201 });
    }

    const row = await queryOne<{ id: number }>(
      `INSERT INTO plans (slug, name, price_inr, billing_label, duration_days, pt_sessions_included, freeze_days_allowed, features, card_theme, is_active, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, 10)
       RETURNING id`,
      [
        `${slug}-${Date.now().toString().slice(-4)}`,
        name,
        Math.max(0, Number(body.priceInr || 0)),
        (body.billingLabel || "per cycle").trim(),
        Math.max(1, Number(body.durationDays || 30)),
        Math.max(0, Number(body.ptSessionsIncluded || 0)),
        Math.max(0, Number(body.freezeDaysAllowed || 0)),
        body.features?.length ? body.features : ["Full floor access"],
        body.cardTheme || "white",
      ]
    );

    return NextResponse.json({ ok: true, id: row?.id }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not create plan" },
      { status: 400 }
    );
  }
}
