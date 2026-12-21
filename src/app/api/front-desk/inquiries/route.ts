import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { demoCreateInquiry, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { normalizePhone } from "@/lib/auth/password";
import { requireApiAuth } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(["admin", "front_desk"], "can_manage_trials");
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      name?: string;
      phone?: string;
      email?: string;
      interest?: string;
      notes?: string;
      issueTrialPass?: boolean;
    };

    const name = (body.name || "").trim();
    const phone = normalizePhone(body.phone || "");
    if (name.length < 2 || phone.length < 8) {
      return NextResponse.json(
        { error: "Name and valid phone are required." },
        { status: 400 }
      );
    }

    const issueTrial = Boolean(body.issueTrialPass);

    if (isDemoStoreActive()) {
      const { row } = demoCreateInquiry({
        name,
        phone,
        email: (body.email || "").trim() || null,
        interest: (body.interest || (issueTrial ? "Free trial" : "Walk-in")).trim(),
        notes: (body.notes || "").trim() || null,
        source: "walk_in",
        forceTrial: issueTrial,
      });
      return NextResponse.json(
        { ok: true, id: row.id, trial_pass_code: row.trialPassCode },
        { status: 201 }
      );
    }

    const settings = await queryOne<{ trial_days: number }>(
      "SELECT trial_days FROM gym_settings WHERE id = 1"
    );
    const trialDays = settings?.trial_days ?? 3;

    const passCode = issueTrial ? `TRIAL-${randomInt(1000, 9999)}` : null;
    let expiresAt: string | null = null;
    if (issueTrial) {
      const exp = new Date();
      exp.setDate(exp.getDate() + Math.max(1, trialDays - 1));
      expiresAt = exp.toISOString().slice(0, 10);
    }

    const row = await queryOne<{ id: string; trial_pass_code: string | null }>(
      `INSERT INTO inquiries (name, phone, email, interest, source, status, trial_pass_code, trial_day, trial_expires_at, notes)
       VALUES ($1, $2, $3, $4, 'walk_in', $5, $6, $7, $8, $9)
       RETURNING id, trial_pass_code`,
      [
        name,
        phone,
        (body.email || "").trim() || null,
        (body.interest || (issueTrial ? "Free trial" : "Walk-in")).trim(),
        issueTrial ? "trial_active" : "new",
        passCode,
        issueTrial ? 1 : 0,
        expiresAt,
        (body.notes || "").trim() || null,
      ]
    );

    return NextResponse.json({ ok: true, ...row }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not add walk-in" },
      { status: 400 }
    );
  }
}
