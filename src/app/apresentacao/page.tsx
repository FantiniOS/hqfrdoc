import type { Metadata } from "next";
import { PresentationHubClient } from "@/components/PresentationHubClient";
import { getPublicInstitutionalPresentation } from "@/lib/presentation-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "FRdoc — Apresentação Oficial",
  description:
    "Teste ao vivo a triagem WhatsApp do FRdoc Plus e conheça o prontuário FRdoc Plataforma.",
  robots: { index: false, follow: false },
};

export default async function InstitutionalPresentationPage() {
  const presentation = await getPublicInstitutionalPresentation();
  return <PresentationHubClient presentation={presentation} />;
}
