import { NextResponse } from "next/server";
import { getPublicInstitutionalPresentation } from "@/lib/presentation-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const presentation = await getPublicInstitutionalPresentation();
    return NextResponse.json(
      { available: true, presentation },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/public/presentation GET] Erro:", err);
    return NextResponse.json(
      { available: false, error: "Apresentação indisponível no momento." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
