import { NextResponse } from "next/server";
import { createLivenessChallenge } from "@/lib/hardware/face/server";

export async function POST() {
  try {
    const challenge = await createLivenessChallenge();
    return NextResponse.json({ challenge });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create liveness challenge" },
      { status: 500 }
    );
  }
}
