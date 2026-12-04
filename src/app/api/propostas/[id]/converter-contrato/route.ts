import { NextResponse } from "next/server";
import { requireAdminApiSession } from "@/lib/auth-server";
import {
  ContractAutomationError,
  ensureContractForProposal,
} from "@/lib/contract-automation";

export const dynamic = "force-dynamic";

/**
 * Converte uma proposta ACEITA em contrato digital no módulo de contratos do HQ.
 * Reutiliza integralmente o serviço idempotente `ensureContractForProposal`:
 * - Evita duplicidade: se já existir contrato não cancelado vinculado à proposta, reutiliza-o.
 * - Atualiza/vincula clínica existente por clienteId, CNPJ ou e-mail antes de criar nova clínica.
 * - Preserva integralmente as colunas de provisionamento multi-tenant em Clinic.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const result = await ensureContractForProposal(id);

    return NextResponse.json(
      {
        clinicId: result.clinic.id,
        contractId: result.contractSummary.id,
        contractPath: result.contractSummary.contractPath,
        signPath: result.contractSummary.signPath,
        pdfPath: result.contractSummary.pdfPath,
        created: result.contractSummary.created,
        contract: result.contractSummary,
      },
      { status: result.contractSummary.created ? 201 : 200 }
    );
  } catch (err) {
    if (err instanceof ContractAutomationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[api/propostas/[id]/converter-contrato POST] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao converter proposta em contrato digital." },
      { status: 500 }
    );
  }
}
