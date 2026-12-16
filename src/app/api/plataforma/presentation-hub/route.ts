import { NextResponse } from "next/server";
import { requireAdminApiSession } from "@/lib/auth-server";
import { getOrCreateSettings } from "@/lib/hq-data";
import { normalizeGlobalPresentationDefaults } from "@/lib/presentation";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * GET /api/plataforma/presentation-hub
 * BFF protegido (Admin): lista todas as configurações de Hub de Apresentação
 * indexadas por `envSlug` + padrões globais do HQ.
 */
export async function GET() {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const [hubs, settings] = await Promise.all([
      prisma.environmentPresentationHub.findMany({
        orderBy: { envSlug: "asc" },
      }),
      getOrCreateSettings(),
    ]);

    return NextResponse.json(
      {
        hubs: hubs.map((h) => ({
          envSlug: h.envSlug,
          ativo: h.ativo,
          whatsappNumero: h.whatsappNumero,
          whatsappMensagem: h.whatsappMensagem,
          cpfTeste: h.cpfTeste,
          pwaUrlOverride: h.pwaUrlOverride,
          exibirAcessoPwaTeste: h.exibirAcessoPwaTeste,
          pwaCpfTeste: h.pwaCpfTeste,
          pwaDataNascimentoTeste: h.pwaDataNascimentoTeste,
          pwaTesteLabel: h.pwaTesteLabel,
          pwaTesteValor: h.pwaTesteValor,
          updatedAt: h.updatedAt.toISOString(),
        })),
        presentationDefaults: normalizeGlobalPresentationDefaults(
          settings.presentationDefaults
        ),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/plataforma/presentation-hub GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao carregar configurações de Hub de Apresentação." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
