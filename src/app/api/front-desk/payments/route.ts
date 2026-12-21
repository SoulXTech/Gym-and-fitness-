import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { demoRecordPayment, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(["admin", "front_desk"], "can_log_payments");
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      paymentId?: string;
      memberId?: string;
      planId?: number | null;
      amountInr?: number;
      method?: "UPI" | "Cash" | "Card";
      status?: "paid" | "due";
      notes?: string;
    };

    if (body.paymentId) {
      if (isDemoStoreActive()) {
        demoRecordPayment({ paymentId: body.paymentId, method: body.method });
        return NextResponse.json({ ok: true });
      }
      await queryOne(
        `UPDATE payments
         SET status = 'paid', paid_at = NOW(), method = COALESCE($2, method), recorded_by = $3
         WHERE id = $1 RETURNING id`,
        [body.paymentId, body.method || null, auth.user.id]
      );
      return NextResponse.json({ ok: true });
    }

    if (!body.memberId || !body.amountInr || Number(body.amountInr) <= 0) {
      return NextResponse.json(
        { error: "Member and positive amount are required." },
        { status: 400 }
      );
    }

    if (isDemoStoreActive()) {
      const outcome = demoRecordPayment({
        memberId: body.memberId,
        planId: body.planId,
        amountInr: body.amountInr,
        method: body.method,
        status: body.status,
        notes: body.notes,
      });
      return NextResponse.json(
        { ok: true, id: outcome.updated ? undefined : outcome.id, receiptNumber: outcome.updated ? undefined : outcome.receiptNumber },
        { status: 201 }
      );
    }

    const status = body.status === "due" ? "due" : "paid";
    const prefix = status === "paid" ? "RCP" : "DUE";
    const receiptNumber = `${prefix}-${new Date().getFullYear()}-${randomInt(1000, 9999)}`;

    const row = await queryOne<{ id: string }>(
      `INSERT INTO payments (receipt_number, member_id, plan_id, amount_inr, method, status, paid_at, due_date, notes, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        receiptNumber,
        body.memberId,
        body.planId || null,
        Math.round(Number(body.amountInr)),
        body.method || "UPI",
        status,
        status === "paid" ? new Date().toISOString() : null,
        status === "due" ? new Date().toISOString().slice(0, 10) : null,
        (body.notes || "Desk payment").trim(),
        auth.user.id,
      ]
    );

    return NextResponse.json({ ok: true, id: row?.id, receiptNumber }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not log payment" },
      { status: 400 }
    );
  }
}
