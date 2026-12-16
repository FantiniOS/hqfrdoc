import type { Metadata } from "next";
import { PresentationTelaoClient } from "@/components/PresentationTelaoClient";
import { getPresentationHubPath } from "@/lib/presentation";
import {
  generatePresentationQrSvg,
  getPublicInstitutionalPresentation,
  resolvePublicPresentationOrigin,
} from "@/lib/presentation-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Telão QR Code — FRdoc Apresentação Oficial",
  robots: { index: false, follow: false },
};

export default async function InstitutionalTelaoPage() {
  const [presentation, initialOrigin] = await Promise.all([
    getPublicInstitutionalPresentation(),
    resolvePublicPresentationOrigin(),
  ]);

  const hubPath = getPresentationHubPath(null);
  const initialTargetUrl = initialOrigin
    ? `${initialOrigin}${hubPath}`
    : `https://hq.frdoc.com.br${hubPath}`;
  const initialQrSvg = await generatePresentationQrSvg(initialTargetUrl);

  return (
    <PresentationTelaoClient
      presentation={presentation}
      initialOrigin={initialOrigin}
      initialQrSvg={initialQrSvg}
    />
  );
}
