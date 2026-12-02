import type { Metadata } from "next";
import { PartnerIndicacoesClient } from "@/components/PartnerIndicacoesClient";
import { requireAuthenticatedPageSession } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Minhas Indicações — FRdoc Parceiro",
};

export default async function PartnerIndicacoesPage() {
  const session = await requireAuthenticatedPageSession();
  return <PartnerIndicacoesClient partnerName={session.name} />;
}
