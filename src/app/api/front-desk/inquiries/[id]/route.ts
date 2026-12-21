import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { demoUpdateInquiry, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth(["admin", "front_desk"], "can_manage_trials");
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      action?: "issue_trial" | "advance_day" | "update_status";
      status?: "new" | "trial_active" | "contacted" | "converted" | "closed";
    };

    if (isDemoStoreActive()) {
      demoUpdateInquiry({ id, action: body.action, status: body.status });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "issue_trial") {
      const settings = await queryOne<{ trial_days: number }>(
        "SELECT trial_days FROM gym_settings WHERE id = 1"
      );
      const trialDays = settings?.trial_days ?? 3;
      const exp = new Date();
      exp.setDate(exp.getDate() + Math.max(1, trialDays - 1));
      const code = `TRIAL-${randomInt(1000, 9999)}`;

      await queryOne(
        `UPDATE inquiries
         SET status = 'trial_active', trial_pass_code = COALESCE(trial_pass_code, $2),
             trial_day = GREATEST(trial_day, 1), trial_expires_at = $3
         WHERE id = $1 RETURNING id`,
        [id, code, exp.toISOString().slice(0, 10)]
      );
      return NextResponse.json({ ok: true });
    }

    if (body.action === "advance_day") {
      await queryOne(
        `UPDATE inquiries SET trial_day = trial_day + 1 WHERE id = $1 RETURNING id`,
        [id]
      );
      return NextResponse.json({ ok: true });
    }

    if (body.status) {
      await queryOne(
        `UPDATE inquiries SET status = $2 WHERE id = $1 RETURNING id`,
        [id, body.status]
      );
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update inquiry" },
      { status: 400 }
    );
  }
}
