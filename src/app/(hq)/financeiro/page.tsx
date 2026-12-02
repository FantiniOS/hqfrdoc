import { PaymentsClient } from "@/components/PaymentsClient";
import { requireAdminPageSession } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export default async function FinanceiroPage() {
  await requireAdminPageSession();
  return <PaymentsClient />;
}
