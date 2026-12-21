import { NextResponse } from "next/server";
import { demoGetFirstTrainerId, isDemoStoreActive } from "@/db/demo-store";
import { queryOne } from "@/db/pool";
import { requireApiAuth } from "@/lib/auth/session";
import { getTrainerOverview } from "@/lib/queries/trainer";

export async function GET() {
  const auth = await requireApiAuth(["trainer", "admin"]);
  if (auth.error) return auth.error;

  let trainerId = auth.user.id;
  if (auth.user.role === "admin") {
    const firstId = isDemoStoreActive()
      ? demoGetFirstTrainerId()
      : (
          await queryOne<{ id: string }>(
            `SELECT id FROM users WHERE role = 'trainer' AND is_active = true ORDER BY created_at ASC LIMIT 1`
          )
        )?.id;
    if (firstId) trainerId = firstId;
  }

  const data = await getTrainerOverview(trainerId);
  return NextResponse.json(data);
}
