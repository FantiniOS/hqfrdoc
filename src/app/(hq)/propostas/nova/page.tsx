import type { Metadata } from "next";
import { PropostaEditorClient } from "@/components/PropostaEditorClient";
import { requireAuthenticatedPageSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Nova Proposta Comercial — FRdoc HQ",
};

export default async function NovaPropostaPage({
  searchParams,
}: {
  searchParams: Promise<{ clienteId?: string }>;
}) {
  const session = await requireAuthenticatedPageSession();
  const isPartner = session.role === "PARCEIRO";

  const resolvedSearch = await searchParams;
  const rawClienteId = resolvedSearch.clienteId?.trim() || null;

  const clinics = await prisma.clinic.findMany({
    where: isPartner ? { parceiroId: session.uid ?? "__none__" } : undefined,
    orderBy: [{ name: "asc" }],
    select: {
      id: true,
      name: true,
      legalName: true,
      cnpj: true,
      responsibleName: true,
      whatsapp: true,
      email: true,
      activeDoctors: true,
      isFounder: true,
      dueDay: true,
      frdocPlusEnabled: true,
      frdocPlusMonthlyCents: true,
      frdocPlusSetupCents: true,
    },
  });

  // Só aceita preselectedClienteId se pertencer à lista autorizada do usuário
  const preselectedClienteId =
    rawClienteId && clinics.some((c) => c.id === rawClienteId)
      ? rawClienteId
      : null;

  return (
    <PropostaEditorClient
      clinics={clinics}
      preselectedClienteId={preselectedClienteId}
      userRole={session.role}
    />
  );
}
