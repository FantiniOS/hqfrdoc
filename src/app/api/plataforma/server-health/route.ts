import { NextResponse } from "next/server";
import { requireAdminApiSession } from "@/lib/auth-server";
import { fetchPlatformServerHealth } from "@/lib/platform-api";

export const dynamic = "force-dynamic";

/**
 * GET /api/plataforma/server-health
 * BFF protegido (sessão ADMIN do HQ): consulta `GET /api/internal/server-health`
 * na VM Locaweb com timeout de 5s e tratamento resiliente de queda (retorna HTTP 200
 * com `{ reachable: false, status: "offline", ... }` em timeout/5xx/queda para
 * renderizar alerta na interface sem quebrar a tela).
 */
export async function GET() {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  const health = await fetchPlatformServerHealth();
  return NextResponse.json(health, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
