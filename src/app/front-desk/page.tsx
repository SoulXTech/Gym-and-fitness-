import { requirePageRole } from "@/lib/auth/page-guard";
import { getFrontDeskOverview } from "@/lib/queries/front-desk";
import { FrontDeskDashboard } from "@/components/dashboards/FrontDeskDashboard";

export const dynamic = "force-dynamic";

export default async function FrontDeskPage() {
  const user = await requirePageRole(["front_desk", "admin"]);
  const overview = await getFrontDeskOverview();
  return <FrontDeskDashboard user={user} initialData={overview} />;
}
