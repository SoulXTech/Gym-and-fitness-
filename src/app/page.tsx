import { getPublicGymData } from "@/lib/queries/public";
import { LandingPageClient } from "@/components/LandingPageClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { settings, plans } = await getPublicGymData();
  return <LandingPageClient settings={settings} plans={plans} />;
}
