import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { recordAttendanceEvent } from "@/lib/hardware/access";

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(["admin", "front_desk"]);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      userId?: string;
      direction?: "in" | "out" | "auto";
      overrideAccess?: boolean;
    };

    if (!body.userId) {
      return NextResponse.json({ error: "Member is required." }, { status: 400 });
    }

    if (body.overrideAccess && !auth.user.permissions.can_override_access) {
      return NextResponse.json(
        { error: "You do not have permission to override expired-plan entry blocks." },
        { status: 403 }
      );
    }

    const result = await recordAttendanceEvent({
      userId: body.userId,
      method: "desk",
      requestedDirection: body.direction || "auto",
      overrideAccess: Boolean(body.overrideAccess),
    });

    return NextResponse.json(
      { ok: result.allowed, attendance: result },
      { status: result.allowed ? 200 : 403 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Check-in failed" },
      { status: 400 }
    );
  }
}
