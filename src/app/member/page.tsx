import { requirePageRole } from "@/lib/auth/page-guard";
import { getMemberOverview } from "@/lib/queries/member";
import { MemberDashboard } from "@/components/dashboards/MemberDashboard";

export const dynamic = "force-dynamic";

export default async function MemberPage() {
  const user = await requirePageRole(["member"]);
  const overview = await getMemberOverview(user.id);
  if (!overview) {
    return (
      <main className="p-8">
        <h1>Member profile not found for {user.fullName}.</h1>
      </main>
    );
  }
  return <MemberDashboard initialData={overview} />;
}
