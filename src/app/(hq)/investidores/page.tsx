import type { Metadata } from "next";
import { InvestorsAdminClient } from "@/components/InvestorsAdminClient";
import { requireAdminPageSession } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Investidores — FRdoc HQ",
};

export default async function InvestidoresAdminPage() {
  await requireAdminPageSession();
  return <InvestorsAdminClient />;
}
