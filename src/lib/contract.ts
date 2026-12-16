import crypto from "node:crypto";
import type { InfraType, PlanTier } from "@prisma/client";
import {
  addMonthsUTC,
  formatBRL,
  formatDateBR,
  formatDateLongBR,
  getTodaySaoPaulo,
  parseDateInputToUTC,
} from "@/lib/format";
import { getClinicPlanMeta, getInfraTypeLabel } from "@/lib/pricing";

export type ContractStatusValue = "DRAFT" | "SENT" | "SIGNED";

export const CONTRACT_STATUS_OPTIONS: ContractStatusValue[] = [
  "DRAFT",
  "SENT",
  "SIGNED",
];

export const CONTRACT_STATUS_META: Record<
  ContractStatusValue,
  { label: string; badgeClass: string; dotClass: string }
> = {
  DRAFT: {
    label: "Rascunho",
    badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
    dotClass: "bg-slate-400",
  },
  SENT: {
    label: "Aguardando Assinatura",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
    dotClass: "bg-amber-500",
  },
  SIGNED: {
    label: "Assinado",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotClass: "bg-emerald-600",
  },
};

export function normalizeContractStatus(status?: string | null): ContractStatusValue {
  if (status === "SENT" || status === "SIGNED" || status === "DRAFT") {
    return status;
  }
  return "DRAFT";
}

export function generateContractToken(): string {
  return crypto.randomBytes(24).toString("hex"); // 48 chars hex
}

export function computeSha256Hex(content: string): string {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

export function getTierDoctorRangeText(
  planTier: PlanTier,
  activeDoctors?: number | null
): string {
  const plan = getClinicPlanMeta(planTier, activeDoctors);
  switch (plan.code) {
    case "SOLO":
      return "1 médico ativo";
    case "ESSENCIAL":
      return "2 a 3 médicos ativos";
    case "PRO":
      return "4 a 7 médicos ativos";
    case "PRIME":
      return "8 a 15 médicos ativos";
    case "ENTERPRISE":
      return "acima de 15 médicos ativos";
  }
}

export function getFidelityEndDate(
  startDate: Date | string | null | undefined,
  fidelityMonths: number
): Date | null {
  if (!startDate) return null;
  const parsed = typeof startDate === "string" ? new Date(startDate) : startDate;
  if (Number.isNaN(parsed.getTime())) return null;
  const safeMonths = Math.max(1, Math.trunc(fidelityMonths || 12));
  return addMonthsUTC(parsed, safeMonths);
}

export function formatCpfMask(value: string | null | undefined): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  return trimmed;
}

export function formatCnpjMask(value: string | null | undefined): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 14) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  }
  return trimmed;
}

export function formatSetupInstallmentsLabel(
  setupFeeCents: number,
  installments: number | null | undefined
): string {
  if (setupFeeCents <= 0) {
    return "Isento";
  }
  const n = Math.trunc(installments ?? 1);
  if (n <= 1) {
    return "Pagamento único (à vista)";
  }
  const installmentCents = Math.round(setupFeeCents / n);
  return `${n}x de ${formatBRL(installmentCents)}`;
}

export interface ContractSettingsInput {
  companyName: string;
  companyLegalName: string | null;
  companyCnpj: string | null;
  companyAddress: string | null;
  companyRepName: string | null;
  companyRepCpf: string | null;
  contractCourt: string;
  defaultFidelityMonths: number;
  defaultFidelityPenaltyPct: number;
  defaultSuspensionDays: number;
  supportChannel: string;
  supportHours: string;
}

export interface ContractClinicInput {
  id: string;
  name: string;
  legalName: string | null;
  cnpj: string | null;
  address: string | null;
  responsibleName: string;
  legalRepName: string | null;
  legalRepCpf: string | null;
  subdomain: string | null;
  activeDoctors: number;
  planTier: PlanTier;
  isFounder: boolean;
  setupFeeCents: number;
  setupInstallments: number | null;
  monthlyFeeCents: number;
  frdocPlusEnabled?: boolean;
  frdocPlusMonthlyCents?: number;
  frdocPlusSetupCents?: number;
  dueDay: number;
  startDate: Date | string;
  contractStartDate: Date | string | null;
  fidelityMonths: number | null;
  infraType: InfraType;
}

export interface MissingFieldItem {
  key: string;
  label: string;
  source: "settings" | "clinic";
}

