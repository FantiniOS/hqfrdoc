import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PropostaEditorClient } from "@/components/PropostaEditorClient";
import { getServerSession } from "@/lib/auth-server";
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
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  const resolvedSearch = await searchParams;
  const preselectedClienteId = resolvedSearch.clienteId?.trim() || null;

  const clinics = await prisma.clinic.findMany({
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
    },
  });

  return (
    <PropostaEditorClient
      clinics={clinics}
      preselectedClienteId={preselectedClienteId}
    />
  );
}
