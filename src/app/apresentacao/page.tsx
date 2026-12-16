import type { Metadata } from "next";
import { PresentationUnavailable } from "@/components/PresentationUnavailable";

export const metadata: Metadata = {
  title: "Apresentação indisponível — FRdoc",
  robots: { index: false, follow: false },
};

export default function GenericPresentationUnavailablePage() {
  return <PresentationUnavailable mode="hub" />;
}
