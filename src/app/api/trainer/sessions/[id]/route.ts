import { NextRequest, NextResponse } from "next/server";
import { demoUpdateSession, isDemoStoreActive } from "@/db/demo-store";
import { withTransaction } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiAuth(["trainer", "admin"]);
  if (auth.error) return auth.error;

  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      status?: "upcoming" | "done" | "missed" | "cancelled";
      workoutNotes?: string;
    };

    if (isDemoStoreActive()) {
      demoUpdateSession({
        id,
        actorId: auth.user.id,
        actorRole: auth.user.role,
        status: body.status,
        workoutNotes: body.workoutNotes,
      });
      return NextResponse.json({ ok: true });
    }

    await withTransaction(async (client) => {
      const existing = await client.query<{
        id: string;
        trainer_id: string;
        member_id: string;
        status: string;
      }>(
        `SELECT id, trainer_id, member_id, status FROM training_sessions WHERE id = $1`,
        [id]
      );
      const row = existing.rows[0];
      if (!row) throw new Error("Training session not found.");

      if (auth.user.role === "trainer" && row.trainer_id !== auth.user.id) {
        throw new Error("Cannot edit another trainer's session.");
      }

      const nextStatus = body.status || row.status;
      await client.query(
        `UPDATE training_sessions
         SET status = $2, workout_notes = COALESCE($3, workout_notes)
         WHERE id = $1`,
        [id, nextStatus, body.workoutNotes ?? null]
      );

      if (row.status !== "done" && nextStatus === "done") {
        await client.query(
          `UPDATE member_profiles
           SET pt_sessions_used = LEAST(pt_sessions_total, pt_sessions_used + 1),
               updated_at = NOW()
           WHERE user_id = $1`,
          [row.member_id]
        );
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update session" },
      { status: 400 }
    );
  }
}
