import { ClinicsClient } from "@/components/ClinicsClient";
import { requireAdminPageSession } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export default async function ClinicsPage() {
  await requireAdminPageSession();
  return <ClinicsClient />;
}
