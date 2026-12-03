import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  generateStrongPasswordServer,
  hashPassword,
  requireAdminApiSession,
} from "@/lib/auth-server";
import { parseDateInputToUTC } from "@/lib/format";
import {
  decimalToNullableNumber,
  decimalToNumber,
  parseDecimalInput,
  roundCurrency,
} from "@/lib/investors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const createInvestorSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome do investidor.").max(160),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Informe um e-mail válido.")
    .max(180),
  documento: z.string().trim().max(32).optional().nullable(),
  telefone: z.string().trim().max(40).optional().nullable(),
  ativo: z.boolean().default(true),
  exibirMetricasNegocio: z.boolean().default(false),
  modalidadeAcordo: z
    .enum([
      "MUTUO_CONVERSIVEL",
      "REVENUE_SHARE",
      "EMPRESTIMO_RETORNO_FIXO",
      "PARTICIPACAO",
    ])
    .default("MUTUO_CONVERSIVEL"),
  percentualParticipacao: z.union([z.string(), z.number()]).optional().nullable(),
  percentualRevenueShare: z.union([z.string(), z.number()]).optional().nullable(),
  taxaRetornoFixo: z.union([z.string(), z.number()]).optional().nullable(),
  metaPaybackValor: z.union([z.string(), z.number()]).optional().nullable(),
  dataInicioAcordo: z.string().trim().optional().nullable(),
  resumoCondicoes: z.string().trim().max(5000).optional().nullable(),
  password: z
    .string()
    .min(8, "A senha inicial deve ter pelo menos 8 caracteres.")
    .max(128)
    .optional()
    .or(z.literal("")),
});

