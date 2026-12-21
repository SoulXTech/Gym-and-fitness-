import { NextRequest, NextResponse } from "next/server";
import { demoCreateSession, demoGetFirstTrainerId, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(["trainer", "admin"]);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      memberId?: string;
      scheduledFor?: string;
      title?: string;
      workoutNotes?: string;
    };

    if (!body.memberId || !body.scheduledFor) {
      return NextResponse.json(
        { error: "Member and scheduled date/time are required." },
        { status: 400 }
      );
    }

    const title = (body.title || "Strength & Conditioning").trim();
    const workoutNotes = (body.workoutNotes || "").trim() || null;

    if (isDemoStoreActive()) {
      const trainerId =
        auth.user.role === "admin"
          ? demoGetFirstTrainerId() ?? auth.user.id
          : auth.user.id;
      const id = demoCreateSession({
        trainerId,
        memberId: body.memberId,
        scheduledFor: body.scheduledFor,
        title,
        workoutNotes,
      });
      return NextResponse.json({ ok: true, id }, { status: 201 });
    }

    const row = await queryOne<{ id: string }>(
      `INSERT INTO training_sessions (trainer_id, member_id, scheduled_for, title, status, workout_notes)
       VALUES ($1, $2, $3, $4, 'upcoming', $5) RETURNING id`,
      [
        auth.user.id,
        body.memberId,
        body.scheduledFor,
        title,
        workoutNotes,
      ]
    );

    return NextResponse.json({ ok: true, id: row?.id }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create session" },
      { status: 400 }
    );
  }
}
