import { NextResponse } from "next/server";
import { forbiddenResponse, requireApiSession } from "@/lib/auth-server";
import { getClinicPlanMeta } from "@/lib/pricing";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const COMMISSION_RATE = 0.15;

export async function GET() {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  try {
    if (!session.uid) {
      // Proprietário .env sem vínculo de parceiro — retorna extrato vazio seguro
      return NextResponse.json(
        {
          summary: {
            activeClinicsCount: 0,
            preCadastroCount: 0,
            canceledCount: 0,
            activeMrrCents: 0,
            monthlyCommissionCents: 0,
            projection12MonthsCents: 0,
            commissionRatePercent: 15,
          },
          activeClinics: [],
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (session.role !== "PARCEIRO" && session.role !== "ADMIN") {
      return forbiddenResponse();
    }

    const clinics = await prisma.clinic.findMany({
      where: { parceiroId: session.uid },
      select: {
        id: true,
        name: true,
        responsibleName: true,
        status: true,
        planTier: true,
        activeDoctors: true,
        monthlyFeeCents: true,
        startDate: true,
        createdAt: true,
      },
      orderBy: [{ startDate: "desc" }],
    });

    // Comissão 15% incide SOMENTE sobre clínicas ATIVAS (ignora PRE_CADASTRO, CANCELED, PAUSED, etc.)
    const activeOnly = clinics.filter((c) => c.status === "ACTIVE");
    const preCadastroCount = clinics.filter(
      (c) => c.status === "PRE_CADASTRO"
    ).length;
    const canceledCount = clinics.filter((c) => c.status === "CANCELED").length;

    const items = activeOnly.map((c) => {
      const planMeta = getClinicPlanMeta(c.planTier, c.activeDoctors);
      const monthlyCommissionCents = Math.round(
        c.monthlyFeeCents * COMMISSION_RATE
      );
      return {
        id: c.id,
        name: c.name,
        responsibleName: c.responsibleName,
        planLabel: planMeta.label,
        activeDoctors: c.activeDoctors,
        monthlyFeeCents: c.monthlyFeeCents,
        monthlyCommissionCents,
        projection12MonthsCents: monthlyCommissionCents * 12,
        startDate: c.startDate.toISOString(),
      };
    });

    const activeMrrCents = items.reduce((sum, i) => sum + i.monthlyFeeCents, 0);
    const monthlyCommissionCents = items.reduce(
      (sum, i) => sum + i.monthlyCommissionCents,
      0
    );

    return NextResponse.json(
      {
        summary: {
          activeClinicsCount: items.length,
          preCadastroCount,
          canceledCount,
          activeMrrCents,
          monthlyCommissionCents,
          projection12MonthsCents: monthlyCommissionCents * 12,
          commissionRatePercent: 15,
        },
        activeClinics: items,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/parceiro/comissoes GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao carregar extrato de comissões." },
      { status: 500 }
    );
  }
}
