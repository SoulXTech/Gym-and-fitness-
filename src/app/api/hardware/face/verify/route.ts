import { NextRequest, NextResponse } from "next/server";
import { attachSessionCookie, roleHomePath } from "@/lib/auth/session";
import { recordAttendanceEvent } from "@/lib/hardware/access";
import { LivenessProof, matchFaceDescriptor } from "@/lib/hardware/face/server";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      descriptor?: number[];
      challengeId?: string;
      livenessProof?: LivenessProof;
      mode?: "login" | "clock" | "login_and_clock";
      direction?: "in" | "out" | "auto";
    };

    const mode = body.mode || "login";
    const match = await matchFaceDescriptor({
      descriptor: body.descriptor || [],
      challengeId: body.challengeId,
      livenessProof: body.livenessProof,
    });

    if (!match.matched) {
      return NextResponse.json(
        { ok: false, error: match.error, bestScore: match.bestScore },
        { status: 401 }
      );
    }

    if (mode === "clock") {
      const attendance = await recordAttendanceEvent({
        userId: match.userId,
        method: "face",
        requestedDirection: body.direction || "auto",
      });
      return NextResponse.json(
        {
          ok: attendance.allowed,
          confidence: match.confidence,
          attendance,
          user: {
            id: match.userId,
            fullName: match.fullName,
            role: match.role,
          },
        },
        { status: attendance.allowed ? 200 : 403 }
      );
    }

    let attendance = null;
    if (mode === "login_and_clock") {
      attendance = await recordAttendanceEvent({
        userId: match.userId,
        method: "face",
        requestedDirection: body.direction || "in",
      });
    }

    const res = NextResponse.json({
      ok: true,
      confidence: match.confidence,
      attendance,
      user: {
        id: match.userId,
        fullName: match.fullName,
        role: match.role,
      },
      redirectTo: roleHomePath(match.role),
    });
    return attachSessionCookie(res, match.userId, match.role);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Face verification error" },
      { status: 500 }
    );
  }
}
