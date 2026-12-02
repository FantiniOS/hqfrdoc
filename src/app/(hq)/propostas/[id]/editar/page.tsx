import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PropostaEditorClient } from "@/components/PropostaEditorClient";
import { getServerSession } from "@/lib/auth-server";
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
    select: { numero: true, clinicaNome: true },
  });

  return {
    title: proposta
      ? `${proposta.numero} — ${proposta.clinicaNome} | FRdoc HQ`
      : "Editar Proposta — FRdoc HQ",
  };
}

export default async function EditarPropostaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }

  const { id } = await params;

  const [proposta, clinics] = await Promise.all([
    prisma.propostaComercial.findUnique({ where: { id } }),
    prisma.clinic.findMany({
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
    }),
  ]);

  if (!proposta) {
    notFound();
  }

  return (
    <PropostaEditorClient
      clinics={clinics}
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
        formaPagamentoSetup: proposta.formaPagamentoSetup,
        diaVencimento: proposta.diaVencimento,
        servicosOpcionais: normalizeServicosOpcionais(
          proposta.servicosOpcionais
        ),
        observacoesComerciais: proposta.observacoesComerciais,
      }}
    />
  );
}
