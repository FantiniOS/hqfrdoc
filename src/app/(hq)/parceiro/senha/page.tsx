import type { Metadata } from "next";
import { ChangePasswordClient } from "@/components/ChangePasswordClient";
import { requireAuthenticatedPageSession } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Minha Senha — FRdoc Parceiro",
};

export default async function PartnerSenhaPage() {
  const session = await requireAuthenticatedPageSession();
  return (
    <ChangePasswordClient
      userName={session.name}
      userEmail={session.sub}
      isEnvOwner={session.isEnvOwner}
    />
  );
}
