import { NextResponse } from "next/server";
import { getPublicEnvironmentPresentationBySlug } from "@/lib/presentation-server";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const result = await getPublicEnvironmentPresentationBySlug(slug);

    if (!result.available) {
      return NextResponse.json(
        { available: false, error: "Apresentação não disponível." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { available: true, presentation: result.presentation },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/public/presentation/[slug] GET] Erro:", err);
    return NextResponse.json(
      { available: false, error: "Apresentação indisponível no momento." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
