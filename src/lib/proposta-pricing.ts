import type { PlanTier, PropostaFaixa, PropostaStatus } from "@prisma/client";
import { formatBRL, formatDateBR } from "@/lib/format";

export interface ServicoOpcionalCatalogo {
  id: string;
  titulo: string;
  descricao: string;
  referenciaPreco: string;
  valorPadraoCents: number | null;
  sobConsultaPadrao: boolean;
}

export interface ServicoOpcionalItem {
  id: string;
  titulo: string;
  descricao?: string;
  referenciaPreco?: string;
  valorCents: number | null;
  sobConsulta: boolean;
}

export interface PropostaCalculoInput {
  quantidadeMedicos: number;
  clinicaFundadora?: boolean;
  setupFinalOverrideCents?: number | null;
  mensalidadeFinalOverrideCents?: number | null;
  servicosOpcionais?: ServicoOpcionalItem[];
}

export interface PropostaCalculoResultado {
  quantidadeMedicos: number;
  faixa: PropostaFaixa;
  faixaLabel: string;
  faixaRangeLabel: string;
  clinicaFundadora: boolean;
  setupTabelaCents: number;
  setupComDescontoFundadoraCents: number;
  setupFinalCents: number;
  descontoSetupCents: number;
  descontoSetupPercent: number;
  setupParcela3xCents: number;
  mensalidadeBaseCents: number;
  mensalidadeFinalCents: number;
  valorMedioPorMedicoCents: number;
  totalOpcionaisCents: number;
  temOpcionalSobConsulta: boolean;
  setupSobNegociacaoManual: boolean;
  mensalidadeSobNegociacaoManual: boolean;
  formulaMensalidade: string;
  resumoFormatado: {
    faixaCompleta: string;
    setupTabela: string;
    setupFinal: string;
    setupParcela3x: string;
    mensalidadeBase: string;
    mensalidadeFinal: string;
    valorMedioPorMedico: string;
    totalOpcionais: string;
  };
}

export interface PlanoOficialRow {
  faixa: PropostaFaixa;
  nome: string;
  medicos: string;
  setupCents: number;
  setupLabel: string;
  mensalidadeBaseLabel: string;
  adicionalMedicoLabel: string;
  destaque: string;
}

export const TABELA_PLANOS_OFICIAL: readonly PlanoOficialRow[] = [
  {
    faixa: "PEQUENA",
    nome: "Pequena",
    medicos: "1 a 2 médicos",
    setupCents: 180_000,
    setupLabel: "R$ 1.800,00",
    mensalidadeBaseLabel: "R$ 790,00/mês",
    adicionalMedicoLabel: "Incluso até 2 médicos",
    destaque: "Consultórios e clínicas enxutas",
  },
  {
    faixa: "MEDIA",
    nome: "Média",
    medicos: "3 a 6 médicos",
    setupCents: 320_000,
    setupLabel: "R$ 3.200,00",
    mensalidadeBaseLabel: "R$ 1.290,00/mês (3 méd.)",
    adicionalMedicoLabel: "+ R$ 190,00 / médico",
    destaque: "Clínicas em expansão",
  },
  {
    faixa: "GRANDE",
    nome: "Grande",
    medicos: "7 a 15 médicos",
    setupCents: 550_000,
    setupLabel: "R$ 5.500,00",
    mensalidadeBaseLabel: "R$ 2.690,00/mês (7 méd.)",
    adicionalMedicoLabel: "+ R$ 160,00 / médico",
    destaque: "Centros médicos multidisciplinares",
  },
  {
    faixa: "ENTERPRISE",
    nome: "Enterprise",
    medicos: "Acima de 15 médicos",
    setupCents: 750_000,
    setupLabel: "A partir de R$ 7.500,00",
    mensalidadeBaseLabel: "R$ 3.970,00/mês (15 méd.)",
    adicionalMedicoLabel: "+ R$ 140,00 / médico",
    destaque: "Grupos clínicos e redes",
  },
] as const;

