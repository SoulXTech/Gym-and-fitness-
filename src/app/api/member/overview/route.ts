import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { getMemberOverview } from "@/lib/queries/member";

export async function GET() {
  const auth = await requireApiAuth(["member"]);
  if (auth.error) return auth.error;

  const data = await getMemberOverview(auth.user.id);
  if (!data) {
    return NextResponse.json({ error: "Member profile not found" }, { status: 404 });
  }
  return NextResponse.json(data);
}
