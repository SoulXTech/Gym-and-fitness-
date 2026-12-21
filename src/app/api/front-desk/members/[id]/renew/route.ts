import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { demoRenewMember, isDemoStoreActive } from "@/db/demo-store";
import { withTransaction } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth(["admin", "front_desk"], "can_freeze_renew");
  if (auth.error) return auth.error;

  try {
    const { id: memberId } = await context.params;
    const body = (await req.json()) as {
      planId?: number;
      method?: "UPI" | "Cash" | "Card";
      recordPayment?: boolean;
    };

    if (isDemoStoreActive()) {
      const demoRes = demoRenewMember({
        memberId,
        planId: body.planId,
        method: body.method,
        recordPayment: body.recordPayment,
      });
      return NextResponse.json({ ok: true, ...demoRes });
    }

    const result = await withTransaction(async (client) => {
      const mpRes = await client.query<{ plan_id: number | null; expires_at: string }>(
        `SELECT plan_id, expires_at::text FROM member_profiles WHERE user_id = $1`,
        [memberId]
      );
      const mp = mpRes.rows[0];
      if (!mp) throw new Error("Member profile not found.");

      const planId = body.planId ?? mp.plan_id;
      const planRes = await client.query<{
        id: number;
        name: string;
        price_inr: number;
        duration_days: number;
        pt_sessions_included: number;
      }>(
        `SELECT id, name, price_inr, duration_days, pt_sessions_included FROM plans WHERE id = $1`,
        [planId]
      );
      const plan = planRes.rows[0];
      if (!plan) throw new Error("Plan not found.");

      const baseDate =
        mp.expires_at > new Date().toISOString().slice(0, 10)
          ? new Date(mp.expires_at + "T00:00:00")
          : new Date();
      baseDate.setDate(baseDate.getDate() + plan.duration_days);
      const newExpiry = baseDate.toISOString().slice(0, 10);

      await client.query(
        `UPDATE member_profiles
         SET plan_id = $2, status = 'active', expires_at = $3, frozen_until = NULL,
             pt_sessions_total = pt_sessions_total + $4, updated_at = NOW()
         WHERE user_id = $1`,
        [memberId, plan.id, newExpiry, plan.pt_sessions_included]
      );

      if (body.recordPayment !== false) {
        await client.query(
          `UPDATE payments SET status = 'paid', paid_at = NOW(), method = $2
           WHERE member_id = $1 AND status = 'due'`,
          [memberId, body.method || "UPI"]
        );

        const receiptNum = `RCP-${new Date().getFullYear()}-${randomInt(1000, 9999)}`;
        await client.query(
          `INSERT INTO payments (receipt_number, member_id, plan_id, amount_inr, method, status, paid_at, notes, recorded_by)
           VALUES ($1, $2, $3, $4, $5, 'paid', NOW(), $6, $7)`,
          [
            receiptNum,
            memberId,
            plan.id,
            plan.price_inr,
            body.method || "UPI",
            `${plan.name} renewal`,
            auth.user.id,
          ]
        );
      }

      await client.query(
        `UPDATE access_alerts
         SET is_resolved = true, resolved_by = $2, resolved_at = NOW()
         WHERE user_id = $1 AND is_resolved = false`,
        [memberId, auth.user.id]
      );

      return { newExpiry, planName: plan.name };
    });

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not renew membership" },
      { status: 400 }
    );
  }
}
