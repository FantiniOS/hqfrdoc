import type { Metadata } from "next";
import { PropostasClient } from "@/components/PropostasClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Propostas Comerciais — FRdoc HQ",
};

export default function PropostasPage() {
  return <PropostasClient />;
}
