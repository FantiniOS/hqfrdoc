import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  forbiddenResponse,
  requireAdminApiSession,
  requireApiSession,
} from "@/lib/auth-server";
import { ensureContractForProposal } from "@/lib/contract-automation";
import { parseDateInputToUTC } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import {
  calcularPropostaFRdoc,
  FORMA_PAGAMENTO_SETUP_ABERTURA,
  FORMAS_PAGAMENTO_SETUP_ANUAL,
  inferModalidadeCobranca,
  normalizeServicosOpcionais,
  SERVICOS_OPCIONAIS_CATALOGO,
  type ServicoOpcionalItem,
} from "@/lib/proposta-pricing";

export const dynamic = "force-dynamic";

const servicoOpcionalSchema = z.object({
  id: z.string().trim().min(1),
  titulo: z.string().trim().min(1).max(200),
  descricao: z.string().trim().max(400).optional(),
  referenciaPreco: z.string().trim().max(80).optional(),
  valorCents: z.number().int().min(0).nullable(),
  sobConsulta: z.boolean().default(false),
});

const patchPropostaSchema = z.object({
  clienteId: z.string().trim().min(1).optional().nullable(),
  clinicaNome: z.string().trim().min(2).optional(),
  clinicaCnpj: z.string().trim().max(32).optional().nullable(),
  responsavelNome: z.string().trim().min(2).optional(),
  responsavelCargo: z.string().trim().max(120).optional().nullable(),
  responsavelEmail: z
    .string()
    .trim()
    .email("Informe um e-mail válido.")
    .or(z.literal(""))
    .optional()
    .nullable(),
  responsavelWhatsapp: z.string().trim().max(40).optional().nullable(),
  dataEmissao: z.string().optional(),
  validadeDias: z.coerce.number().int().min(1).max(180).optional(),
  status: z
    .enum(["RASCUNHO", "ENVIADA", "ACEITA", "RECUSADA", "EXPIRADA"])
    .optional(),
  quantidadeMedicos: z.coerce.number().int().min(1).max(500).optional(),
  modalidade: z.enum(["MENSAL", "ANUAL"]).optional(),
  clinicaFundadora: z.boolean().optional(),
  setupPlanoFinal: z.coerce.number().int().min(0).optional().nullable(),
  mensalidadePlanoFinal: z.coerce.number().int().min(0).optional().nullable(),
  setupFinal: z.coerce.number().int().min(0).optional().nullable(),
  mensalidadeFinal: z.coerce.number().int().min(0).optional().nullable(),
  frdocPlusEnabled: z.boolean().optional(),
  frdocPlusMonthlyCents: z.coerce.number().int().min(0).optional(),
  frdocPlusSetupCents: z.coerce.number().int().min(0).optional(),
  formaPagamentoSetup: z.string().trim().min(1).max(120).optional(),
  diaVencimento: z.coerce.number().int().min(1).max(28).optional(),
  servicosOpcionais: z.array(servicoOpcionalSchema).optional(),
  observacoesComerciais: z.string().trim().max(4000).optional().nullable(),
});

