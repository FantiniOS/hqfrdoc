import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContractClient } from "@/components/ContractClient";
import { getServerSession, requireAdminPageSession } from "@/lib/auth-server";
import { buildContractPayload } from "@/lib/contract";
import { buildProposalContractContext } from "@/lib/contract-automation";
import { getOrCreateSettings } from "@/lib/hq-data";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const session = await getServerSession();
  if (!session || session.role !== "ADMIN") {
    return { title: "Contrato — FRdoc HQ" };
  }

  const { id } = await params;
  const clinic = await prisma.clinic.findUnique({
    where: { id },
    select: { name: true },
  });

  return {
    title: clinic ? `Contrato — ${clinic.name}` : "Contrato — FRdoc HQ",
  };
}

export default async function ClinicContractPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminPageSession();

  const { id } = await params;

  const [clinic, settings] = await Promise.all([
    prisma.clinic.findUnique({
      where: { id },
      include: {
        contracts: {
          where: { status: { not: "CANCELED" } },
          orderBy: { createdAt: "desc" },
          take: 1,
          include: {
            proposal: true,
          },
        },
      },
    }),
    getOrCreateSettings(),
  ]);

  if (!clinic) {
    notFound();
  }

  const latest = clinic.contracts[0] ?? null;
  const proposalContext = latest?.proposal
    ? buildProposalContractContext(latest.proposal)
    : null;
  const previewBuilt = buildContractPayload(clinic, settings, proposalContext);

  return (
    <ContractClient
      clinic={{
        id: clinic.id,
        name: clinic.name,
        whatsapp: clinic.whatsapp,
        responsibleName: clinic.responsibleName,
        monthlyFeeCents: clinic.monthlyFeeCents,
        setupFeeCents: clinic.setupFeeCents,
        frdocPlusEnabled: clinic.frdocPlusEnabled,
        frdocPlusMonthlyCents: clinic.frdocPlusMonthlyCents,
        frdocPlusSetupCents: clinic.frdocPlusSetupCents,
      }}
      latestContract={
        latest
          ? {
              id: latest.id,
              token: latest.token,
              status: latest.status,
              contentSnapshot: latest.contentSnapshot,
              documentHash: latest.documentHash,
              planSnapshot: latest.planSnapshot,
              monthlyFeeSnapshot: latest.monthlyFeeSnapshot,
              setupFeeSnapshot: latest.setupFeeSnapshot,
              frdocPlusEnabledSnapshot: latest.frdocPlusEnabledSnapshot,
              frdocPlusMonthlySnapshot: latest.frdocPlusMonthlySnapshot,
              frdocPlusSetupSnapshot: latest.frdocPlusSetupSnapshot,
              setupInstallments: latest.setupInstallments,
              isFounderSnapshot: latest.isFounderSnapshot,
              dueDaySnapshot: latest.dueDaySnapshot,
              infraSnapshot: latest.infraSnapshot,
              fidelityMonths: latest.fidelityMonths,
              startDate: latest.startDate.toISOString(),
              endDate: latest.endDate.toISOString(),
              signedAt: latest.signedAt ? latest.signedAt.toISOString() : null,
              signerName: latest.signerName,
              signerCpf: latest.signerCpf,
              signerIp: latest.signerIp,
              signerUserAgent: latest.signerUserAgent,
              createdAt: latest.createdAt.toISOString(),
              proposal: latest.proposal
                ? {
                    id: latest.proposal.id,
                    numero: latest.proposal.numero,
                  }
                : null,
            }
          : null
      }
      missingFields={previewBuilt.missingFields}
    />
  );
}
