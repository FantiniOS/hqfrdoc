import { NextResponse } from "next/server";
import { requireAdminApiSession } from "@/lib/auth-server";
import { listPlatformTenants, platformErrorResponse } from "@/lib/platform-api";

export const dynamic = "force-dynamic";

/**
 * GET /api/plataforma/tenants
 * BFF protegido (sessão HQ): lista as clínicas provisionadas na plataforma.
 */
export async function GET() {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const data = await listPlatformTenants();
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return platformErrorResponse(err, "api/plataforma/tenants GET");
  }
}
