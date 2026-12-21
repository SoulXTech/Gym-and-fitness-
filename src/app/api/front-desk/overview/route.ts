import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { getFrontDeskOverview } from "@/lib/queries/front-desk";

export async function GET() {
  const auth = await requireApiAuth(["admin", "front_desk"]);
  if (auth.error) return auth.error;

  const data = await getFrontDeskOverview();
  return NextResponse.json(data);
}
