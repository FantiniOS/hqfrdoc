import { SettingsClient } from "@/components/SettingsClient";
import { requireAdminPageSession } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await requireAdminPageSession();
  return <SettingsClient />;
}
