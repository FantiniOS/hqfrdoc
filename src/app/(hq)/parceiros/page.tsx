import type { Metadata } from "next";
import { PartnersAdminClient } from "@/components/PartnersAdminClient";
import { requireAdminPageSession } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Usuários / Parceiros — FRdoc HQ",
};

export default async function ParceirosAdminPage() {
  await requireAdminPageSession();
  return <PartnersAdminClient />;
}
