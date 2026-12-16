import type { Metadata } from "next";
import { PresentationTelaoClient } from "@/components/PresentationTelaoClient";
import { PresentationUnavailable } from "@/components/PresentationUnavailable";
import { getPresentationHubPath } from "@/lib/presentation";
import {
  generatePresentationQrSvg,
  getPublicEnvironmentPresentationBySlug,
  resolvePublicPresentationOrigin,
} from "@/lib/presentation-server";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const result = await getPublicEnvironmentPresentationBySlug(slug);

  if (!result.available) {
    return {
      title: "Telão indisponível — FRdoc",
      robots: { index: false, follow: false },
    };
  }

  return {
    title: `Telão QR Code · ${result.presentation.nome} — FRdoc`,
    robots: { index: false, follow: false },
  };
}

export default async function EnvironmentTelaoPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [result, initialOrigin] = await Promise.all([
    getPublicEnvironmentPresentationBySlug(slug),
    resolvePublicPresentationOrigin(),
  ]);

  if (!result.available) {
    return <PresentationUnavailable mode="telao" />;
  }

  const hubPath = getPresentationHubPath(result.presentation.slug);
  const initialTargetUrl = initialOrigin
    ? `${initialOrigin}${hubPath}`
    : `https://hq.frdoc.com.br${hubPath}`;
  const initialQrSvg = await generatePresentationQrSvg(initialTargetUrl);

  return (
    <PresentationTelaoClient
      presentation={result.presentation}
      initialOrigin={initialOrigin}
      initialQrSvg={initialQrSvg}
    />
  );
}