export const SERVICOS_OPCIONAIS_CATALOGO: readonly ServicoOpcionalCatalogo[] = [
  {
    id: "migracao_base",
    titulo: "Migração assistida de planilhas ou base cadastral anterior",
    descricao:
      "Importação supervisionada, saneamento de cadastros e validação de histórico de pacientes.",
    referenciaPreco: "R$ 600,00 a R$ 1.200,00",
    valorPadraoCents: 90_000,
    sobConsultaPadrao: false,
  },
  {
    id: "treinamento_extra",
    titulo: "Sessão extra de treinamento / reciclagem",
    descricao:
      "Capacitação adicional ao vivo para novos profissionais, recepção ou reciclagem operacional.",
    referenciaPreco: "R$ 350,00 / sessão",
    valorPadraoCents: 35_000,
    sobConsultaPadrao: false,
  },
  {
    id: "personalizacao_pdf",
    titulo: "Personalização de relatórios/PDFs clínicos ou novos formulários",
    descricao:
      "Criação ou adaptação sob medida de documentos clínicos, termos ou modelos de prescrição.",
    referenciaPreco: "R$ 450,00 a R$ 900,00",
    valorPadraoCents: 60_000,
    sobConsultaPadrao: false,
  },
  {
    id: "app_proprio",
    titulo: "Aplicativo publicado com ícone próprio exclusivo nas lojas",
    descricao:
      "Publicação white-label dedicada com identidade visual própria na Apple App Store e Google Play.",
    referenciaPreco: "Sob consulta",
    valorPadraoCents: null,
    sobConsultaPadrao: true,
  },
] as const;

export const FORMAS_PAGAMENTO_SETUP = [
  "PIX",
  "Cartão até 3x",
  "Boleto",
  "PIX ou Cartão em até 3x sem juros",
  "Boleto em até 3x (condição Fundadora)",
] as const;

export const PROPOSTA_FAIXA_META: Record<
  PropostaFaixa,
  { label: string; range: string; badgeClass: string }
