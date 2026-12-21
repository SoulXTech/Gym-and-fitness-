import { NextRequest, NextResponse } from "next/server";
import { demoUpdateSettings, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";

export async function PATCH(req: NextRequest) {
  const auth = await requireApiAuth(["admin"]);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      gymName?: string;
      tagline?: string;
      address?: string;
      phone?: string;
      weekdayHours?: string;
      sundayHours?: string;
      trialDays?: number;
      accessRule?: "block_expired" | "warn_only" | "grace_3d";
      faceLivenessRequired?: boolean;
      faceMinConfidence?: number;
    };

    if (isDemoStoreActive()) {
      demoUpdateSettings(body);
      return NextResponse.json({ ok: true });
    }

    await queryOne(
      `UPDATE gym_settings SET
         gym_name = COALESCE($1, gym_name),
         tagline = COALESCE($2, tagline),
         address = COALESCE($3, address),
         phone = COALESCE($4, phone),
         weekday_hours = COALESCE($5, weekday_hours),
         sunday_hours = COALESCE($6, sunday_hours),
         trial_days = COALESCE($7, trial_days),
         access_rule = COALESCE($8, access_rule),
         face_liveness_required = COALESCE($9, face_liveness_required),
         face_min_confidence = COALESCE($10, face_min_confidence),
         updated_at = NOW()
       WHERE id = 1 RETURNING id`,
      [
        body.gymName?.trim() ?? null,
        body.tagline?.trim() ?? null,
        body.address?.trim() ?? null,
        body.phone?.trim() ?? null,
        body.weekdayHours?.trim() ?? null,
        body.sundayHours?.trim() ?? null,
        body.trialDays !== undefined ? Math.max(1, Number(body.trialDays)) : null,
        body.accessRule ?? null,
        body.faceLivenessRequired ?? null,
        body.faceMinConfidence !== undefined
          ? Math.min(0.99, Math.max(0.5, Number(body.faceMinConfidence)))
          : null,
      ]
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update settings" },
      { status: 400 }
    );
  }
}