export interface ContractGenerationSummary {
  id: string;
  clinicId: string;
  clinicName: string;
  proposalId: string | null;
  proposalNumero: string | null;
  token: string;
  status: string;
  planSnapshot: string;
  monthlyFeeSnapshot: number;
  setupFeeSnapshot: number;
  frdocPlusEnabledSnapshot?: boolean;
  frdocPlusMonthlySnapshot?: number;
  frdocPlusSetupSnapshot?: number;
  setupInstallments: number;
  fidelityMonths: number;
  startDate: string;
  endDate: string;
  documentHash: string;
  contractPath: string;
  signPath: string;
  pdfPath: string;
  created: boolean;
  missingFields: MissingFieldItem[];
}

export interface ContractProposalContext {
  numero: string;
  modalidade: "MENSAL" | "ANUAL";
  quantidadeMedicos: number;
  setupTabelaCents: number;
  setupFinalCents: number;
  mensalidadeBaseCents: number;
  mensalidadeFinalCents: number;
  frdocPlusEnabled?: boolean;
  frdocPlusMonthlyCents?: number;
  frdocPlusSetupCents?: number;
  formaPagamentoSetup: string;
  clinicaFundadora: boolean;
  responsavelCargo?: string | null;
  servicosOpcionais?: Array<{
    id: string;
    titulo: string;
    valorCents: number | null;
    sobConsulta: boolean;
  }>;
  observacoesComerciais?: string | null;
}

export function getClinicMissingContractFields(input: {
  name?: string | null;
  legalName?: string | null;
  cnpj?: string | null;
  address?: string | null;
  responsibleName?: string | null;
  legalRepName?: string | null;
  legalRepCpf?: string | null;
  subdomain?: string | null;
}): MissingFieldItem[] {
  const missing: MissingFieldItem[] = [];
  if (!(input.legalName?.trim() || input.name?.trim())) {
    missing.push({
      key: "legalName",
      label: "Razão Social da Clínica",
      source: "clinic",
    });
  }
  if (!input.cnpj?.trim()) {
    missing.push({ key: "cnpj", label: "CNPJ da Clínica", source: "clinic" });
  }
  if (!input.address?.trim()) {
    missing.push({
      key: "address",
      label: "Endereço da Clínica",
      source: "clinic",
    });
  }
  if (!(input.legalRepName?.trim() || input.responsibleName?.trim())) {
    missing.push({
      key: "legalRepName",
      label: "Representante Legal da Clínica",
      source: "clinic",
    });
  }
  if (!input.legalRepCpf?.trim()) {
    missing.push({
      key: "legalRepCpf",
      label: "CPF do Representante da Clínica",
      source: "clinic",
    });
  }
  if (!input.subdomain?.trim()) {
    missing.push({
      key: "subdomain",
      label: "Subdomínio Dedicado da Clínica",
      source: "clinic",
    });
  }
  return missing;
}

export const PLACEHOLDER_TAG = "[PREENCHER]";