export async function GET() {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const [investors, allExpenses, sharedDocsCount, milestonesCount] =
      await Promise.all([
        prisma.investor.findMany({
          orderBy: [{ ativo: "desc" }, { createdAt: "desc" }],
          select: {
            id: true,
            nome: true,
            email: true,
            documento: true,
            telefone: true,
            ativo: true,
            exibirMetricasNegocio: true,
            ultimoAcessoEm: true,
            modalidadeAcordo: true,
            percentualParticipacao: true,
            percentualRevenueShare: true,
            taxaRetornoFixo: true,
            metaPaybackValor: true,
            dataInicioAcordo: true,
            resumoCondicoes: true,
            createdAt: true,
            updatedAt: true,
            aportes: {
              select: {
                valor: true,
                status: true,
              },
            },
            repasses: {
              select: {
                valor: true,
              },
            },
            _count: {
              select: {
                aportes: true,
                aplicacoes: true,
                repasses: true,
                documentos: true,
              },
            },
          },
        }),
        prisma.investorExpense.findMany({
          select: {
            id: true,
            investorId: true,
            valor: true,
            visivelNoPortal: true,
          },
        }),
        prisma.investorDocument.count({
          where: { investorId: null },
        }),
        prisma.operationalMilestone.count(),
      ]);

    const directExpensesByInvestor = new Map<string, number>();
    let totalAplicado = 0;
    let generalExpensesCount = 0;
    let generalExpensesTotal = 0;

    for (const exp of allExpenses) {
      const v = decimalToNumber(exp.valor);
      totalAplicado = roundCurrency(totalAplicado + v);
      if (exp.investorId) {
        directExpensesByInvestor.set(
          exp.investorId,
          roundCurrency((directExpensesByInvestor.get(exp.investorId) ?? 0) + v)
        );
      } else {
        generalExpensesCount += 1;
        generalExpensesTotal = roundCurrency(generalExpensesTotal + v);
      }
    }

    let totalCaptado = 0;
    let totalPrevisto = 0;
    let totalRepassado = 0;

    const formattedInvestors = investors.map((inv) => {
      const aportadoConfirmado = roundCurrency(
        inv.aportes
          .filter((a) => a.status === "CONFIRMADO")
          .reduce((sum, a) => sum + decimalToNumber(a.valor), 0)
      );
      const aportadoPrevisto = roundCurrency(
        inv.aportes
          .filter((a) => a.status === "PREVISTO")
          .reduce((sum, a) => sum + decimalToNumber(a.valor), 0)
      );
      const repassado = roundCurrency(
        inv.repasses.reduce((sum, r) => sum + decimalToNumber(r.valor), 0)
      );
      const aplicadoDireto = directExpensesByInvestor.get(inv.id) ?? 0;

      totalCaptado = roundCurrency(totalCaptado + aportadoConfirmado);
      totalPrevisto = roundCurrency(totalPrevisto + aportadoPrevisto);
      totalRepassado = roundCurrency(totalRepassado + repassado);

      return {
        id: inv.id,
        nome: inv.nome,
        email: inv.email,
        documento: inv.documento,
        telefone: inv.telefone,
        ativo: inv.ativo,
        exibirMetricasNegocio: inv.exibirMetricasNegocio,
        ultimoAcessoEm: inv.ultimoAcessoEm,
        modalidadeAcordo: inv.modalidadeAcordo,
        percentualParticipacao: decimalToNullableNumber(
          inv.percentualParticipacao
        ),
        percentualRevenueShare: decimalToNullableNumber(
          inv.percentualRevenueShare
        ),
        taxaRetornoFixo: decimalToNullableNumber(inv.taxaRetornoFixo),
        metaPaybackValor: decimalToNullableNumber(inv.metaPaybackValor),
        dataInicioAcordo: inv.dataInicioAcordo,
        resumoCondicoes: inv.resumoCondicoes,
        createdAt: inv.createdAt,
        updatedAt: inv.updatedAt,
        totalAportado: aportadoConfirmado,
        totalPrevisto: aportadoPrevisto,
        totalAplicadoDireto: aplicadoDireto,
        totalRepassado: repassado,
        counts: inv._count,
      };
    });

    const saldoEmCaixa = roundCurrency(totalCaptado - totalAplicado);

    return NextResponse.json(
      {
        summary: {
          totalCaptado,
          totalPrevisto,
          totalAplicado,
          generalExpensesTotal,
          saldoEmCaixa,
          totalRepassado,
          totalInvestidores: formattedInvestors.length,
          investidoresAtivos: formattedInvestors.filter((i) => i.ativo).length,
          generalExpensesCount,
          sharedDocsCount,
          milestonesCount,
        },
        investors: formattedInvestors,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/admin/investidores GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao carregar módulo de investidores." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(request: Request) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json().catch(() => null);
    const parsed = createInvestorSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Dados do investidor inválidos.",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const data = parsed.data;

    const rawPassword = data.password?.trim()
      ? data.password.trim()
      : generateStrongPasswordServer(12);
    const passwordHash = hashPassword(rawPassword);

    const percentualParticipacao = parseDecimalInput(
      data.percentualParticipacao,
      { allowZero: true, max: 100 }
    );
    const percentualRevenueShare = parseDecimalInput(
      data.percentualRevenueShare,
      { allowZero: true, max: 100 }
    );
    const taxaRetornoFixo = parseDecimalInput(data.taxaRetornoFixo, {
      allowZero: true,
      max: 9999,
    });
    const metaPaybackValor = parseDecimalInput(data.metaPaybackValor, {
      allowZero: false,
      max: 999_999_999_999,
    });
    const dataInicioAcordo = data.dataInicioAcordo?.trim()
      ? parseDateInputToUTC(data.dataInicioAcordo)
      : null;

    const created = await prisma.investor.create({
      data: {
        nome: data.nome,
        email: data.email,
        documento: data.documento?.trim() || null,
        telefone: data.telefone?.trim() || null,
        passwordHash,
        ativo: data.ativo,
        exibirMetricasNegocio: data.exibirMetricasNegocio,
        modalidadeAcordo: data.modalidadeAcordo,
        percentualParticipacao: percentualParticipacao ?? null,
        percentualRevenueShare: percentualRevenueShare ?? null,
        taxaRetornoFixo: taxaRetornoFixo ?? null,
        metaPaybackValor: metaPaybackValor ?? null,
        dataInicioAcordo,
        resumoCondicoes: data.resumoCondicoes?.trim() || null,
      },
      select: {
        id: true,
        nome: true,
        email: true,
        documento: true,
        telefone: true,
        ativo: true,
        exibirMetricasNegocio: true,
        ultimoAcessoEm: true,
        modalidadeAcordo: true,
        percentualParticipacao: true,
        percentualRevenueShare: true,
        taxaRetornoFixo: true,
        metaPaybackValor: true,
        dataInicioAcordo: true,
        resumoCondicoes: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json(
      {
        investor: {
          ...created,
          percentualParticipacao: decimalToNullableNumber(
            created.percentualParticipacao
          ),
          percentualRevenueShare: decimalToNullableNumber(
            created.percentualRevenueShare
          ),
          taxaRetornoFixo: decimalToNullableNumber(created.taxaRetornoFixo),
          metaPaybackValor: decimalToNullableNumber(created.metaPaybackValor),
        },
        generatedPassword: rawPassword,
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Já existe um investidor cadastrado com este e-mail." },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error("[api/admin/investidores POST] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao cadastrar investidor." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
