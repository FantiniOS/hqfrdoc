import { InfrastructureClient } from "@/components/InfrastructureClient";
import { requireAdminPageSession } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export default async function InfrastructurePage() {
  await requireAdminPageSession();
  return <InfrastructureClient />;
}
