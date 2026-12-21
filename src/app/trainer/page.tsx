import { queryOne } from "@/db/pool";
import { requirePageRole } from "@/lib/auth/page-guard";
import { getTrainerOverview } from "@/lib/queries/trainer";
import { TrainerDashboard } from "@/components/dashboards/TrainerDashboard";

export const dynamic = "force-dynamic";

export default async function TrainerPage() {
  const user = await requirePageRole(["trainer", "admin"]);
  let trainerId = user.id;
  if (user.role === "admin") {
    const first = await queryOne<{ id: string }>(
      `SELECT id FROM users WHERE role = 'trainer' AND is_active = true ORDER BY created_at ASC LIMIT 1`
    );
    if (first) trainerId = first.id;
  }
  const overview = await getTrainerOverview(trainerId);
  return <TrainerDashboard initialData={overview} />;
}
