import type { PlanTier, PropostaFaixa, PropostaStatus } from "@prisma/client";
import { formatBRL, formatDateBR } from "@/lib/format";
import type { OfficialPlanCode } from "@/lib/pricing";

export type PlanoComercialCodigo = OfficialPlanCode;
export type ModalidadeCobranca = "MENSAL" | "ANUAL";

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
  modalidade?: ModalidadeCobranca;
  /**
   * Persistido no campo `clinicaFundadora` do banco por compatibilidade sem migration.
   * Representa a Condição Especial "Abertura / Primeiras 5 Clínicas" (setup R$ 0,00 no plano mensal).
   */
  clinicaFundadora?: boolean;
  /** Override manual do Setup do plano base (antes do FRdoc Plus). */
  setupFinalOverrideCents?: number | null;
  /** Override manual da Mensalidade do plano base (antes do FRdoc Plus). */
  mensalidadeFinalOverrideCents?: number | null;
  /** Módulo adicional comercial opcional FRdoc Plus (Recepção & Triagem WhatsApp Oficial). */
  frdocPlusEnabled?: boolean;
  frdocPlusMonthlyCents?: number | null;
  frdocPlusSetupCents?: number | null;
  servicosOpcionais?: ServicoOpcionalItem[];
}

export interface PropostaCalculoResultado {
  quantidadeMedicos: number;
  planoCodigo: PlanoComercialCodigo;
  faixa: PropostaFaixa;
  faixaLabel: string;
  faixaRangeLabel: string;
  modalidade: ModalidadeCobranca;
  isEnterprise: boolean;
  clinicaFundadora: boolean;
  condicaoAbertura: boolean;
  setupIsento: boolean;
  setupSobConsulta: boolean;
  mensalidadeSobConsulta: boolean;
  anualSobConsulta: boolean;
  setupTabelaCents: number;
  /** Setup final somente do plano base (sem FRdoc Plus). */
  setupPlanoFinalCents: number;
  /** Setup final consolidado (setupPlanoFinalCents + frdocPlusSetupCents). */
  setupFinalCents: number;
  descontoSetupCents: number;
  descontoSetupPercent: number;
  setupParcela3xCents: number;
  mensalidadeBaseCents: number;
  /** Mensalidade final somente do plano base (sem FRdoc Plus). */
  mensalidadePlanoFinalCents: number;
  /** Mensalidade final consolidada (mensalidadePlanoFinalCents + frdocPlusMonthlyCents). */
  mensalidadeFinalCents: number;
  frdocPlusEnabled: boolean;
  frdocPlusMonthlyCents: number;
  frdocPlusSetupCents: number;
  valorAnualTabelaCents: number;
  valorAnualPlanoFinalCents: number;
  valorAnualFinalCents: number;
  valorMedioPorMedicoCents: number;
  totalOpcionaisCents: number;
  temOpcionalSobConsulta: boolean;
  setupSobNegociacaoManual: boolean;
  mensalidadeSobNegociacaoManual: boolean;
  formulaMensalidade: string;
  resumoFormatado: {
    faixaCompleta: string;
    setupTabela: string;
    setupPlanoFinal: string;
    setupFinal: string;
    setupParcela3x: string;
    mensalidadeBase: string;
    mensalidadePlanoFinal: string;
    mensalidadeFinal: string;
    frdocPlusMonthly: string;
    frdocPlusSetup: string;
    valorAnualTabela: string;
    valorAnualFinal: string;
    valorMedioPorMedico: string;
    totalOpcionais: string;
  };
}

export interface PlanoOficialRow {
  codigo: PlanoComercialCodigo;
  faixa: PropostaFaixa;
  nome: string;
  medicos: string;
  minMedicos: number;
  maxMedicos: number | null;
  setupCents: number;
  setupLabel: string;
  mensalidadeCents: number;
  mensalidadeLabel: string;
  anualCents: number;
  anualLabel: string;
  anualParcelasLabel: string;
  sobConsulta: boolean;
  destaque: string;
  badgeClass: string;
}