> = {
  PEQUENA: {
    label: "Pequena",
    range: "1 a 2 médicos",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  MEDIA: {
    label: "Média",
    range: "3 a 6 médicos",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  GRANDE: {
    label: "Grande",
    range: "7 a 15 médicos",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  ENTERPRISE: {
    label: "Enterprise",
    range: "Acima de 15 médicos",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
};

export const PROPOSTA_STATUS_META: Record<
  PropostaStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  RASCUNHO: {
    label: "Rascunho",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    dotClass: "bg-slate-400",
  },
  ENVIADA: {
    label: "Enviada",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    dotClass: "bg-sky-500",
  },
  ACEITA: {
    label: "Aceita",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotClass: "bg-emerald-500",
  },
  RECUSADA: {
    label: "Recusada",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    dotClass: "bg-rose-500",
  },
  EXPIRADA: {
    label: "Expirada",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
  },
};

export function mapPlanTierToFaixa(tier: PlanTier): PropostaFaixa {
  switch (tier) {
    case "SMALL":
      return "PEQUENA";
    case "MEDIUM":
      return "MEDIA";
    case "LARGE":
      return "GRANDE";
    case "ENTERPRISE":
      return "ENTERPRISE";
  }
}

export function mapFaixaToPlanTier(faixa: PropostaFaixa): PlanTier {
  switch (faixa) {
    case "PEQUENA":
      return "SMALL";
    case "MEDIA":
      return "MEDIUM";
    case "GRANDE":
      return "LARGE";
    case "ENTERPRISE":
      return "ENTERPRISE";
  }
}

/**
 * Calculadora exata da Tabela Oficial FRdoc 2.0 (valores inteiros em centavos BRL).
 * Secretárias, recepção e diretoria administrativa são sempre inclusas sem custo adicional.
 */
export function calcularPropostaFRdoc(
  input: PropostaCalculoInput
): PropostaCalculoResultado {
  const medicos = Math.max(
    1,
    Math.min(
      500,
      Math.trunc(Number.isFinite(input.quantidadeMedicos) ? input.quantidadeMedicos : 1)
    )
  );
  const clinicaFundadora = Boolean(input.clinicaFundadora);

  let faixa: PropostaFaixa;
  let faixaLabel: string;
  let faixaRangeLabel: string;
  let setupTabelaCents: number;
  let mensalidadeBaseCents: number;
  let formulaMensalidade: string;

  if (medicos <= 2) {
    faixa = "PEQUENA";
    faixaLabel = "Pequena";
    faixaRangeLabel = "1 a 2 médicos";
    setupTabelaCents = 180_000; // R$ 1.800,00
    mensalidadeBaseCents = 79_000; // R$ 790,00
    formulaMensalidade = "Valor fixo de R$ 790,00/mês (1 a 2 médicos com agenda ativa)";
  } else if (medicos <= 6) {
    faixa = "MEDIA";
    faixaLabel = "Média";
    faixaRangeLabel = "3 a 6 médicos";
    setupTabelaCents = 320_000; // R$ 3.200,00
    const extra = medicos - 3;
    mensalidadeBaseCents = 129_000 + extra * 19_000;
    formulaMensalidade =
      extra === 0
        ? "Base R$ 1.290,00/mês (3 médicos)"
        : `Base R$ 1.290,00 + ${extra} × R$ 190,00`;
  } else if (medicos <= 15) {
    faixa = "GRANDE";
    faixaLabel = "Grande";
    faixaRangeLabel = "7 a 15 médicos";
    setupTabelaCents = 550_000; // R$ 5.500,00
    const extra = medicos - 7;
    mensalidadeBaseCents = 269_000 + extra * 16_000;
    formulaMensalidade =
      extra === 0
        ? "Base R$ 2.690,00/mês (7 médicos)"
        : `Base R$ 2.690,00 + ${extra} × R$ 160,00`;
  } else {
    faixa = "ENTERPRISE";
    faixaLabel = "Enterprise";
    faixaRangeLabel = "Acima de 15 médicos";
    setupTabelaCents = 750_000; // A partir de R$ 7.500,00
    const extra = medicos - 15;
    mensalidadeBaseCents = 397_000 + extra * 14_000;
    formulaMensalidade = `Base R$ 3.970,00 (15 médicos) + ${extra} × R$ 140,00`;
  }

  const setupComDescontoFundadoraCents = Math.round(setupTabelaCents / 2);
  const setupCalculadoCents = clinicaFundadora
    ? setupComDescontoFundadoraCents
    : setupTabelaCents;

  const hasSetupOverride =
    typeof input.setupFinalOverrideCents === "number" &&
    Number.isFinite(input.setupFinalOverrideCents) &&
    input.setupFinalOverrideCents >= 0;
  const setupFinalCents = hasSetupOverride
    ? Math.round(input.setupFinalOverrideCents!)
    : setupCalculadoCents;

  const hasMensalidadeOverride =
    typeof input.mensalidadeFinalOverrideCents === "number" &&
    Number.isFinite(input.mensalidadeFinalOverrideCents) &&
    input.mensalidadeFinalOverrideCents >= 0;
  const mensalidadeFinalCents = hasMensalidadeOverride
    ? Math.round(input.mensalidadeFinalOverrideCents!)
    : mensalidadeBaseCents;

  const descontoSetupCents = Math.max(0, setupTabelaCents - setupFinalCents);
  const descontoSetupPercent =
    setupTabelaCents > 0
      ? Math.round((descontoSetupCents / setupTabelaCents) * 100)
      : 0;

  const setupParcela3xCents = Math.round(setupFinalCents / 3);
  const valorMedioPorMedicoCents = Math.round(mensalidadeFinalCents / medicos);

  const opcionais = Array.isArray(input.servicosOpcionais)
    ? input.servicosOpcionais
    : [];

  let totalOpcionaisCents = 0;
  let temOpcionalSobConsulta = false;
  for (const item of opcionais) {
    if (item.sobConsulta || item.valorCents === null) {
      temOpcionalSobConsulta = true;
    } else if (Number.isFinite(item.valorCents) && item.valorCents > 0) {
      totalOpcionaisCents += Math.round(item.valorCents);
    }
  }

  const totalOpcionaisLabel =
    totalOpcionaisCents > 0 && temOpcionalSobConsulta
      ? `${formatBRL(totalOpcionaisCents)} + item sob consulta`
      : totalOpcionaisCents > 0
        ? formatBRL(totalOpcionaisCents)
        : temOpcionalSobConsulta
          ? "Sob consulta"
          : "Nenhum opcional selecionado";

  return {
    quantidadeMedicos: medicos,
    faixa,
    faixaLabel,
    faixaRangeLabel,
    clinicaFundadora,
    setupTabelaCents,
    setupComDescontoFundadoraCents,
    setupFinalCents,
    descontoSetupCents,
    descontoSetupPercent,
    setupParcela3xCents,
    mensalidadeBaseCents,
    mensalidadeFinalCents,
    valorMedioPorMedicoCents,
    totalOpcionaisCents,
    temOpcionalSobConsulta,
    setupSobNegociacaoManual: setupFinalCents !== setupCalculadoCents,
    mensalidadeSobNegociacaoManual: mensalidadeFinalCents !== mensalidadeBaseCents,
    formulaMensalidade,
    resumoFormatado: {
      faixaCompleta: `${faixaLabel} (${faixaRangeLabel})`,
      setupTabela: formatBRL(setupTabelaCents),
      setupFinal: formatBRL(setupFinalCents),
      setupParcela3x: formatBRL(setupParcela3xCents),
      mensalidadeBase: formatBRL(mensalidadeBaseCents),
      mensalidadeFinal: formatBRL(mensalidadeFinalCents),
      valorMedioPorMedico: formatBRL(valorMedioPorMedicoCents),
      totalOpcionais: totalOpcionaisLabel,
    },
  };
}

export interface ReferenciaMedicosRow {
  medicos: number;
  faixa: PropostaFaixa;
  faixaLabel: string;
  setupCents: number;
  mensalidadeCents: number;
  mediaPorMedicoCents: number;
}

export function getReferenciaMedicosTable(): ReferenciaMedicosRow[] {
  const rows: ReferenciaMedicosRow[] = [];
  for (let m = 1; m <= 15; m++) {
    const calc = calcularPropostaFRdoc({ quantidadeMedicos: m });
    rows.push({
      medicos: m,
      faixa: calc.faixa,
      faixaLabel: calc.faixaLabel,
      setupCents: calc.setupTabelaCents,
      mensalidadeCents: calc.mensalidadeBaseCents,
      mediaPorMedicoCents: calc.valorMedioPorMedicoCents,
    });
  }
  return rows;
}

export function computeValidadeDate(
  dataEmissao: Date | string,
  validadeDias: number
): Date {
  const base = typeof dataEmissao === "string" ? new Date(dataEmissao) : dataEmissao;
  const days = Math.max(1, Math.trunc(validadeDias || 15));
  return new Date(
    Date.UTC(
      base.getUTCFullYear(),
      base.getUTCMonth(),
      base.getUTCDate() + days,
      12,
      0,
      0
    )
  );
}

export function normalizeServicosOpcionais(raw: unknown): ServicoOpcionalItem[] {
  if (!Array.isArray(raw)) return [];
  const result: ServicoOpcionalItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const id = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : null;
    const titulo =
      typeof obj.titulo === "string" && obj.titulo.trim() ? obj.titulo.trim() : null;
    if (!id || !titulo) continue;
    const sobConsulta = Boolean(obj.sobConsulta);
    const valorNum =
      typeof obj.valorCents === "number" && Number.isFinite(obj.valorCents)
        ? Math.max(0, Math.round(obj.valorCents))
        : null;
    result.push({
      id,
      titulo,
      descricao: typeof obj.descricao === "string" ? obj.descricao : undefined,
      referenciaPreco:
        typeof obj.referenciaPreco === "string" ? obj.referenciaPreco : undefined,
      valorCents: sobConsulta ? null : valorNum,
      sobConsulta,
    });
  }
  return result;
}

export function extractSetupInstallmentsFromForma(forma: string): number {
  const match = /(\d+)\s*x/i.exec(forma || "");
  if (match) {
    const n = Number.parseInt(match[1], 10);
    if (Number.isFinite(n) && n >= 1 && n <= 12) return n;
  }
  return 1;
}

export interface PropostaWhatsAppParams {
  numero: string;
  clinicaNome: string;
  responsavelNome: string;
  faixa: PropostaFaixa;
  quantidadeMedicos: number;
  clinicaFundadora: boolean;
  setupTabela: number;
  setupFinal: number;
  mensalidadeFinal: number;
  formaPagamentoSetup: string;
  diaVencimento: number;
  dataEmissao: Date | string;
  validadeDias: number;
  servicosOpcionais?: ServicoOpcionalItem[];
}

export function buildPropostaWhatsAppMessage(
  params: PropostaWhatsAppParams
): string {
  const firstName =
    params.responsavelNome.trim().split(/\s+/)[0] || params.responsavelNome;
  const faixaMeta = PROPOSTA_FAIXA_META[params.faixa];
  const validadeDate = computeValidadeDate(params.dataEmissao, params.validadeDias);
  const mediaMedico = Math.round(
    params.mensalidadeFinal / Math.max(1, params.quantidadeMedicos)
  );
  const medicosLabel =
    params.quantidadeMedicos === 1
      ? "1 médico com agenda ativa"
      : `${params.quantidadeMedicos} médicos com agenda ativa`;

  const setupLine = params.clinicaFundadora
    ? `• *Implantação / Setup (pagamento único):* ~${formatBRL(params.setupTabela)}~ *${formatBRL(params.setupFinal)}* (Condição Clínica Fundadora — 50% OFF, ${params.formaPagamentoSetup}, fidelidade 12 meses)`
    : `• *Implantação / Setup (pagamento único):* *${formatBRL(params.setupFinal)}* (${params.formaPagamentoSetup})`;

  const opcionais = params.servicosOpcionais ?? [];
  const opcionaisBlock =
    opcionais.length > 0
      ? `\n• *Opcionais incluídos:* ${opcionais
          .map((o) =>
            o.sobConsulta || o.valorCents === null
              ? `${o.titulo} (Sob consulta)`
              : `${o.titulo} (${formatBRL(o.valorCents)})`
          )
          .join("; ")}`
      : "";

  return (
    `Olá, ${firstName}! Tudo bem?\n\n` +
    `Conforme conversamos, segue em anexo a *Proposta Comercial FRdoc 2.0* (${params.numero}) preparada especialmente para a *${params.clinicaNome}*.\n\n` +
    `*Resumo das condições:*\n` +
    `• *Plano:* ${faixaMeta.label} — ${medicosLabel} (recepção e diretoria inclusas sem custo adicional)\n` +
    `${setupLine}\n` +
    `• *Mensalidade (tudo incluso):* *${formatBRL(params.mensalidadeFinal)}/mês* · Vencimento todo dia ${String(params.diaVencimento).padStart(2, "0")} · Média ${formatBRL(mediaMedico)}/médico` +
    `${opcionaisBlock}\n` +
    `• *Validade:* ${params.validadeDias} dias corridos (até ${formatDateBR(validadeDate)})\n\n` +
    `A assinatura mensal reúne tudo em um único boleto mensal, sem cobranças avulsas: Painel Web completo + App oficial Android/iOS para pacientes + servidor dedicado isolado, backups e suporte (implantação turnkey em 5 a 10 dias úteis).\n\n` +
    `Fico à disposição para tirarmos qualquer dúvida ou alinharmos o início da implantação!`
  );
}