function enforceCatalogPricesForPartner(
  items: ServicoOpcionalItem[]
): ServicoOpcionalItem[] {
  const catalogById = new Map(SERVICOS_OPCIONAIS_CATALOGO.map((c) => [c.id, c]));
  const result: ServicoOpcionalItem[] = [];
  for (const item of items) {
    const cat = catalogById.get(item.id);
    if (!cat) continue;
    result.push({
      id: cat.id,
      titulo: cat.titulo,
      descricao: cat.descricao,
      referenciaPreco: cat.referenciaPreco,
      sobConsulta: cat.sobConsultaPadrao || cat.valorPadraoCents === null,
      valorCents: cat.valorPadraoCents,
    });
  }
  return result;
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const proposta = await prisma.propostaComercial.findUnique({
      where: { id },
      include: {
        parceiro: {
          select: { id: true, name: true },
        },
        cliente: {
          select: {
            id: true,
            name: true,
            cnpj: true,
            responsibleName: true,
            whatsapp: true,
            email: true,
            status: true,
          },
        },
        contracts:
          session.role === "ADMIN"
            ? {
                where: { status: { not: "CANCELED" } },
                orderBy: { createdAt: "desc" },
                take: 1,
                select: {
                  id: true,
                  clinicId: true,
                  token: true,
                  status: true,
                  signedAt: true,
                  createdAt: true,
                },
              }
            : false,
      },
    });

    if (!proposta) {
      return NextResponse.json(
        { error: "Proposta comercial não encontrada." },
        { status: 404 }
      );
    }

    if (
      session.role === "PARCEIRO" &&
      (!session.uid || proposta.parceiroId !== session.uid)
    ) {
      return forbiddenResponse(
        "Acesso negado. Você só pode visualizar suas próprias propostas."
      );
    }

    return NextResponse.json(
      {
        proposta: {
          ...proposta,
          servicosOpcionais: normalizeServicosOpcionais(
            proposta.servicosOpcionais
          ),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/propostas/[id] GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao consultar proposta comercial." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  try {
    const isPartner = session.role === "PARCEIRO";
    const { id } = await params;
    const existing = await prisma.propostaComercial.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Proposta comercial não encontrada." },
        { status: 404 }
      );
    }

    if (isPartner && (!session.uid || existing.parceiroId !== session.uid)) {
      return forbiddenResponse(
        "Acesso negado. Você só pode editar suas próprias propostas."
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = patchPropostaSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Dados de atualização inválidos.",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;

    const nextMedicos = data.quantidadeMedicos ?? existing.quantidadeMedicos;
    const nextFormaRaw = data.formaPagamentoSetup ?? existing.formaPagamentoSetup;
    const nextModalidade =
      data.modalidade ?? inferModalidadeCobranca(nextFormaRaw);
    const nextFundadora =
      nextModalidade === "ANUAL"
        ? false
        : data.clinicaFundadora !== undefined
          ? data.clinicaFundadora
          : existing.clinicaFundadora;

    const rawNextOpcionais =
      data.servicosOpcionais !== undefined
        ? normalizeServicosOpcionais(data.servicosOpcionais)
        : normalizeServicosOpcionais(existing.servicosOpcionais);
    const nextOpcionais = isPartner
      ? enforceCatalogPricesForPartner(rawNextOpcionais)
      : rawNextOpcionais;

    const nextFrdocPlusEnabled =
      data.frdocPlusEnabled !== undefined
        ? Boolean(data.frdocPlusEnabled)
        : existing.frdocPlusEnabled;
    const nextFrdocPlusMonthlyCents = nextFrdocPlusEnabled
      ? Math.max(
          0,
          Math.round(
            data.frdocPlusMonthlyCents ?? existing.frdocPlusMonthlyCents
          )
        )
      : 0;
    const nextFrdocPlusSetupCents = nextFrdocPlusEnabled
      ? Math.max(
          0,
          Math.round(data.frdocPlusSetupCents ?? existing.frdocPlusSetupCents)
        )
      : 0;

    const basePlanParamsChanged =
      data.quantidadeMedicos !== undefined ||
      data.modalidade !== undefined ||
      data.clinicaFundadora !== undefined ||
      data.formaPagamentoSetup !== undefined;

    const pricingChanged =
      basePlanParamsChanged ||
      data.setupPlanoFinal !== undefined ||
      data.mensalidadePlanoFinal !== undefined ||
      data.setupFinal !== undefined ||
      data.mensalidadeFinal !== undefined ||
      data.frdocPlusEnabled !== undefined ||
      data.frdocPlusMonthlyCents !== undefined ||
      data.frdocPlusSetupCents !== undefined;

    const existingBaseSetupCents = Math.max(
      0,
      existing.setupFinal -
        (existing.frdocPlusEnabled ? existing.frdocPlusSetupCents : 0)
    );
    const existingBaseMensalidadeCents = Math.max(
      0,
      existing.mensalidadeFinal -
        (existing.frdocPlusEnabled ? existing.frdocPlusMonthlyCents : 0)
    );

    const setupBaseOverride = !isPartner
      ? data.setupPlanoFinal !== undefined
        ? data.setupPlanoFinal
        : data.setupFinal !== undefined
          ? data.setupFinal === null
            ? null
            : Math.max(0, data.setupFinal - nextFrdocPlusSetupCents)
          : !basePlanParamsChanged
            ? existingBaseSetupCents
            : null
      : null;

    const mensalidadeBaseOverride = !isPartner
      ? data.mensalidadePlanoFinal !== undefined
        ? data.mensalidadePlanoFinal
        : data.mensalidadeFinal !== undefined
          ? data.mensalidadeFinal === null
            ? null
            : Math.max(0, data.mensalidadeFinal - nextFrdocPlusMonthlyCents)
          : !basePlanParamsChanged
            ? existingBaseMensalidadeCents
            : null
      : null;

    const nextFormaResolvida =
      nextModalidade === "ANUAL"
        ? inferModalidadeCobranca(nextFormaRaw) === "ANUAL"
          ? nextFormaRaw
          : FORMAS_PAGAMENTO_SETUP_ANUAL[0]
        : nextFundadora
          ? FORMA_PAGAMENTO_SETUP_ABERTURA
          : nextFormaRaw;

    // PARCEIRO sempre aplica tabela oficial para o plano base sem overrides manuais
    const calc = pricingChanged
      ? calcularPropostaFRdoc({
          quantidadeMedicos: nextMedicos,
          modalidade: nextModalidade,
          clinicaFundadora: nextFundadora,
          setupFinalOverrideCents: setupBaseOverride,
          mensalidadeFinalOverrideCents: mensalidadeBaseOverride,
          frdocPlusEnabled: nextFrdocPlusEnabled,
          frdocPlusMonthlyCents: nextFrdocPlusMonthlyCents,
          frdocPlusSetupCents: nextFrdocPlusSetupCents,
          servicosOpcionais: nextOpcionais,
        })
      : null;

    let nextClienteId = existing.clienteId;
    if (data.clienteId !== undefined) {
      if (data.clienteId === null || data.clienteId === "") {
        nextClienteId = null;
      } else {
        const clinicExists = await prisma.clinic.findUnique({
          where: { id: data.clienteId },
          select: { id: true, parceiroId: true },
        });
        if (!clinicExists) {
          return NextResponse.json(
            { error: "Clínica selecionada não encontrada no HQ." },
            { status: 404 }
          );
        }
        if (isPartner && clinicExists.parceiroId !== session.uid) {
          return forbiddenResponse(
            "Acesso negado. Você só pode vincular propostas às suas próprias indicações."
          );
        }
        nextClienteId = clinicExists.id;
      }
    }

    const nextStatus =
      isPartner && data.status === "ACEITA"
        ? existing.status
        : (data.status ?? existing.status);

    const updated = await prisma.propostaComercial.update({
      where: { id },
      data: {
        clienteId: nextClienteId,
        clinicaNome: data.clinicaNome ?? existing.clinicaNome,
        clinicaCnpj:
          data.clinicaCnpj !== undefined
            ? data.clinicaCnpj?.trim() || null
            : existing.clinicaCnpj,
        responsavelNome: data.responsavelNome ?? existing.responsavelNome,
        responsavelCargo:
          data.responsavelCargo !== undefined
            ? data.responsavelCargo?.trim() || null
            : existing.responsavelCargo,
        responsavelEmail:
          data.responsavelEmail !== undefined
            ? data.responsavelEmail?.trim() || null
            : existing.responsavelEmail,
        responsavelWhatsapp:
          data.responsavelWhatsapp !== undefined
            ? data.responsavelWhatsapp?.trim() || null
            : existing.responsavelWhatsapp,
        dataEmissao: data.dataEmissao
          ? parseDateInputToUTC(data.dataEmissao)
          : existing.dataEmissao,
        validadeDias: data.validadeDias ?? existing.validadeDias,
        status: nextStatus,
        faixa: calc ? calc.faixa : existing.faixa,
        quantidadeMedicos: calc
          ? calc.quantidadeMedicos
          : existing.quantidadeMedicos,
        clinicaFundadora: calc
          ? calc.clinicaFundadora
          : existing.clinicaFundadora,
        setupTabela: calc ? calc.setupTabelaCents : existing.setupTabela,
        setupFinal: calc ? calc.setupFinalCents : existing.setupFinal,
        mensalidadeBase: calc
          ? calc.mensalidadeBaseCents
          : existing.mensalidadeBase,
        mensalidadeFinal: calc
          ? calc.mensalidadeFinalCents
          : existing.mensalidadeFinal,
        frdocPlusEnabled: calc
          ? calc.frdocPlusEnabled
          : existing.frdocPlusEnabled,
        frdocPlusMonthlyCents: calc
          ? calc.frdocPlusMonthlyCents
          : existing.frdocPlusMonthlyCents,
        frdocPlusSetupCents: calc
          ? calc.frdocPlusSetupCents
          : existing.frdocPlusSetupCents,
        formaPagamentoSetup: pricingChanged
          ? nextFormaResolvida
          : existing.formaPagamentoSetup,
        diaVencimento: data.diaVencimento ?? existing.diaVencimento,
        servicosOpcionais: nextOpcionais as unknown as Prisma.InputJsonValue,
        observacoesComerciais:
          data.observacoesComerciais !== undefined
            ? data.observacoesComerciais?.trim() || null
            : existing.observacoesComerciais,
      },
      include: {
        parceiro: {
          select: { id: true, name: true },
        },
        cliente: {
          select: { id: true, name: true, status: true },
        },
        contracts: !isPartner
          ? {
              where: { status: { not: "CANCELED" } },
              orderBy: { createdAt: "desc" },
              take: 1,
              select: {
                id: true,
                clinicId: true,
                token: true,
                status: true,
                signedAt: true,
                createdAt: true,
              },
            }
          : false,
      },
    });

    // Gatilho 1 — Aprovação de Proposta Comercial (Proposal -> Clinic + Contract)
    // Executa automaticamente quando ADMIN aprova (status === "ACEITA") com idempotência total.
    if (!isPartner && updated.status === "ACEITA") {
      const autoResult = await ensureContractForProposal(updated.id);

      const reloaded = await prisma.propostaComercial.findUnique({
        where: { id: updated.id },
        include: {
          parceiro: {
            select: { id: true, name: true },
          },
          cliente: {
            select: { id: true, name: true, status: true },
          },
          contracts: {
            where: { status: { not: "CANCELED" } },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: {
              id: true,
              clinicId: true,
              token: true,
              status: true,
              signedAt: true,
              createdAt: true,
            },
          },
        },
      });

      const responseProposta = reloaded ?? updated;
      return NextResponse.json({
        proposta: {
          ...responseProposta,
          servicosOpcionais: normalizeServicosOpcionais(
            responseProposta.servicosOpcionais
          ),
        },
        contract: autoResult.contractSummary,
      });
    }

    return NextResponse.json({
      proposta: {
        ...updated,
        servicosOpcionais: normalizeServicosOpcionais(
          updated.servicosOpcionais
        ),
      },
      contract: null,
    });
  } catch (err) {
    console.error("[api/propostas/[id] PATCH] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar proposta comercial." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const existing = await prisma.propostaComercial.findUnique({
      where: { id },
      select: { id: true, status: true },
    });

    if (!existing) {
      return NextResponse.json(
        { error: "Proposta comercial não encontrada." },
        { status: 404 }
      );
    }

    if (existing.status !== "RASCUNHO") {
      return NextResponse.json(
        {
          error:
            "Apenas propostas com status Rascunho podem ser excluídas. Altere o status para Recusada ou Expirada para manter o histórico.",
        },
        { status: 400 }
      );
    }

    await prisma.propostaComercial.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[api/propostas/[id] DELETE] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao excluir proposta comercial." },
      { status: 500 }
    );
  }
}