export const TABELA_PLANOS_OFICIAL: readonly PlanoOficialRow[] = [
  {
    codigo: "SOLO",
    faixa: "PEQUENA",
    nome: "Solo",
    medicos: "1 médico ativo",
    minMedicos: 1,
    maxMedicos: 1,
    setupCents: 49_000,
    setupLabel: "R$ 490,00",
    mensalidadeCents: 49_000,
    mensalidadeLabel: "R$ 490,00/mês",
    anualCents: 588_000,
    anualLabel: "R$ 5.880,00/ano",
    anualParcelasLabel: "12x R$ 490,00",
    sobConsulta: false,
    destaque: "Consultório individual",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  {
    codigo: "ESSENCIAL",
    faixa: "PEQUENA",
    nome: "Essencial",
    medicos: "2 a 3 médicos ativos",
    minMedicos: 2,
    maxMedicos: 3,
    setupCents: 79_000,
    setupLabel: "R$ 790,00",
    mensalidadeCents: 89_000,
    mensalidadeLabel: "R$ 890,00/mês",
    anualCents: 1_068_000,
    anualLabel: "R$ 10.680,00/ano",
    anualParcelasLabel: "12x R$ 890,00",
    sobConsulta: false,
    destaque: "Clínicas enxutas e consultórios associados",
    badgeClass: "bg-cyan-50 text-cyan-800 border-cyan-200",
  },
  {
    codigo: "PRO",
    faixa: "MEDIA",
    nome: "Pro",
    medicos: "4 a 7 médicos ativos",
    minMedicos: 4,
    maxMedicos: 7,
    setupCents: 119_000,
    setupLabel: "R$ 1.190,00",
    mensalidadeCents: 149_000,
    mensalidadeLabel: "R$ 1.490,00/mês",
    anualCents: 1_788_000,
    anualLabel: "R$ 17.880,00/ano",
    anualParcelasLabel: "12x R$ 1.490,00",
    sobConsulta: false,
    destaque: "Clínicas em expansão",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  {
    codigo: "PRIME",
    faixa: "GRANDE",
    nome: "Prime",
    medicos: "8 a 15 médicos ativos",
    minMedicos: 8,
    maxMedicos: 15,
    setupCents: 189_000,
    setupLabel: "R$ 1.890,00",
    mensalidadeCents: 269_000,
    mensalidadeLabel: "R$ 2.690,00/mês",
    anualCents: 3_228_000,
    anualLabel: "R$ 32.280,00/ano",
    anualParcelasLabel: "12x R$ 2.690,00",
    sobConsulta: false,
    destaque: "Centros médicos multidisciplinares",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  {
    codigo: "ENTERPRISE",
    faixa: "ENTERPRISE",
    nome: "Enterprise",
    medicos: "Acima de 15 médicos ativos",
    minMedicos: 16,
    maxMedicos: null,
    setupCents: 0,
    setupLabel: "Sob consulta",
    mensalidadeCents: 0,
    mensalidadeLabel: "Sob consulta",
    anualCents: 0,
    anualLabel: "Sob consulta",
    anualParcelasLabel: "Sob consulta",
    sobConsulta: true,
    destaque: "Grupos clínicos e redes",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
] as const;

export const PLANO_COMERCIAL_BY_CODE: Record<
  PlanoComercialCodigo,
  PlanoOficialRow
> = {
  SOLO: TABELA_PLANOS_OFICIAL[0],
  ESSENCIAL: TABELA_PLANOS_OFICIAL[1],
  PRO: TABELA_PLANOS_OFICIAL[2],
  PRIME: TABELA_PLANOS_OFICIAL[3],
  ENTERPRISE: TABELA_PLANOS_OFICIAL[4],
};

export const ESCOPO_INCLUSO_TODOS_PLANOS: readonly {
  titulo: string;
  resumo: string;
}[] = [
  {
    titulo: "Ambiente próprio (<clinica>.frdoc.com.br)",
    resumo:
      "Instância dedicada e banco de dados isolado com endereço exclusivo e certificado SSL.",
  },
  {
    titulo: "PWA instalável do paciente",
    resumo:
      "Aplicativo web instalável na tela inicial (Android e iPhone) com a identidade da clínica, sem depender de lojas.",
  },
  {
    titulo: "Backup diário criptografado",
    resumo:
      "Rotina automatizada diária em armazenamento externo criptografado, alinhada à LGPD e CFM.",
  },
  {
    titulo: "Suporte técnico incluso",
    resumo:
      "Atendimento técnico direto para a equipe médica, recepção e administração sem cobranças avulsas.",
  },
  {
    titulo: "Sem taxas extras por paciente",
    resumo:
      "Cadastro ilimitado de pacientes, prontuários e usuários de recepção/diretoria inclusos sem custo adicional.",
  },
] as const;

export const GARANTIA_COMERCIAL_15_DIAS = {
  titulo: "Garantia Comercial de 15 Dias",
  subtitulo: "Cancelamento sem burocracia com reembolso integral",
  descricao:
    "Sua clínica inicia com implantação completa e ambiente próprio desde o primeiro dia. Caso a equipe não se adapte dentro de 15 (quinze) dias corridos, garantimos cancelamento imediato e reembolso integral (100%) dos valores pagos.",
} as const;

export const CONDICAO_ABERTURA_META = {
  titulo: "Condição Especial — Abertura / Primeiras 5 Clínicas",
  curto: "Abertura · Primeiras 5",
  descricao:
    "Zera a taxa de implantação (Setup R$ 0,00) na modalidade Mensal em troca de depoimento e autorização de referência comercial. A mensalidade permanece cheia (sem desconto na assinatura mensal).",
} as const;

export const FRDOC_PLUS_META = {
  titulo: "Módulo Adicional — FRdoc Plus (Recepção & Triagem WhatsApp Oficial)",
  itemIncluso: "Módulo FRdoc Plus (Recepção & Triagem WhatsApp Oficial)",
  escopoResumo:
    "Recepção clínica, triagem automatizada e organização de atendimentos via WhatsApp Business Oficial (Meta Cloud API) integrados à rotina da clínica.",
  notaMetaCurta:
    "Respostas na janela de 24h são isentas; eventuais tarifas de templates ativos da API oficial da Meta são pagas diretamente pela clínica à Meta.",
} as const;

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
] as const;

export const FORMAS_PAGAMENTO_SETUP_MENSAL = [
  "PIX ou Cartão em até 3x",
  "Cartão em até 3x",
  "Boleto em até 3x",
  "PIX à vista",
  "Boleto à vista",
] as const;

export const FORMAS_PAGAMENTO_SETUP_ANUAL = [
  "Plano Anual — 12x mensais (Setup Isento)",
  "Plano Anual — Pagamento único anual (Setup Isento)",
] as const;

export const FORMA_PAGAMENTO_SETUP_ABERTURA =
  "Isento — Condição Abertura (Primeiras 5 Clínicas)" as const;

export const FORMAS_PAGAMENTO_SETUP = [
  ...FORMAS_PAGAMENTO_SETUP_MENSAL,
  ...FORMAS_PAGAMENTO_SETUP_ANUAL,
  FORMA_PAGAMENTO_SETUP_ABERTURA,
] as const;

/**
 * Fallback seguro para enums legados (PEQUENA, MEDIA, GRANDE, ENTERPRISE) no banco.
 * Prefira `resolvePlanoComercial(quantidadeMedicos, faixa)` sempre que a quantidade de médicos existir.
 */
export const PROPOSTA_FAIXA_META: Record<
  PropostaFaixa,
  { label: string; range: string; badgeClass: string }
> = {
  PEQUENA: {
    label: "Solo / Essencial",
    range: "1 a 3 médicos ativos",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  MEDIA: {
    label: "Pro",
    range: "4 a 7 médicos ativos",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  GRANDE: {
    label: "Prime",
    range: "8 a 15 médicos ativos",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  ENTERPRISE: {
    label: "Enterprise",
    range: "Acima de 15 médicos ativos",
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

/**
 * Resolve o plano oficial (Solo, Essencial, Pro, Prime, Enterprise) com retrocompatibilidade
 * total para registros salvos no banco com os enums antigos (PEQUENA, MEDIA, GRANDE, ENTERPRISE).
 */
export function resolvePlanoComercial(
  quantidadeMedicos: number | null | undefined,
  faixaLegacy?: PropostaFaixa | string | null
): PlanoOficialRow {
  if (
    typeof quantidadeMedicos === "number" &&
    Number.isFinite(quantidadeMedicos) &&
    quantidadeMedicos >= 1
  ) {
    const m = Math.trunc(quantidadeMedicos);
    if (m === 1) return PLANO_COMERCIAL_BY_CODE.SOLO;
    if (m <= 3) return PLANO_COMERCIAL_BY_CODE.ESSENCIAL;
    if (m <= 7) return PLANO_COMERCIAL_BY_CODE.PRO;
    if (m <= 15) return PLANO_COMERCIAL_BY_CODE.PRIME;
    return PLANO_COMERCIAL_BY_CODE.ENTERPRISE;
  }

  const norm = String(faixaLegacy ?? "")
    .trim()
    .toUpperCase();
  if (norm === "SOLO") return PLANO_COMERCIAL_BY_CODE.SOLO;
  if (norm === "ESSENCIAL") return PLANO_COMERCIAL_BY_CODE.ESSENCIAL;
  if (norm === "PRO" || norm === "MEDIA" || norm === "MÉDIA") {
    return PLANO_COMERCIAL_BY_CODE.PRO;
  }
  if (norm === "PRIME" || norm === "GRANDE") {
    return PLANO_COMERCIAL_BY_CODE.PRIME;
  }
  if (norm === "ENTERPRISE") return PLANO_COMERCIAL_BY_CODE.ENTERPRISE;
  return PLANO_COMERCIAL_BY_CODE.SOLO;
}

export function inferModalidadeCobranca(
  formaPagamentoSetup?: string | null
): ModalidadeCobranca {
  const raw = (formaPagamentoSetup ?? "").trim();
  if (/plano\s+anual|modalidade\s+anual|anual\s*[—–-]|anual.*isento/i.test(raw)) {
    return "ANUAL";
  }
  return "MENSAL";
}

/**
 * Detecta propostas legadas salvas antes da nova tabela que tinham
 * desconto parcial (antigo 50% OFF de Clínica Fundadora) no setup.
 */
export function isLegacyFundadoraDescontoParcial(
  clinicaFundadora: boolean,
  setupTabelaCents: number,
  setupFinalCents: number
): boolean {
  return (
    Boolean(clinicaFundadora) &&
    setupFinalCents > 0 &&
    setupTabelaCents > setupFinalCents
  );
}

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
 * Calculadora exata da Nova Tabela Oficial de Planos FRdoc (valores inteiros em centavos BRL).
 * - Solo (1 médico): Setup R$ 490 | Mensalidade R$ 490/mês | Anual (Setup isento) R$ 5.880/ano
 * - Essencial (2 a 3 médicos): Setup R$ 790 | Mensalidade R$ 890/mês | Anual (Setup isento) R$ 10.680/ano
 * - Pro (4 a 7 médicos): Setup R$ 1.190 | Mensalidade R$ 1.490/mês | Anual (Setup isento) R$ 17.880/ano
 * - Prime (8 a 15 médicos): Setup R$ 1.890 | Mensalidade R$ 2.690/mês | Anual (Setup isento) R$ 32.280/ano
 * - Enterprise (Acima de 15 médicos): Sob consulta (com valores editáveis/customizáveis)
 */
export function calcularPropostaFRdoc(
  input: PropostaCalculoInput
): PropostaCalculoResultado {
  const medicos = Math.max(
    1,
    Math.min(
      500,
      Math.trunc(
        Number.isFinite(input.quantidadeMedicos) ? input.quantidadeMedicos : 1
      )
    )
  );
  const modalidade: ModalidadeCobranca =
    input.modalidade === "ANUAL" ? "ANUAL" : "MENSAL";
  const condicaoAbertura =
    modalidade === "MENSAL" && Boolean(input.clinicaFundadora);
  const clinicaFundadora = condicaoAbertura;

  const plano = resolvePlanoComercial(medicos);
  const isEnterprise = plano.codigo === "ENTERPRISE";

  const setupTabelaCents = plano.setupCents;
  const mensalidadeBaseCents = plano.mensalidadeCents;
  const setupIsento = modalidade === "ANUAL" || condicaoAbertura;

  const setupCalculadoCents = setupIsento ? 0 : setupTabelaCents;

  const hasSetupOverride =
    typeof input.setupFinalOverrideCents === "number" &&
    Number.isFinite(input.setupFinalOverrideCents) &&
    input.setupFinalOverrideCents >= 0;
  const setupPlanoFinalCents = hasSetupOverride
    ? Math.round(input.setupFinalOverrideCents!)
    : setupCalculadoCents;

  const hasMensalidadeOverride =
    typeof input.mensalidadeFinalOverrideCents === "number" &&
    Number.isFinite(input.mensalidadeFinalOverrideCents) &&
    input.mensalidadeFinalOverrideCents >= 0;
  const mensalidadePlanoFinalCents = hasMensalidadeOverride
    ? Math.round(input.mensalidadeFinalOverrideCents!)
    : mensalidadeBaseCents;

  const frdocPlusEnabled = Boolean(input.frdocPlusEnabled);
  const frdocPlusMonthlyCents =
    frdocPlusEnabled &&
    typeof input.frdocPlusMonthlyCents === "number" &&
    Number.isFinite(input.frdocPlusMonthlyCents) &&
    input.frdocPlusMonthlyCents >= 0
      ? Math.round(input.frdocPlusMonthlyCents)
      : 0;
  const frdocPlusSetupCents =
    frdocPlusEnabled &&
    typeof input.frdocPlusSetupCents === "number" &&
    Number.isFinite(input.frdocPlusSetupCents) &&
    input.frdocPlusSetupCents >= 0
      ? Math.round(input.frdocPlusSetupCents)
      : 0;

  const setupFinalCents = setupPlanoFinalCents + frdocPlusSetupCents;
  const mensalidadeFinalCents =
    mensalidadePlanoFinalCents + frdocPlusMonthlyCents;

  const planoSetupSobConsulta =
    isEnterprise && !setupIsento && setupPlanoFinalCents === 0;
  const planoMensalidadeSobConsulta =
    isEnterprise && mensalidadePlanoFinalCents === 0;
  const setupSobConsulta = planoSetupSobConsulta && frdocPlusSetupCents === 0;
  const mensalidadeSobConsulta =
    planoMensalidadeSobConsulta && frdocPlusMonthlyCents === 0;
  const anualSobConsulta = mensalidadeSobConsulta;

  const valorAnualTabelaCents = mensalidadeBaseCents * 12;
  const valorAnualPlanoFinalCents = mensalidadePlanoFinalCents * 12;
  const valorAnualFinalCents = mensalidadeFinalCents * 12;

  const descontoSetupCents =
    setupTabelaCents > 0
      ? Math.max(0, setupTabelaCents - setupPlanoFinalCents)
      : 0;
  const descontoSetupPercent =
    setupTabelaCents > 0
      ? Math.round((descontoSetupCents / setupTabelaCents) * 100)
      : 0;

  const setupParcela3xCents = Math.round(setupFinalCents / 3);
  const valorMedioPorMedicoCents =
    mensalidadeFinalCents > 0 ? Math.round(mensalidadeFinalCents / medicos) : 0;

  const formulaMensalidade = isEnterprise
    ? mensalidadePlanoFinalCents > 0
      ? `Enterprise customizado: ${formatBRL(mensalidadePlanoFinalCents)}/mês (${medicos} médicos ativos)`
      : "Plano Enterprise (acima de 15 médicos): Sob consulta"
    : modalidade === "ANUAL"
      ? `Plano ${plano.nome} Anual: ${formatBRL(valorAnualPlanoFinalCents)}/ano (12x ${formatBRL(mensalidadePlanoFinalCents)} · Setup isento)`
      : `Plano ${plano.nome}: ${formatBRL(mensalidadePlanoFinalCents)}/mês (${plano.medicos})`;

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
    planoCodigo: plano.codigo,
    faixa: plano.faixa,
    faixaLabel: plano.nome,
    faixaRangeLabel: plano.medicos,
    modalidade,
    isEnterprise,
    clinicaFundadora,
    condicaoAbertura,
    setupIsento,
    setupSobConsulta,
    mensalidadeSobConsulta,
    anualSobConsulta,
    setupTabelaCents,
    setupPlanoFinalCents,
    setupFinalCents,
    descontoSetupCents,
    descontoSetupPercent,
    setupParcela3xCents,
    mensalidadeBaseCents,
    mensalidadePlanoFinalCents,
    mensalidadeFinalCents,
    frdocPlusEnabled,
    frdocPlusMonthlyCents,
    frdocPlusSetupCents,
    valorAnualTabelaCents,
    valorAnualPlanoFinalCents,
    valorAnualFinalCents,
    valorMedioPorMedicoCents,
    totalOpcionaisCents,
    temOpcionalSobConsulta,
    setupSobNegociacaoManual: setupPlanoFinalCents !== setupCalculadoCents,
    mensalidadeSobNegociacaoManual:
      mensalidadePlanoFinalCents !== mensalidadeBaseCents,
    formulaMensalidade,
    resumoFormatado: {
      faixaCompleta: `${plano.nome} (${plano.medicos})`,
      setupTabela:
        isEnterprise && setupTabelaCents === 0
          ? "Sob consulta"
          : formatBRL(setupTabelaCents),
      setupPlanoFinal: planoSetupSobConsulta
        ? "Sob consulta"
        : formatBRL(setupPlanoFinalCents),
      setupFinal: setupSobConsulta ? "Sob consulta" : formatBRL(setupFinalCents),
      setupParcela3x: setupSobConsulta
        ? "Sob consulta"
        : formatBRL(setupParcela3xCents),
      mensalidadeBase:
        isEnterprise && mensalidadeBaseCents === 0
          ? "Sob consulta"
          : formatBRL(mensalidadeBaseCents),
      mensalidadePlanoFinal: planoMensalidadeSobConsulta
        ? "Sob consulta"
        : formatBRL(mensalidadePlanoFinalCents),
      mensalidadeFinal: mensalidadeSobConsulta
        ? "Sob consulta"
        : formatBRL(mensalidadeFinalCents),
      frdocPlusMonthly: formatBRL(frdocPlusMonthlyCents),
      frdocPlusSetup: formatBRL(frdocPlusSetupCents),
      valorAnualTabela:
        isEnterprise && valorAnualTabelaCents === 0
          ? "Sob consulta"
          : formatBRL(valorAnualTabelaCents),
      valorAnualFinal: anualSobConsulta
        ? "Sob consulta"
        : formatBRL(valorAnualFinalCents),
      valorMedioPorMedico: mensalidadeSobConsulta
        ? "Sob consulta"
        : formatBRL(valorMedioPorMedicoCents),
      totalOpcionais: totalOpcionaisLabel,
    },
  };
}

export function computeValidadeDate(
  dataEmissao: Date | string,
  validadeDias: number
): Date {
  const base =
    typeof dataEmissao === "string" ? new Date(dataEmissao) : dataEmissao;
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
    const id =
      typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : null;
    const titulo =
      typeof obj.titulo === "string" && obj.titulo.trim()
        ? obj.titulo.trim()
        : null;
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
        typeof obj.referenciaPreco === "string"
          ? obj.referenciaPreco
          : undefined,
      valorCents: sobConsulta ? null : valorNum,
      sobConsulta,
    });
  }
  return result;
}

export function extractSetupInstallmentsFromForma(forma: string): number {
  if (/isento/i.test(forma || "")) return 1;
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
  modalidade?: ModalidadeCobranca;
  clinicaFundadora: boolean;
  setupTabela: number;
  setupFinal: number;
  mensalidadeFinal: number;
  frdocPlusEnabled?: boolean;
  frdocPlusMonthlyCents?: number;
  frdocPlusSetupCents?: number;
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
  const plano = resolvePlanoComercial(params.quantidadeMedicos, params.faixa);
  const modalidade =
    params.modalidade ?? inferModalidadeCobranca(params.formaPagamentoSetup);
  const isEnterprise = plano.codigo === "ENTERPRISE";
  const validadeDate = computeValidadeDate(
    params.dataEmissao,
    params.validadeDias
  );
  const medicosLabel =
    params.quantidadeMedicos === 1
      ? "1 médico ativo"
      : `${params.quantidadeMedicos} médicos ativos`;

  const frdocPlusEnabled = Boolean(params.frdocPlusEnabled);
  const frdocPlusMonthly = frdocPlusEnabled
    ? Math.max(0, Math.round(params.frdocPlusMonthlyCents ?? 0))
    : 0;
  const frdocPlusSetup = frdocPlusEnabled
    ? Math.max(0, Math.round(params.frdocPlusSetupCents ?? 0))
    : 0;
  const baseSetupFinal = Math.max(0, params.setupFinal - frdocPlusSetup);
  const baseMensalidadeFinal = Math.max(
    0,
    params.mensalidadeFinal - frdocPlusMonthly
  );

  const isLegacyParcial = isLegacyFundadoraDescontoParcial(
    params.clinicaFundadora,
    params.setupTabela,
    baseSetupFinal
  );

  const setupSobConsulta =
    isEnterprise &&
    modalidade === "MENSAL" &&
    !params.clinicaFundadora &&
    params.setupFinal === 0;
  const mensalidadeSobConsulta = isEnterprise && params.mensalidadeFinal === 0;

  let setupLine: string;
  if (modalidade === "ANUAL" && params.setupFinal === 0) {
    const economiaTxt =
      params.setupTabela > 0
        ? ` — economia de ${formatBRL(params.setupTabela)}`
        : "";
    setupLine = `• *Implantação (Setup):* *R$ 0,00 (Isento no Plano Anual — fidelidade 12 meses${economiaTxt})*`;
  } else if (modalidade === "ANUAL" && baseSetupFinal === 0 && frdocPlusSetup > 0) {
    setupLine = `• *Implantação (Setup):* *${formatBRL(params.setupFinal)}* (Plano Base isento no Plano Anual + Setup FRdoc Plus: ${formatBRL(frdocPlusSetup)})`;
  } else if (params.clinicaFundadora && params.setupFinal === 0) {
    const tabelaTxt =
      params.setupTabela > 0 ? `~${formatBRL(params.setupTabela)}~ ` : "";
    setupLine = `• *Implantação (Setup):* ${tabelaTxt}*R$ 0,00 (Isento — Condição Especial Abertura / Primeiras 5 Clínicas, mediante depoimento e autorização de referência)*`;
  } else if (params.clinicaFundadora && baseSetupFinal === 0 && frdocPlusSetup > 0) {
    setupLine = `• *Implantação (Setup):* *${formatBRL(params.setupFinal)}* (Plano Base isento pela Condição Abertura + Setup FRdoc Plus: ${formatBRL(frdocPlusSetup)})`;
  } else if (isLegacyParcial) {
    setupLine = `• *Implantação (Setup):* ~${formatBRL(params.setupTabela)}~ *${formatBRL(params.setupFinal)}* (Condição especial aplicada · ${params.formaPagamentoSetup})`;
  } else if (setupSobConsulta) {
    setupLine = `• *Implantação (Setup):* *Sob consulta*`;
  } else {
    const parcela3x = Math.round(params.setupFinal / 3);
    const plusSetupBreakdown =
      frdocPlusEnabled && frdocPlusSetup > 0
        ? ` · Plano Base ${formatBRL(baseSetupFinal)} + FRdoc Plus ${formatBRL(frdocPlusSetup)}`
        : "";
    setupLine = `• *Implantação (Setup):* *${formatBRL(params.setupFinal)}* (parcelável em até 3x de ${formatBRL(parcela3x)} · ${params.formaPagamentoSetup}${plusSetupBreakdown})`;
  }

  let mensalidadeLine: string;
  if (mensalidadeSobConsulta) {
    mensalidadeLine = `• *Assinatura (${modalidade === "ANUAL" ? "Plano Anual" : "Modalidade Mensal"}):* *Sob consulta*`;
  } else if (modalidade === "ANUAL") {
    const anualTotal = params.mensalidadeFinal * 12;
    const totalLabel = frdocPlusEnabled ? "Total Consolidado — Plano Anual (Fidelidade 12 meses)" : "Plano Anual (Fidelidade 12 meses)";
    const breakdown = frdocPlusEnabled
      ? ` · Plano Base ${formatBRL(baseMensalidadeFinal)}/mês + FRdoc Plus ${formatBRL(frdocPlusMonthly)}/mês`
      : "";
    mensalidadeLine = `• *${totalLabel}:* *${formatBRL(anualTotal)}/ano* (12x de *${formatBRL(params.mensalidadeFinal)}/mês* · Vencimento dia ${String(params.diaVencimento).padStart(2, "0")}${breakdown})`;
  } else {
    const mediaMedico = Math.round(
      params.mensalidadeFinal / Math.max(1, params.quantidadeMedicos)
    );
    const totalLabel = frdocPlusEnabled
      ? "Total Mensal Consolidado (Modalidade Mensal)"
      : "Mensalidade (Modalidade Mensal)";
    const breakdown = frdocPlusEnabled
      ? ` · Plano Base ${formatBRL(baseMensalidadeFinal)} + FRdoc Plus ${formatBRL(frdocPlusMonthly)}`
      : "";
    mensalidadeLine = `• *${totalLabel}:* *${formatBRL(params.mensalidadeFinal)}/mês* · Vencimento todo dia ${String(params.diaVencimento).padStart(2, "0")} · Média ${formatBRL(mediaMedico)}/médico${breakdown}`;
  }

  const frdocPlusBlock = frdocPlusEnabled
    ? `\n• *Módulo Adicional FRdoc Plus (Recepção & Triagem WhatsApp Oficial):* *${formatBRL(frdocPlusMonthly)}/mês*${frdocPlusSetup > 0 ? ` + Setup *${formatBRL(frdocPlusSetup)}*` : ""}`
    : "";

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

  const frdocPlusMetaNote = frdocPlusEnabled
    ? `\n_Obs. FRdoc Plus: respostas na janela de 24h são isentas; eventuais tarifas de templates ativos da API oficial da Meta são pagas diretamente pela clínica à Meta._\n`
    : "";

  return (
    `Olá, ${firstName}! Tudo bem?\n\n` +
    `Conforme conversamos, segue em anexo a *Proposta Comercial FRdoc* (${params.numero}) preparada especialmente para a *${params.clinicaNome}*.\n\n` +
    `*Resumo das condições:*\n` +
    `• *Plano:* ${plano.nome} (${plano.medicos}) — ${medicosLabel}\n` +
    `• *Modalidade:* ${modalidade === "ANUAL" ? "Anual / Fidelidade 12 meses (Setup isento)" : "Mensal"}\n` +
    `${setupLine}` +
    `${frdocPlusBlock}\n` +
    `${mensalidadeLine}` +
    `${opcionaisBlock}\n` +
    `• *Garantia Comercial:* 15 dias corridos para cancelamento com reembolso integral caso a clínica não se adapte\n` +
    `• *Validade:* ${params.validadeDias} dias corridos (até ${formatDateBR(validadeDate)})\n\n` +
    `*Incluso em todos os planos (sem taxas extras por paciente):* ambiente próprio (<clinica>.frdoc.com.br), PWA instalável do paciente (Android e iPhone), backup diário criptografado, suporte técnico e usuários de recepção/diretoria inclusos.\n` +
    `${frdocPlusMetaNote}\n` +
    `Fico à disposição para tirarmos qualquer dúvida ou alinharmos o início da implantação!`
  );
}
