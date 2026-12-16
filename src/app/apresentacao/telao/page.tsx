import type { Metadata } from "next";
import { PresentationUnavailable } from "@/components/PresentationUnavailable";

export const metadata: Metadata = {
  title: "Telão indisponível — FRdoc",
  robots: { index: false, follow: false },
};

export default function GenericTelaoUnavailablePage() {
  return <PresentationUnavailable mode="telao" />;
}
