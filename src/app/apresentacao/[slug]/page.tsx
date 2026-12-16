import type { Metadata } from "next";
import { PresentationHubClient } from "@/components/PresentationHubClient";
import { PresentationUnavailable } from "@/components/PresentationUnavailable";
import { getPublicEnvironmentPresentationBySlug } from "@/lib/presentation-server";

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
      title: "Apresentação indisponível — FRdoc",
      robots: { index: false, follow: false },
    };
  }

  return {
    title: `${result.presentation.nome} · Apresentação FRdoc`,
    description: `Experiência mobile interativa preparada para ${result.presentation.nome}.`,
    robots: { index: false, follow: false },
  };
}

export default async function EnvironmentPresentationPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = await getPublicEnvironmentPresentationBySlug(slug);

  if (!result.available) {
    return <PresentationUnavailable mode="hub" />;
  }

  return <PresentationHubClient presentation={result.presentation} />;
}
