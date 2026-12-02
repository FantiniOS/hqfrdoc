import type { Metadata } from "next";
import { PartnerComissoesClient } from "@/components/PartnerComissoesClient";
import { requireAuthenticatedPageSession } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Comissões (15%) — FRdoc Parceiro",
};

export default async function PartnerComissoesPage() {
  await requireAuthenticatedPageSession();
  return <PartnerComissoesClient />;
}
