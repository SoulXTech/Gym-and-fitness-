import { NextResponse } from "next/server";
import { getPublicGymData } from "@/lib/queries/public";

export async function GET() {
  const data = await getPublicGymData();
  return NextResponse.json(data);
}
