import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { getAdminOverview } from "@/lib/queries/admin";

export async function GET() {
  const auth = await requireApiAuth(["admin"]);
  if (auth.error) return auth.error;

  const data = await getAdminOverview();
  return NextResponse.json(data);
}
