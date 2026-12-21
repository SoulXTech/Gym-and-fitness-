import { NextRequest, NextResponse } from "next/server";
import { demoFreezeMember, isDemoStoreActive } from "@/db/demo-store";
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
      action?: "freeze" | "unfreeze";
      days?: number;
    };

    const action = body.action || "freeze";
    const days = Math.min(90, Math.max(1, Number(body.days || 14)));

    if (isDemoStoreActive()) {
      demoFreezeMember({ memberId, action, days });
      return NextResponse.json({ ok: true });
    }

    await withTransaction(async (client) => {
      const res = await client.query<{
        status: string;
        expires_at: string;
        freeze_days_used: number;
      }>(
        `SELECT status, expires_at::text, freeze_days_used FROM member_profiles WHERE user_id = $1`,
        [memberId]
      );
      const mp = res.rows[0];
      if (!mp) throw new Error("Member profile not found.");

      if (action === "unfreeze") {
        await client.query(
          `UPDATE member_profiles SET status = 'active', frozen_until = NULL, updated_at = NOW() WHERE user_id = $1`,
          [memberId]
        );
        return;
      }

      const frozenUntil = new Date();
      frozenUntil.setDate(frozenUntil.getDate() + days);

      const nextExpiry = new Date(mp.expires_at + "T00:00:00");
      nextExpiry.setDate(nextExpiry.getDate() + days);

      await client.query(
        `UPDATE member_profiles
         SET status = 'frozen',
             frozen_until = $2,
             expires_at = $3,
             freeze_days_used = freeze_days_used + $4,
             updated_at = NOW()
         WHERE user_id = $1`,
        [
          memberId,
          frozenUntil.toISOString().slice(0, 10),
          nextExpiry.toISOString().slice(0, 10),
          days,
        ]
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update freeze state" },
      { status: 400 }
    );
  }
}
