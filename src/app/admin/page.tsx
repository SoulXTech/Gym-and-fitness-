import { requirePageRole } from "@/lib/auth/page-guard";
import { getAdminOverview } from "@/lib/queries/admin";
import { AdminDashboard } from "@/components/dashboards/AdminDashboard";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await requirePageRole(["admin"]);
  const overview = await getAdminOverview();
  return <AdminDashboard user={user} initialData={overview} />;
}
