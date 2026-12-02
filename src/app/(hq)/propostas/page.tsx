import type { Metadata } from "next";
import { PropostasClient } from "@/components/PropostasClient";
import { requireAuthenticatedPageSession } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Propostas Comerciais — FRdoc HQ",
};

export default async function PropostasPage() {
  const session = await requireAuthenticatedPageSession();
  return <PropostasClient userRole={session.role} />;
}
