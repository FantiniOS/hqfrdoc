import { OverviewClient } from "@/components/OverviewClient";
import { requireAdminPageSession } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  await requireAdminPageSession();
  return <OverviewClient />;
}
