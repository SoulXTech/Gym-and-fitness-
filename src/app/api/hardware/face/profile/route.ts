import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import {
  deleteFaceTemplate,
  enrollFaceTemplate,
  LivenessProof,
} from "@/lib/hardware/face/server";

export async function POST(req: NextRequest) {
  const auth = await requireApiAuth(["admin", "front_desk", "trainer", "member"]);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      userId?: string;
      consentGiven?: boolean;
      descriptor?: number[];
      challengeId?: string;
      livenessProof?: LivenessProof;
    };

    const targetUserId = body.userId || auth.user.id;
    const isSelf = targetUserId === auth.user.id;
    if (!isSelf && auth.user.role !== "admin" && !auth.user.permissions.can_enroll_hardware) {
      return NextResponse.json(
        { error: "Missing permission to enroll face profile for another user." },
        { status: 403 }
      );
    }

    await enrollFaceTemplate({
      userId: targetUserId,
      consentGiven: Boolean(body.consentGiven),
      descriptor: body.descriptor || [],
      challengeId: body.challengeId,
      livenessProof: body.livenessProof,
      enrolledBy: auth.user.id,
    });

    return NextResponse.json({
      ok: true,
      message: "Face profile encrypted and saved with explicit consent.",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Enrollment failed" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await requireApiAuth(["admin", "front_desk", "trainer", "member"]);
  if (auth.error) return auth.error;

  const targetUserId =
    req.nextUrl.searchParams.get("userId") || auth.user.id;
  const isSelf = targetUserId === auth.user.id;

  if (!isSelf && auth.user.role !== "admin" && !auth.user.permissions.can_enroll_hardware) {
    return NextResponse.json(
      { error: "Cannot delete another user's biometric profile." },
      { status: 403 }
    );
  }

  await deleteFaceTemplate(targetUserId, auth.user.id);
  return NextResponse.json({
    ok: true,
    message: "Encrypted face template permanently deleted.",
  });
}
