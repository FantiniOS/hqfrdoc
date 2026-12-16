import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PropostaEditorClient } from "@/components/PropostaEditorClient";
import {
  getServerSession,
  requireAuthenticatedPageSession,
} from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { normalizeServicosOpcionais } from "@/lib/proposta-pricing";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const session = await getServerSession();
  if (!session) {
    return { title: "Proposta Comercial — FRdoc HQ" };
  }

  const { id } = await params;
  const proposta = await prisma.propostaComercial.findUnique({
    where: { id },
    select: { numero: true, clinicaNome: true, parceiroId: true },
  });

  if (
    !proposta ||
    (session.role === "PARCEIRO" && proposta.parceiroId !== session.uid)
  ) {
    return { title: "Proposta Comercial — FRdoc HQ" };
  }

  return {
    title: `${proposta.numero} — ${proposta.clinicaNome} | FRdoc HQ`,
  };
}

export default async function EditarPropostaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAuthenticatedPageSession();
  const isPartner = session.role === "PARCEIRO";
  const { id } = await params;

  const [proposta, clinics] = await Promise.all([
    prisma.propostaComercial.findUnique({
      where: { id },
      include: {
        contracts: !isPartner
          ? {
              where: { status: { not: "CANCELED" } },
              orderBy: { createdAt: "desc" },
              take: 1,
              select: {
                id: true,
                clinicId: true,
                token: true,
                status: true,
                signedAt: true,
              },
            }
          : false,
      },
    }),
    prisma.clinic.findMany({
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
    }),
  ]);

  if (!proposta) {
    notFound();
  }

  // Isolamento estrito por URL direta: PARCEIRO nunca abre proposta de terceiros
  if (isPartner && (!session.uid || proposta.parceiroId !== session.uid)) {
    redirect("/propostas");
  }

  return (
    <PropostaEditorClient
      clinics={clinics}
      userRole={session.role}
      initialProposta={{
        id: proposta.id,
        numero: proposta.numero,
        clienteId: proposta.clienteId,
        clinicaNome: proposta.clinicaNome,
        clinicaCnpj: proposta.clinicaCnpj,
        responsavelNome: proposta.responsavelNome,
        responsavelCargo: proposta.responsavelCargo,
        responsavelEmail: proposta.responsavelEmail,
        responsavelWhatsapp: proposta.responsavelWhatsapp,
        dataEmissao: proposta.dataEmissao.toISOString(),
        validadeDias: proposta.validadeDias,
        status: proposta.status,
        faixa: proposta.faixa,
        quantidadeMedicos: proposta.quantidadeMedicos,
        clinicaFundadora: proposta.clinicaFundadora,
        setupTabela: proposta.setupTabela,
        setupFinal: proposta.setupFinal,
        mensalidadeBase: proposta.mensalidadeBase,
        mensalidadeFinal: proposta.mensalidadeFinal,
        frdocPlusEnabled: proposta.frdocPlusEnabled,
        frdocPlusMonthlyCents: proposta.frdocPlusMonthlyCents,
        frdocPlusSetupCents: proposta.frdocPlusSetupCents,
        formaPagamentoSetup: proposta.formaPagamentoSetup,
        diaVencimento: proposta.diaVencimento,
        servicosOpcionais: normalizeServicosOpcionais(
          proposta.servicosOpcionais
        ),
        observacoesComerciais: proposta.observacoesComerciais,
        linkedContract:
          !isPartner &&
          Array.isArray(proposta.contracts) &&
          proposta.contracts[0]
            ? {
                id: proposta.contracts[0].id,
                clinicId: proposta.contracts[0].clinicId,
                token: proposta.contracts[0].token,
                status: proposta.contracts[0].status,
                signedAt: proposta.contracts[0].signedAt
                  ? proposta.contracts[0].signedAt.toISOString()
                  : null,
              }
            : null,
      }}
    />
  );
}
