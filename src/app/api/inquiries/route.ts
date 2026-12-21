import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { demoCreateInquiry, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { normalizePhone } from "@/lib/auth/password";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      name?: string;
      phone?: string;
      email?: string;
      interest?: string;
      notes?: string;
    };

    const name = (body.name || "").trim();
    const phone = normalizePhone(body.phone || "");
    const email = (body.email || "").trim() || null;
    const interest = (body.interest || "Free trial").trim();
    const notes = (body.notes || "").trim() || null;

    if (name.length < 2) {
      return NextResponse.json(
        { error: "Please enter your name (at least 2 characters)." },
        { status: 400 }
      );
    }
    if (phone.length < 8) {
      return NextResponse.json(
        { error: "Please enter a valid phone number." },
        { status: 400 }
      );
    }

    const isTrial = interest.toLowerCase().includes("trial");

    if (isDemoStoreActive()) {
      const { row, trialDays } = demoCreateInquiry({
        name,
        phone,
        email,
        interest,
        notes,
        source: "website",
        forceTrial: isTrial,
      });
      return NextResponse.json(
        {
          inquiry: {
            id: row.id,
            name: row.name,
            interest: row.interest,
            status: row.status,
            trial_pass_code: row.trialPassCode,
            trial_expires_at: row.trialExpiresAt,
          },
          trialDays,
          message: row.trialPassCode
            ? `Your ${trialDays}-day free trial pass (${row.trialPassCode}) is ready! Show it at the front desk.`
            : "Thanks! Our front desk team will call you shortly.",
        },
        { status: 201 }
      );
    }

    const settings = await queryOne<{ trial_days: number }>(
      "SELECT trial_days FROM gym_settings WHERE id = 1"
    );
    const trialDays = settings?.trial_days ?? 3;

    let trialPassCode: string | null = null;
    let trialExpiresAt: string | null = null;
    let status: "new" | "trial_active" = "new";
    let trialDay = 0;

    if (isTrial) {
      trialPassCode = `TRIAL-${randomInt(1000, 9999)}`;
      const exp = new Date();
      exp.setDate(exp.getDate() + Math.max(1, trialDays - 1));
      trialExpiresAt = exp.toISOString().slice(0, 10);
      status = "trial_active";
      trialDay = 1;
    }

    const inserted = await queryOne<{
      id: string;
      name: string;
      interest: string;
      status: string;
      trial_pass_code: string | null;
      trial_expires_at: string | null;
    }>(
      `INSERT INTO inquiries (name, phone, email, interest, source, status, trial_pass_code, trial_day, trial_expires_at, notes)
       VALUES ($1, $2, $3, $4, 'website', $5, $6, $7, $8, $9)
       RETURNING id, name, interest, status, trial_pass_code, trial_expires_at::text`,
      [
        name,
        phone,
        email,
        interest,
        status,
        trialPassCode,
        trialDay,
        trialExpiresAt,
        notes,
      ]
    );

    return NextResponse.json(
      {
        inquiry: inserted,
        trialDays,
        message: trialPassCode
          ? `Your ${trialDays}-day free trial pass (${trialPassCode}) is ready! Show it at the front desk.`
          : "Thanks! Our front desk team will call you shortly.",
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not submit inquiry" },
      { status: 500 }
    );
  }
}