export function buildContractPayload(
  clinic: ContractClinicInput,
  settings: ContractSettingsInput,
  proposalContext?: ContractProposalContext | null
) {
  const missingFields: MissingFieldItem[] = [];

  const requireField = (
    value: string | null | undefined,
    key: string,
    label: string,
    source: "settings" | "clinic"
  ): string => {
    const trimmed = value?.trim();
    if (!trimmed) {
      missingFields.push({ key, label, source });
      return PLACEHOLDER_TAG;
    }
    return trimmed;
  };

  const fidelityMonths =
    clinic.fidelityMonths && clinic.fidelityMonths > 0
      ? clinic.fidelityMonths
      : settings.defaultFidelityMonths || 12;

  const rawStart = clinic.contractStartDate ?? clinic.startDate;
  const startDate = rawStart
    ? typeof rawStart === "string"
      ? new Date(rawStart)
      : rawStart
    : parseDateInputToUTC(getTodaySaoPaulo().ymd);

  const endDate =
    getFidelityEndDate(startDate, fidelityMonths) ?? addMonthsUTC(startDate, 12);

  const subdomainFormatted = clinic.subdomain?.trim()
    ? `https://${clinic.subdomain.trim().replace(/^https?:\/\//, "")}`
    : null;

  const clinicRep = clinic.legalRepName?.trim() || clinic.responsibleName?.trim();
  const activeDoctorsCount = Math.max(1, Math.trunc(clinic.activeDoctors || 1));
  const planMeta = getClinicPlanMeta(clinic.planTier, activeDoctorsCount);
  const planRangeText = getTierDoctorRangeText(
    clinic.planTier,
    activeDoctorsCount
  );
  const planLabel =
    proposalContext?.modalidade === "ANUAL"
      ? `${planMeta.label} (${planRangeText}) — Anual (12m)`
      : `${planMeta.label} (${planRangeText})`;
  const setupInstallments = Math.max(1, Math.trunc(clinic.setupInstallments ?? 1));
  const frdocPlusEnabled = Boolean(clinic.frdocPlusEnabled);
  const frdocPlusMonthlyCents = frdocPlusEnabled
    ? Math.max(0, Math.round(clinic.frdocPlusMonthlyCents ?? 0))
    : 0;
  const frdocPlusSetupCents = frdocPlusEnabled
    ? Math.max(0, Math.round(clinic.frdocPlusSetupCents ?? 0))
    : 0;
  const baseMonthlyFeeCents = Math.max(
    0,
    clinic.monthlyFeeCents - frdocPlusMonthlyCents
  );
  const baseSetupFeeCents = Math.max(
    0,
    clinic.setupFeeCents - frdocPlusSetupCents
  );

  const proposalBaseSetupFinalCents = proposalContext
    ? Math.max(
        0,
        proposalContext.setupFinalCents -
          (proposalContext.frdocPlusEnabled
            ? (proposalContext.frdocPlusSetupCents ?? 0)
            : 0)
      )
    : 0;
  const proposalBaseMensalidadeFinalCents = proposalContext
    ? Math.max(
        0,
        proposalContext.mensalidadeFinalCents -
          (proposalContext.frdocPlusEnabled
            ? (proposalContext.frdocPlusMonthlyCents ?? 0)
            : 0)
      )
    : 0;

  const penaltyPct = settings.defaultFidelityPenaltyPct ?? 30;
  const suspensionDays = settings.defaultSuspensionDays || 15;
  const court = settings.contractCourt?.trim() || "Contagem/MG";
  const supportChannel = settings.supportChannel?.trim() || "WhatsApp";
  const supportHours =
    settings.supportHours?.trim() || "Segunda a sexta, das 08h às 18h";

  const v = {
    HQ_RAZAO_SOCIAL: requireField(
      settings.companyLegalName,
      "companyLegalName",
      "Razão Social da Contratada",
      "settings"
    ),
    HQ_CNPJ: requireField(
      formatCnpjMask(settings.companyCnpj),
      "companyCnpj",
      "CNPJ da Contratada",
      "settings"
    ),
    HQ_ENDERECO: requireField(
      settings.companyAddress,
      "companyAddress",
      "Endereço da Contratada",
      "settings"
    ),
    HQ_REPRESENTANTE: requireField(
      settings.companyRepName,
      "companyRepName",
      "Representante Legal da Contratada",
      "settings"
    ),
    HQ_CPF_REPRESENTANTE: requireField(
      formatCpfMask(settings.companyRepCpf),
      "companyRepCpf",
      "CPF do Representante da Contratada",
      "settings"
    ),
    CLINICA_RAZAO_SOCIAL: requireField(
      clinic.legalName || clinic.name,
      "legalName",
      "Razão Social da Clínica",
      "clinic"
    ),
    CLINICA_CNPJ: requireField(
      formatCnpjMask(clinic.cnpj),
      "cnpj",
      "CNPJ da Clínica",
      "clinic"
    ),
    CLINICA_ENDERECO: requireField(
      clinic.address,
      "address",
      "Endereço da Clínica",
      "clinic"
    ),
    CLINICA_RESPONSAVEL: requireField(
      clinicRep,
      "legalRepName",
      "Representante Legal da Clínica",
      "clinic"
    ),
    CLINICA_CPF_RESPONSAVEL: requireField(
      formatCpfMask(clinic.legalRepCpf),
      "legalRepCpf",
      "CPF do Representante da Clínica",
      "clinic"
    ),
    CLINICA_SUBDOMINIO: requireField(
      subdomainFormatted,
      "subdomain",
      "Subdomínio Dedicado da Clínica",
      "clinic"
    ),
    DIA_VENCIMENTO: String(clinic.dueDay).padStart(2, "0"),
    DIAS_SUSPENSAO: String(suspensionDays),
    MESES_FIDELIDADE: String(fidelityMonths),
    PERCENTUAL_MULTA_FIDELIDADE: String(penaltyPct),
    CANAL_SUPORTE: supportChannel,
    HORARIO_SUPORTE: supportHours,
    FORO_CONTRATO: court,
    DATA_CONTRATO: formatDateLongBR(startDate),
    FAIXA_PLANO: planMeta.label,
    LIMITE_MEDICOS: planRangeText,
    IS_FOUNDER_LABEL: clinic.isFounder
      ? "Sim — Condição Abertura / Primeiras 5 Clínicas (isenção de setup mediante depoimento e autorização de referência)"
      : "Não",
    VALOR_MENSAL_FORMATADO: formatBRL(clinic.monthlyFeeCents),
    VALOR_SETUP_FORMATADO: formatBRL(clinic.setupFeeCents),
    PARCELAMENTO_SETUP: formatSetupInstallmentsLabel(
      clinic.setupFeeCents,
      setupInstallments
    ),
    DATA_INICIO: formatDateBR(startDate),
    DATA_FIM_FIDELIDADE: formatDateBR(endDate),
    INFRA_DESCRICAO: getInfraTypeLabel(clinic.infraType),
  };

  const contentSnapshot = [
    `CONTRATO DE LICENCIAMENTO DE USO DE SOFTWARE (SAAS) EM INFRAESTRUTURA DEDICADA E PRESTAÇÃO DE SERVIÇOS — FRDOC 2.0`,
    ``,
    `CONTRATADA: ${v.HQ_RAZAO_SOCIAL}, pessoa jurídica de direito privado, inscrita no CNPJ sob o nº ${v.HQ_CNPJ}, com sede em ${v.HQ_ENDERECO}, neste ato representada por ${v.HQ_REPRESENTANTE}, CPF nº ${v.HQ_CPF_REPRESENTANTE}.`,
    ``,
    `CONTRATANTE: ${v.CLINICA_RAZAO_SOCIAL}, pessoa jurídica de direito privado, inscrita no CNPJ sob o nº ${v.CLINICA_CNPJ}, com sede em ${v.CLINICA_ENDERECO}, neste ato representada por ${v.CLINICA_RESPONSAVEL}, CPF nº ${v.CLINICA_CPF_RESPONSAVEL}.`,
    ``,
    `CLÁUSULA 1ª — DO OBJETO E INFRAESTRUTURA DEDICADA`,
    `1.1. O presente contrato tem por objeto o licenciamento temporário, não exclusivo e intransferível de uso do software de gestão médica FRdoc 2.0, disponibilizado no modelo SaaS (Software as a Service) no endereço dedicado ${v.CLINICA_SUBDOMINIO}, acompanhado de serviços de hospedagem, manutenção corretiva e suporte técnico.`,
    `1.2. Ambiente Exclusivo: A CONTRATADA disponibilizará à CONTRATANTE ambiente computacional isolado (servidor virtual dedicado e banco de dados exclusivo hospedados em território nacional), sem compartilhamento de base de dados com outras clínicas clientes.`,
    `1.3. O presente contrato não implica venda, cessão ou transferência de código-fonte, propriedade intelectual ou titularidade sobre o software ou infraestrutura.`,
    ...(frdocPlusEnabled
      ? [
          `1.4. Módulo Adicional FRdoc Plus (Recepção Clínica e Triagem via WhatsApp Oficial — Meta Cloud API): Integram o escopo deste contrato as funcionalidades do módulo adicional FRdoc Plus voltadas à recepção clínica, triagem automatizada e organização de atendimentos pelo canal oficial do WhatsApp Business (Meta Cloud API).`,
          `1.5. Ativação Assistida e Tarifas da Meta Cloud API: A ativação técnica e a vinculação das credenciais oficiais da conta WhatsApp Business / Meta Cloud API ocorrerão em etapa assistida conduzida em conjunto com a CONTRATANTE após a contratação. Respostas iniciadas pelo paciente dentro da janela de 24 (vinte e quatro) horas são isentas de tarifas de conversação da Meta; eventuais tarifas de mensageria ativa ou disparo de templates cobradas pela Meta Platforms fora da janela de 24h são de responsabilidade direta e exclusiva da CONTRATANTE junto à Meta.`,
        ]
      : []),
    ``,
    `CLÁUSULA 2ª — DOS PLANOS DE USO E ENQUADRAMENTO`,
    `2.1. O licenciamento é enquadrado conforme a quantidade de profissionais médicos ativos cadastrados no sistema: Solo (1 médico ativo), Essencial (2 a 3 médicos ativos), Pro (4 a 7 médicos ativos), Prime (8 a 15 médicos ativos) ou Enterprise (acima de 15 médicos ativos). Todos os planos incluem ambiente próprio (<clinica>.frdoc.com.br), PWA instalável do paciente, backup diário criptografado, suporte técnico e zero taxas extras por paciente.`,
    `2.2. Caso a CONTRATANTE ultrapasse o limite de médicos ativos do plano contratado no Anexo I, o sistema realizará o reenquadramento automático para o plano imediatamente superior no ciclo de faturamento subsequente, acompanhado da respectiva adequação da capacidade do servidor dedicado.`,
    ``,
    `CLÁUSULA 3ª — DOS VALORES, IMPLANTAÇÃO (SETUP), GARANTIA DE 15 DIAS, REAJUSTE E INADIMPLÊNCIA`,
    `3.1. Pelos serviços contratados, a CONTRATANTE pagará os valores de Implantação (Setup) e Mensalidade Recorrente especificados no Anexo I — Quadro Resumo Comercial, via PIX ou boleto bancário, até o dia ${v.DIA_VENCIMENTO} de cada mês.`,
    `3.2. Garantia Comercial de 15 Dias: A CONTRATANTE dispõe de garantia comercial de 15 (quinze) dias corridos, contados da liberação inicial do ambiente, para solicitar o cancelamento sem burocracia com reembolso integral (100%) dos valores pagos caso a clínica não se adapte à plataforma. Após o período de garantia, a taxa de Implantação (Setup) não é reembolsável.`,
    `3.3. Condição Especial de Abertura / Primeiras 5 Clínicas (aplicável apenas se assinalado no Anexo I): A isenção integral da taxa de implantação (Setup R$ 0,00) na modalidade mensal é concedida mediante entrega de depoimento e autorização de referência comercial da clínica, mantendo-se integral o valor da mensalidade oficial.`,
    `3.4. Inadimplência e Suspensão: O atraso no pagamento sujeitará o débito a multa moratória de 2% (dois por cento) e juros de 1% (um por cento) ao mês, calculados pro rata die. Persistindo o atraso por mais de ${v.DIAS_SUSPENSAO} dias corridos após notificação, o acesso ao sistema poderá ser temporariamente suspenso sem exclusão dos dados, sendo restabelecido em até 1 (um) dia útil após a compensação do pagamento.`,
    `3.5. Reajuste: Os valores mensais serão reajustados anualmente, a cada 12 (doze) meses de vigência, pela variação positiva acumulada do IPCA (IBGE) ou outro índice oficial que venha a substituí-lo.`,
    ``,
    `CLÁUSULA 4ª — DA VIGÊNCIA, FIDELIDADE E RESCISÃO`,
    `4.1. Prazo de Fidelidade: Em razão dos custos de provisionamento de servidor dedicado exclusivo e implantação personalizada, o presente contrato possui prazo mínimo de fidelidade de ${v.MESES_FIDELIDADE} meses, contados da data de assinatura/liberação de acesso.`,
    `4.2. Rescisão Antecipada: Caso a CONTRATANTE solicite o cancelamento imotivado antes do término do período de fidelidade, incidirá multa compensatória proporcional equivalente a ${v.PERCENTUAL_MULTA_FIDELIDADE}% sobre o somatório das mensalidades vincendas até o encerramento do prazo mínimo, além da quitação integral de eventuais parcelas pendentes de Implantação (Setup).`,
    `4.3. Renovação e Aviso Prévio: Encerrado o período de fidelidade, o contrato renova-se automaticamente por prazo indeterminado, podendo ser rescindido por qualquer das partes sem multa, mediante aviso prévio formal com antecedência mínima de 30 (trinta) dias.`,
    `4.4. Rescisão por Inadimplência Prolongada: O atraso superior a 60 (sessenta) dias faculta à CONTRATADA a rescisão imediata do contrato, sem prejuízo da cobrança dos débitos em aberto e da multa proporcional prevista na Cláusula 4.2.`,
    ``,
    `CLÁUSULA 5ª — DISPONIBILIDADE (SLA), BACKUPS E SUPORTE`,
    `5.1. A CONTRATADA empenhará seus melhores esforços para manter disponibilidade mensal alvo de 99% (noventa e nove por cento), não se computando interrupções decorrentes de: (a) janelas de manutenção preventiva comunicadas previamente, realizadas preferencialmente fora do horário comercial; (b) falhas na conexão de internet ou equipamentos da CONTRATANTE; ou (c) casos fortuitos, força maior ou indisponibilidade generalizada de terceiros.`,
    `5.2. A CONTRATADA manterá rotina automatizada de backups diários criptografados do banco de dados em armazenamento externo ao servidor principal.`,
    `5.3. O suporte técnico será prestado remotamente por meio de ${v.CANAL_SUPORTE}, no horário de ${v.HORARIO_SUPORTE}.`,
    ``,
    `CLÁUSULA 6ª — RESPONSABILIDADE MÉDICA E GUARDA DE PRONTUÁRIOS (CFM)`,
    `6.1. O FRdoc 2.0 constitui ferramenta tecnológica de apoio administrativo e registro eletrônico. A CONTRATADA não interfere na prática clínica e não assume qualquer responsabilidade por diagnósticos, prescrições, condutas médicas, preenchimento incorreto ou veracidade dos dados inseridos pelos usuários.`,
    `6.2. A obrigação legal de guarda dos prontuários médicos pelo prazo mínimo de 20 (vinte) anos (Lei nº 13.787/2018 e normas do Conselho Federal de Medicina) é de responsabilidade exclusiva da CONTRATANTE, cabendo-lhe manter exportações periódicas e solicitar a extração integral de sua base ao término deste contrato.`,
    ``,
    `CLÁUSULA 7ª — PORTABILIDADE E DESCOMISSIONAMENTO DO SERVIDOR`,
    `7.1. Em caso de encerramento do contrato por qualquer motivo, mediante quitação das obrigações vencidas, a CONTRATADA disponibilizará à CONTRATANTE a exportação dos dados cadastrais e registros em formato estruturado legível em até 15 (quinze) dias corridos.`,
    `7.2. Decorridos 30 (trinta) dias após a entrega dos dados ou do encerramento definitivo do contrato sem manifestação da CONTRATANTE, o servidor dedicado e todos os respectivos backups serão excluídos de forma irreversível por razões de segurança e conformidade legal.`,
    ``,
    `CLÁUSULA 8ª — PROPRIEDADE INTELECTUAL E CONFIDENCIALIDADE`,
    `8.1. Todos os direitos sobre o software FRdoc 2.0, sua marca, layout, bancos estruturais e documentação pertencem exclusivamente à CONTRATADA, sendo vedada engenharia reversa, cópia, sublicenciamento ou compartilhamento de credenciais com terceiros não autorizados.`,
    `8.2. Ambas as partes obrigam-se a manter sigilo absoluto sobre informações comerciais, técnicas e dados de pacientes a que tenham acesso em razão deste contrato, subsistindo o dever de confidencialidade mesmo após seu término.`,
    ``,
    `CLÁUSULA 9ª — DO FORO`,
    `9.1. As partes elegem o foro da Comarca de ${v.FORO_CONTRATO}, com renúncia expressa a qualquer outro, por mais privilegiado que seja, para dirimir quaisquer controvérsias oriundas deste contrato.`,
    ``,
    `E, por estarem justas e contratadas, assinam o presente instrumento eletronicamente, com plena validade jurídica nos termos da Medida Provisória nº 2.200-2/2001 e da Lei nº 14.063/2020.`,
    ``,
    `${v.FORO_CONTRATO}, ${v.DATA_CONTRATO}.`,
    ``,
    `=== PAGE_BREAK ===`,
    `ANEXO I — QUADRO RESUMO COMERCIAL`,
    `• Clínica Contratante: ${v.CLINICA_RAZAO_SOCIAL} — CNPJ ${v.CLINICA_CNPJ}`,
    `• Endereço de Acesso Dedicado: ${v.CLINICA_SUBDOMINIO}`,
    `• Plano Contratado: ${v.FAIXA_PLANO} (${v.LIMITE_MEDICOS})`,
    `• Médicos Ativos Contratados: ${activeDoctorsCount} ${activeDoctorsCount === 1 ? "médico ativo" : "médicos ativos"} (usuários de recepção e diretoria inclusos)`,
    `• Condição Especial (Abertura / Primeiras 5): ${v.IS_FOUNDER_LABEL}`,
    `• Valor da Mensalidade: ${v.VALOR_MENSAL_FORMATADO}`,
    `• Dia de Vencimento: Todo dia ${v.DIA_VENCIMENTO} de cada mês`,
    `• Taxa de Implantação (Setup): ${v.VALOR_SETUP_FORMATADO} (${v.PARCELAMENTO_SETUP})`,
    ...(frdocPlusEnabled
      ? [
          `• Módulo Adicional FRdoc Plus: Incluso — Recepção Clínica e Triagem via WhatsApp Oficial (Meta Cloud API)`,
          `• Composição da Mensalidade: Plano Base (${v.FAIXA_PLANO}) ${formatBRL(baseMonthlyFeeCents)}/mês + Módulo FRdoc Plus ${formatBRL(frdocPlusMonthlyCents)}/mês = Total ${v.VALOR_MENSAL_FORMATADO}/mês`,
          `• Composição da Implantação (Setup): Plano Base ${formatBRL(baseSetupFeeCents)} + Módulo FRdoc Plus ${formatBRL(frdocPlusSetupCents)} = Total ${v.VALOR_SETUP_FORMATADO}`,
          `• Tarifas Meta Cloud API (FRdoc Plus): Respostas na janela de 24h isentas; eventuais tarifas de mensageria ativa/templates cobradas pela Meta são de responsabilidade direta da CONTRATANTE junto à Meta`,
        ]
      : []),
    `• Prazo de Fidelidade: ${v.MESES_FIDELIDADE} meses (${v.DATA_INICIO} a ${v.DATA_FIM_FIDELIDADE})`,
    `• Multa por Rescisão Antecipada: ${v.PERCENTUAL_MULTA_FIDELIDADE}% sobre as mensalidades restantes`,
    `• Infraestrutura Alocada: Ambiente Isolado — ${v.INFRA_DESCRICAO}`,
    ...(proposalContext
      ? [
          `• Proposta Comercial de Origem: ${proposalContext.numero}`,
          proposalContext.modalidade === "ANUAL"
            ? `• Modalidade de Cobrança: Plano Anual (12 meses) — ${formatBRL(clinic.monthlyFeeCents * 12)}/ano (12x ${v.VALOR_MENSAL_FORMATADO} · ${proposalContext.formaPagamentoSetup})`
            : `• Modalidade de Cobrança: Mensal (${proposalContext.formaPagamentoSetup})`,
          ...(proposalContext.setupTabelaCents > 0 &&
          proposalBaseSetupFinalCents < proposalContext.setupTabelaCents
            ? [
                `• Desconto Comercial (Setup): ${formatBRL(
                  proposalContext.setupTabelaCents - proposalBaseSetupFinalCents
                )} (${Math.round(
                  ((proposalContext.setupTabelaCents -
                    proposalBaseSetupFinalCents) /
                    proposalContext.setupTabelaCents) *
                    100
                )}% OFF sobre tabela de ${formatBRL(
                  proposalContext.setupTabelaCents
                )})`,
              ]
            : []),
          ...(proposalContext.mensalidadeBaseCents > 0 &&
          proposalBaseMensalidadeFinalCents <
            proposalContext.mensalidadeBaseCents
            ? [
                `• Desconto Comercial (Mensalidade): ${formatBRL(
                  proposalContext.mensalidadeBaseCents -
                    proposalBaseMensalidadeFinalCents
                )}/mês (${Math.round(
                  ((proposalContext.mensalidadeBaseCents -
                    proposalBaseMensalidadeFinalCents) /
                    proposalContext.mensalidadeBaseCents) *
                    100
                )}% OFF sobre base de ${formatBRL(
                  proposalContext.mensalidadeBaseCents
                )}/mês)`,
              ]
            : []),
          ...(proposalContext.servicosOpcionais &&
          proposalContext.servicosOpcionais.length > 0
            ? [
                `• Serviços Opcionais Contratados: ${proposalContext.servicosOpcionais
                  .map((o) =>
                    o.sobConsulta || o.valorCents === null
                      ? `${o.titulo} (Sob consulta)`
                      : `${o.titulo} (${formatBRL(o.valorCents)})`
                  )
                  .join("; ")}`,
              ]
            : []),
          ...(proposalContext.observacoesComerciais?.trim()
            ? [
                `• Observações Comerciais: ${proposalContext.observacoesComerciais
                  .trim()
                  .replace(/\s+/g, " ")}`,
              ]
            : []),
        ]
      : []),
    ``,
    `=== PAGE_BREAK ===`,
    `ANEXO II — TERMO DE PROTEÇÃO DE DADOS PESSOAIS (DPA — LGPD)`,
    `1. Papéis de Controlador e Operador: Para fins da Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 — LGPD), a CONTRATANTE atua como Controladora dos dados pessoais e dos dados pessoais sensíveis de saúde de seus pacientes, médicos e colaboradores, cabendo-lhe as decisões referentes ao tratamento. A CONTRATADA atua estritamente como Operadora, realizando o tratamento em nome da CONTRATANTE e exclusivamente conforme as finalidades previstas neste contrato.`,
    `2. Finalidade e Base Legal: O tratamento de dados pessoais realizado pela CONTRATADA limita-se à hospedagem, manutenção, operação técnica e suporte do software FRdoc 2.0. Compete exclusivamente à CONTRATANTE assegurar base legal adequada para a coleta, o registro e o compartilhamento dos dados inseridos na plataforma — incluindo tutela da saúde (art. 11, II, "f", da LGPD), cumprimento de obrigação legal ou consentimento quando aplicável — bem como fornecer as informações de transparência aos titulares.`,
    `3. Medidas Técnicas de Segurança e Criptografia: A CONTRATADA adota controles técnicos e administrativos proporcionais à sensibilidade dos dados de saúde, incluindo isolamento computacional em ambiente dedicado (${v.INFRA_DESCRICAO.replace(/[()]/g, "").trim()}), com banco de dados exclusivo por clínica, criptografia em trânsito via HTTPS/TLS, segregação de credenciais e controle restrito de acesso administrativo, trilhas de auditoria e rotina automatizada de backups diários criptografados em armazenamento externo.`,
    `4. Suboperadores: A CONTRATANTE autoriza a CONTRATADA a utilizar suboperadores estritamente necessários à entrega da infraestrutura em nuvem/datacenter, monitoramento técnico e armazenamento criptografado de backups, permanecendo a CONTRATADA responsável por exigir padrões equivalentes de segurança da informação, sigilo e conformidade com a LGPD.`,
    `5. Direitos dos Titulares: Compete à CONTRATANTE, na condição de Controladora, receber, validar e responder às requisições dos titulares de dados previstas no art. 18 da LGPD (confirmação de existência, acesso, correção, anonimização, portabilidade ou eliminação). A CONTRATADA prestará apoio técnico razoável, dentro dos recursos da plataforma, para viabilizar o atendimento tempestivo das solicitações legítimas encaminhadas pela CONTRATANTE.`,
    `6. Notificação de Incidentes de Segurança: Em caso de incidente de segurança confirmado que envolva dados hospedados na plataforma e possa acarretar risco ou dano relevante aos titulares, a CONTRATADA notificará a CONTRATANTE em até 48 (quarenta e oito) horas após a confirmação técnica, informando a natureza do ocorrido, o escopo identificado e as medidas de contenção e mitigação adotadas, para que a Controladora avalie as comunicações cabíveis à ANPD e aos titulares.`,
    `7. Eliminação e Portabilidade ao Término: Encerrado o contrato por qualquer motivo, mediante quitação das obrigações vencidas, a CONTRATADA disponibilizará à CONTRATANTE a portabilidade e exportação dos dados cadastrais e registros em formato estruturado legível em até 15 (quinze) dias corridos. Decorridos 30 (trinta) dias da entrega dos dados ou do encerramento definitivo sem manifestação da CONTRATANTE, o banco de dados exclusivo e os respectivos backups serão eliminados de forma segura e irreversível, ressalvadas hipóteses de guarda obrigatória previstas em lei, conforme Cláusula 7ª do Contrato Principal.`,
  ].join("\n");

  const documentHash = computeSha256Hex(contentSnapshot);

  return {
    variables: v,
    missingFields,
    contentSnapshot,
    documentHash,
    planSnapshot: planLabel,
    monthlyFeeSnapshot: clinic.monthlyFeeCents,
    setupFeeSnapshot: clinic.setupFeeCents,
    frdocPlusEnabledSnapshot: frdocPlusEnabled,
    frdocPlusMonthlySnapshot: frdocPlusMonthlyCents,
    frdocPlusSetupSnapshot: frdocPlusSetupCents,
    setupInstallments,
    isFounderSnapshot: clinic.isFounder,
    dueDaySnapshot: clinic.dueDay,
    infraSnapshot: v.INFRA_DESCRICAO,
    penaltyPctSnapshot: penaltyPct,
    courtSnapshot: court,
    clinicLegalNameSnapshot: v.CLINICA_RAZAO_SOCIAL,
    clinicCnpjSnapshot: v.CLINICA_CNPJ,
    clinicSubdomainSnapshot: v.CLINICA_SUBDOMINIO,
    hqLegalNameSnapshot: v.HQ_RAZAO_SOCIAL,
    hqCnpjSnapshot: v.HQ_CNPJ,
    fidelityMonths,
    startDate,
    endDate,
  };
}
