import { NextResponse } from "next/server";
import { Prisma, type PropostaStatus } from "@prisma/client";
import { z } from "zod";
import { forbiddenResponse, requireApiSession } from "@/lib/auth-server";
import {
  ensureContractForProposal,
  type ContractGenerationSummary,
} from "@/lib/contract-automation";
import { getTodaySaoPaulo, parseDateInputToUTC } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import {
  calcularPropostaFRdoc,
  FORMA_PAGAMENTO_SETUP_ABERTURA,
  FORMAS_PAGAMENTO_SETUP_ANUAL,
  FORMAS_PAGAMENTO_SETUP_MENSAL,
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

const createPropostaSchema = z.object({
  clienteId: z.string().trim().min(1).optional().nullable(),
  clinicaNome: z.string().trim().min(2, "Informe o nome da clínica."),
  clinicaCnpj: z.string().trim().max(32).optional().nullable(),
  responsavelNome: z.string().trim().min(2, "Informe o nome do responsável."),
  responsavelCargo: z.string().trim().max(120).optional().nullable(),
  responsavelEmail: z
    .string()
    .trim()
    .email("Informe um e-mail válido.")
    .or(z.literal(""))
    .optional()
    .nullable(),
  responsavelWhatsapp: z.string().trim().max(40).optional().nullable(),
  dataEmissao: z.string().optional().nullable(),
  validadeDias: z.coerce.number().int().min(1).max(180).default(15),
  status: z
    .enum(["RASCUNHO", "ENVIADA", "ACEITA", "RECUSADA", "EXPIRADA"])
    .default("RASCUNHO"),
  quantidadeMedicos: z.coerce
    .number()
    .int()
    .min(1, "Informe pelo menos 1 médico ativo.")
    .max(500),
  modalidade: z.enum(["MENSAL", "ANUAL"]).optional(),
  clinicaFundadora: z.boolean().default(false),
  setupPlanoFinal: z.coerce.number().int().min(0).optional().nullable(),
  mensalidadePlanoFinal: z.coerce.number().int().min(0).optional().nullable(),
  setupFinal: z.coerce.number().int().min(0).optional().nullable(),
  mensalidadeFinal: z.coerce.number().int().min(0).optional().nullable(),
  frdocPlusEnabled: z.boolean().default(false),
  frdocPlusMonthlyCents: z.coerce.number().int().min(0).default(0),
  frdocPlusSetupCents: z.coerce.number().int().min(0).default(0),
  formaPagamentoSetup: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .default(FORMAS_PAGAMENTO_SETUP_MENSAL[0]),
  diaVencimento: z.coerce.number().int().min(1).max(28).default(10),
  servicosOpcionais: z.array(servicoOpcionalSchema).default([]),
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

async function generateNextPropostaNumero(year: number): Promise<string> {
  const prefix = `PROP-${year}-`;
  const last = await prisma.propostaComercial.findFirst({
    where: {
      numero: {
        startsWith: prefix,
      },
    },
    orderBy: {
      numero: "desc",
    },
    select: {
      numero: true,
    },
  });

  let nextSeq = 1;
  if (last?.numero) {
    const suffix = last.numero.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      nextSeq = parsed + 1;
    }
  }

  return `${prefix}${String(nextSeq).padStart(4, "0")}`;
}

export async function GET(request: Request) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim() ?? "";
    const statusParam = searchParams.get("status")?.trim() ?? "";

    const validStatuses: PropostaStatus[] = [
      "RASCUNHO",
      "ENVIADA",
      "ACEITA",
      "RECUSADA",
      "EXPIRADA",
    ];

    const scopeWhere: Prisma.PropostaComercialWhereInput = {};
    if (session.role === "PARCEIRO") {
      if (!session.uid) {
        return forbiddenResponse("Sessão de parceiro inválida.");
      }
      scopeWhere.parceiroId = session.uid;
    }

    const where: Prisma.PropostaComercialWhereInput = { ...scopeWhere };
    if (
      statusParam &&
      validStatuses.includes(statusParam as PropostaStatus)
    ) {
      where.status = statusParam as PropostaStatus;
    }

    if (search) {
      where.OR = [
        { numero: { contains: search, mode: "insensitive" } },
        { clinicaNome: { contains: search, mode: "insensitive" } },
        { responsavelNome: { contains: search, mode: "insensitive" } },
        { clinicaCnpj: { contains: search, mode: "insensitive" } },
      ];
    }

    const [propostas, allSummary] = await Promise.all([
      prisma.propostaComercial.findMany({
        where,
        include: {
          parceiro: {
            select: {
              id: true,
              name: true,
            },
          },
          cliente: {
            select: {
              id: true,
              name: true,
              status: true,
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
                      },
                    }
                  : false,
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
        orderBy: [{ createdAt: "desc" }],
      }),
      prisma.propostaComercial.findMany({
        where: scopeWhere,
        select: {
          status: true,
          mensalidadeFinal: true,
          setupFinal: true,
        },
      }),
    ]);

    const totalizadores = {
      total: allSummary.length,
      rascunhos: 0,
      emAberto: 0,
      enviadas: 0,
      aceitas: 0,
      recusadas: 0,
      expiradas: 0,
      valorMensalNegociacaoCents: 0,
      valorMensalAceitasCents: 0,
    };

    for (const item of allSummary) {
      if (item.status === "RASCUNHO") {
        totalizadores.rascunhos += 1;
        totalizadores.emAberto += 1;
        totalizadores.valorMensalNegociacaoCents += item.mensalidadeFinal;
      } else if (item.status === "ENVIADA") {
        totalizadores.enviadas += 1;
        totalizadores.emAberto += 1;
        totalizadores.valorMensalNegociacaoCents += item.mensalidadeFinal;
      } else if (item.status === "ACEITA") {
        totalizadores.aceitas += 1;
        totalizadores.valorMensalAceitasCents += item.mensalidadeFinal;
      } else if (item.status === "RECUSADA") {
        totalizadores.recusadas += 1;
      } else if (item.status === "EXPIRADA") {
        totalizadores.expiradas += 1;
      }
    }

    return NextResponse.json(
      {
        propostas: propostas.map((p) => ({
          ...p,
          servicosOpcionais: normalizeServicosOpcionais(p.servicosOpcionais),
        })),
        totalizadores,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/propostas GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao listar propostas comerciais." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  try {
    const isPartner = session.role === "PARCEIRO";
    if (isPartner && !session.uid) {
      return forbiddenResponse("Sessão de parceiro inválida.");
    }

    const body = await request.json().catch(() => null);
    const parsed = createPropostaSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Dados da proposta comercial inválidos.",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const today = getTodaySaoPaulo();
    const dataEmissao = data.dataEmissao?.trim()
      ? parseDateInputToUTC(data.dataEmissao)
      : parseDateInputToUTC(today.ymd);

    // Se clienteId foi informado, valida existência e posse (para PARCEIRO)
    let linkedClienteId: string | null = null;
    let inheritedParceiroId: string | null = null;
    if (data.clienteId) {
      const existingClinic = await prisma.clinic.findUnique({
        where: { id: data.clienteId },
        select: { id: true, parceiroId: true },
      });
      if (!existingClinic) {
        return NextResponse.json(
          { error: "Clínica selecionada não encontrada no HQ." },
          { status: 404 }
        );
      }
      if (isPartner && existingClinic.parceiroId !== session.uid) {
        return forbiddenResponse(
          "Acesso negado. Você só pode vincular propostas às suas próprias indicações."
        );
      }
      linkedClienteId = existingClinic.id;
      inheritedParceiroId = existingClinic.parceiroId;
    }

    const rawOpcionais = normalizeServicosOpcionais(data.servicosOpcionais);
    const opcionaisLimpos = isPartner
      ? enforceCatalogPricesForPartner(rawOpcionais)
      : rawOpcionais;

    const modalidade =
      data.modalidade ?? inferModalidadeCobranca(data.formaPagamentoSetup);
    const condicaoAbertura =
      modalidade === "MENSAL" && Boolean(data.clinicaFundadora);
    const formaPagamentoResolvida =
      modalidade === "ANUAL"
        ? inferModalidadeCobranca(data.formaPagamentoSetup) === "ANUAL"
          ? data.formaPagamentoSetup
          : FORMAS_PAGAMENTO_SETUP_ANUAL[0]
        : condicaoAbertura
          ? FORMA_PAGAMENTO_SETUP_ABERTURA
          : data.formaPagamentoSetup;

    const frdocPlusEnabled = Boolean(data.frdocPlusEnabled);
    const frdocPlusMonthlyCents = frdocPlusEnabled
      ? Math.max(0, Math.round(data.frdocPlusMonthlyCents))
      : 0;
    const frdocPlusSetupCents = frdocPlusEnabled
      ? Math.max(0, Math.round(data.frdocPlusSetupCents))
      : 0;

    const setupBaseOverride = !isPartner
      ? typeof data.setupPlanoFinal === "number"
        ? data.setupPlanoFinal
        : typeof data.setupFinal === "number"
          ? Math.max(0, data.setupFinal - frdocPlusSetupCents)
          : null
      : null;

    const mensalidadeBaseOverride = !isPartner
      ? typeof data.mensalidadePlanoFinal === "number"
        ? data.mensalidadePlanoFinal
        : typeof data.mensalidadeFinal === "number"
          ? Math.max(0, data.mensalidadeFinal - frdocPlusMonthlyCents)
          : null
      : null;

    // PARCEIRO sempre usa estritamente a tabela oficial vigente para o plano base (sem overrides manuais no plano base)
    const calc = calcularPropostaFRdoc({
      quantidadeMedicos: data.quantidadeMedicos,
      modalidade,
      clinicaFundadora: condicaoAbertura,
      setupFinalOverrideCents: setupBaseOverride,
      mensalidadeFinalOverrideCents: mensalidadeBaseOverride,
      frdocPlusEnabled,
      frdocPlusMonthlyCents,
      frdocPlusSetupCents,
      servicosOpcionais: opcionaisLimpos,
    });

    const resolvedParceiroId = isPartner
      ? session.uid
      : inheritedParceiroId;

    const year = dataEmissao.getUTCFullYear();

    // Tenta até 5 vezes em caso de corrida no número sequencial único
    let created = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const numero = await generateNextPropostaNumero(year);
      try {
        created = await prisma.propostaComercial.create({
          data: {
            numero,
            clienteId: linkedClienteId,
            parceiroId: resolvedParceiroId,
            clinicaNome: data.clinicaNome,
            clinicaCnpj: data.clinicaCnpj?.trim() || null,
            responsavelNome: data.responsavelNome,
            responsavelCargo: data.responsavelCargo?.trim() || null,
            responsavelEmail: data.responsavelEmail?.trim() || null,
            responsavelWhatsapp: data.responsavelWhatsapp?.trim() || null,
            dataEmissao,
            validadeDias: data.validadeDias,
            status:
              isPartner && data.status === "ACEITA" ? "ENVIADA" : data.status,
            faixa: calc.faixa,
            quantidadeMedicos: calc.quantidadeMedicos,
            clinicaFundadora: calc.clinicaFundadora,
            setupTabela: calc.setupTabelaCents,
            setupFinal: calc.setupFinalCents,
            mensalidadeBase: calc.mensalidadeBaseCents,
            mensalidadeFinal: calc.mensalidadeFinalCents,
            frdocPlusEnabled: calc.frdocPlusEnabled,
            frdocPlusMonthlyCents: calc.frdocPlusMonthlyCents,
            frdocPlusSetupCents: calc.frdocPlusSetupCents,
            formaPagamentoSetup: formaPagamentoResolvida,
            diaVencimento: data.diaVencimento,
            servicosOpcionais: opcionaisLimpos as unknown as Prisma.InputJsonValue,
            observacoesComerciais: data.observacoesComerciais?.trim() || null,
          },
          include: {
            parceiro: {
              select: { id: true, name: true },
            },
            cliente: {
              select: { id: true, name: true, status: true },
            },
          },
        });
        break;
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002" &&
          attempt < 4
        ) {
          continue;
        }
        throw err;
      }
    }

    if (!created) {
      return NextResponse.json(
        { error: "Não foi possível gerar numeração sequencial da proposta." },
        { status: 500 }
      );
    }

    // Gatilho 1 — Caso o ADMIN já crie a proposta com status ACEITA, dispara automaticamente o contrato
    let contractSummary: ContractGenerationSummary | null = null;
    let finalCreated = created;
    if (!isPartner && created.status === "ACEITA") {
      const autoResult = await ensureContractForProposal(created.id);
      contractSummary = autoResult.contractSummary;

      const reloaded = await prisma.propostaComercial.findUnique({
        where: { id: created.id },
        include: {
          parceiro: {
            select: { id: true, name: true },
          },
          cliente: {
            select: { id: true, name: true, status: true },
          },
        },
      });
      if (reloaded) {
        finalCreated = reloaded;
      }
    }

    return NextResponse.json(
      {
        proposta: {
          ...finalCreated,
          servicosOpcionais: normalizeServicosOpcionais(
            finalCreated.servicosOpcionais
          ),
        },
        pdfPath: `/api/propostas/${finalCreated.id}/pdf`,
        contract: contractSummary,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[api/propostas POST] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao criar proposta comercial." },
      { status: 500 }
    );
  }
}
