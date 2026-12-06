import { NextResponse } from "next/server";
import { requireAdminApiSession } from "@/lib/auth-server";
import {
  downloadPlatformTenantBackup,
  platformErrorResponse,
} from "@/lib/platform-api";

export const dynamic = "force-dynamic";

const SLUG_PARAM_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * GET /api/plataforma/tenants/[slug]/backup
 * BFF protegido (sessão ADMIN do HQ): solicita o backup compactado (.json.gz)
 * à VPS (`GET /api/internal/tenants/[slug]/backup`) e repassa o binário ao navegador.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  const { slug: rawSlug } = await params;
  const slug = (rawSlug ?? "").trim().toLowerCase();
  if (!SLUG_PARAM_REGEX.test(slug)) {
    return NextResponse.json(
      { error: "Slug de clínica inválido.", code: "INVALID_SLUG" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const backup = await downloadPlatformTenantBackup(slug);

    const headers = new Headers({
      "Content-Type": backup.contentType,
      "Content-Disposition": backup.contentDisposition,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });

    if (backup.contentLength) {
      headers.set("Content-Length", backup.contentLength);
    }

    return new NextResponse(backup.body, {
      status: 200,
      headers,
    });
  } catch (err) {
    return platformErrorResponse(
      err,
      "api/plataforma/tenants/[slug]/backup GET"
    );
  }
}
