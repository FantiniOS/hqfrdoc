import { NextResponse } from "next/server";
import { requireAdminApiSession } from "@/lib/auth-server";
import { getOrCreateSettings } from "@/lib/hq-data";
import {
  environmentHubUpdateSchema,
  formatBirthDateDisplay,
  getDefaultEnvironmentPwaUrl,
  isValidEnvironmentSlug,
  normalizeGlobalPresentationDefaults,
  sanitizePresentationUrl,
  sanitizeWhatsAppNumber,
} from "@/lib/presentation";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  const { slug: rawSlug } = await params;
  const envSlug = (rawSlug ?? "").trim().toLowerCase();
  if (!isValidEnvironmentSlug(envSlug)) {
    return NextResponse.json(
      { error: "Slug de ambiente inválido." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const [hub, settings] = await Promise.all([
      prisma.environmentPresentationHub.findUnique({
        where: { envSlug },
      }),
      getOrCreateSettings(),
    ]);

    return NextResponse.json(
      {
        hub: hub
          ? {
              envSlug: hub.envSlug,
              ativo: hub.ativo,
              whatsappNumero: hub.whatsappNumero,
              whatsappMensagem: hub.whatsappMensagem,
              cpfTeste: hub.cpfTeste,
              pwaUrlOverride: hub.pwaUrlOverride,
              exibirAcessoPwaTeste: hub.exibirAcessoPwaTeste,
              pwaCpfTeste: hub.pwaCpfTeste,
              pwaDataNascimentoTeste: hub.pwaDataNascimentoTeste,
              pwaTesteLabel: hub.pwaTesteLabel,
              pwaTesteValor: hub.pwaTesteValor,
              updatedAt: hub.updatedAt.toISOString(),
            }
          : null,
        presentationDefaults: normalizeGlobalPresentationDefaults(
          settings.presentationDefaults
        ),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/plataforma/presentation-hub/[slug] GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao consultar configuração do Hub do ambiente." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  const { slug: rawSlug } = await params;
  const envSlug = (rawSlug ?? "").trim().toLowerCase();
  if (!isValidEnvironmentSlug(envSlug)) {
    return NextResponse.json(
      { error: "Slug de ambiente inválido." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = environmentHubUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Configuração do Hub de Apresentação inválida.",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const data = parsed.data;
    const defaultPwaUrl = getDefaultEnvironmentPwaUrl(envSlug);
    const cleanedOverrideUrl = data.pwaUrlOverride
      ? sanitizePresentationUrl(data.pwaUrlOverride, "")
      : "";
    const finalPwaOverride =
      cleanedOverrideUrl &&
      cleanedOverrideUrl.toLowerCase() !== defaultPwaUrl.toLowerCase()
        ? cleanedOverrideUrl
        : null;

    const cleanedWhatsapp = data.whatsappNumero
      ? sanitizeWhatsAppNumber(data.whatsappNumero) || null
      : null;

    const payload = {
      ativo: data.ativo,
      whatsappNumero: cleanedWhatsapp,
      whatsappMensagem: data.whatsappMensagem ?? null,
      cpfTeste: data.cpfTeste ?? null,
      pwaUrlOverride: finalPwaOverride,
      exibirAcessoPwaTeste: data.exibirAcessoPwaTeste,
      pwaCpfTeste: data.pwaCpfTeste ?? null,
      pwaDataNascimentoTeste: data.pwaDataNascimentoTeste
        ? formatBirthDateDisplay(data.pwaDataNascimentoTeste)
        : null,
      ...(data.pwaTesteLabel !== undefined
        ? { pwaTesteLabel: data.pwaTesteLabel }
        : {}),
      ...(data.pwaTesteValor !== undefined
        ? { pwaTesteValor: data.pwaTesteValor }
        : {}),
    };

    const hub = await prisma.environmentPresentationHub.upsert({
      where: { envSlug },
      update: payload,
      create: {
        envSlug,
        ...payload,
      },
    });

    return NextResponse.json(
      {
        hub: {
          envSlug: hub.envSlug,
          ativo: hub.ativo,
          whatsappNumero: hub.whatsappNumero,
          whatsappMensagem: hub.whatsappMensagem,
          cpfTeste: hub.cpfTeste,
          pwaUrlOverride: hub.pwaUrlOverride,
          exibirAcessoPwaTeste: hub.exibirAcessoPwaTeste,
          pwaCpfTeste: hub.pwaCpfTeste,
          pwaDataNascimentoTeste: hub.pwaDataNascimentoTeste,
          pwaTesteLabel: hub.pwaTesteLabel,
          pwaTesteValor: hub.pwaTesteValor,
          updatedAt: hub.updatedAt.toISOString(),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/plataforma/presentation-hub/[slug] PUT] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao salvar configuração do Hub do ambiente." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
