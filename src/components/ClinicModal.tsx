"use client";

import { useEffect, useMemo, useState } from "react";
import type { ClinicStatus, InfraType, PlanTier } from "@prisma/client";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileSignature,
  Loader2,
  QrCode,
  RotateCcw,
  Search,
  Smartphone,
  UserCheck,
} from "lucide-react";
import { ClinicLogoUpload } from "@/components/ClinicLogoUpload";
import { SlideOverDrawer } from "@/components/SlideOverDrawer";
import {
  getClinicMissingContractFields,
  getFidelityEndDate,
  normalizeContractStatus,
  type ContractGenerationSummary,
  type ContractStatusValue,
} from "@/lib/contract";
import {
  addOneYearUTC,
  centsToReaisString,
  dateToInputYMD,
  formatBRL,
  formatDateBR,
  getTodaySaoPaulo,
  parseBRLToCents,
  parseDateInputToUTC,
} from "@/lib/format";
import {
  DEFAULT_PRESENTATION_ESPECIALIDADE,
  getConfiguredPublicAppOrigin,
  getPresentationHubPath,
  getPresentationTelaoPath,
  parseClinicPresentationConfig,
  sanitizePresentationSlug,
  sanitizePresentationSlugTyping,
  sanitizeWhatsAppNumber,
  SYSTEM_PRESENTATION_DEFAULTS,
  type ClinicPresentationConfigOverride,
  type PresentationGlobalDefaults,
} from "@/lib/presentation";
import {
  calculateOfficialPricing,
  CLINIC_STATUS_META,
  DEFAULT_INFRA_TYPE,
  INFRA_TYPE_LABELS,
  OFFICIAL_PLAN_BY_CODE,
  OFFICIAL_PLAN_OPTIONS,
  resolveClinicPlanCode,
  type OfficialPlanCode,
} from "@/lib/pricing";

export interface LatestContractSummary {
  id: string;
  proposalId?: string | null;
  token: string;
  status: string;
  signedAt: string | null;
  startDate: string;
  endDate: string;
  documentHash: string;
}

export interface ClinicSaveResult {
  clinic: ClinicRecord;
  contract: ContractGenerationSummary | null;
}

export interface ClinicRecord {
  id: string;
  name: string;
  legalName: string | null;
  cnpj: string | null;
  address: string | null;
  responsibleName: string;
  legalRepName: string | null;
  legalRepCpf: string | null;
  whatsapp: string;
  email: string | null;
  subdomain: string | null;
  status: ClinicStatus;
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
  startDate: string;
  nextAdjustmentDate: string | null;
  contractStartDate: string | null;
  fidelityMonths: number | null;
  contractStatus: string;
  infraType: InfraType;
  infraCostCents: number;
  technicalNotes: string | null;
  platformTenantId?: string | null;
  platformSlug?: string | null;
  platformDbName?: string | null;
  platformUrl?: string | null;
  provisionedAt?: string | null;
  presentationSlug?: string | null;
  logoUrl?: string | null;
  presentationConfig?: ClinicPresentationConfigOverride | null;
  parceiroId?: string | null;
  parceiro?: {
    id: string;
    name: string;
    username: string;
    email?: string | null;
    ativo: boolean;
  } | null;
  contracts?: LatestContractSummary[];
}

export interface PartnerOption {
  id: string;
  name: string;
  username: string;
  email?: string | null;
  ativo: boolean;
}

interface QsaPartner {
  name: string;
  role: string;
}

const STATUS_OPTIONS: ClinicStatus[] = [
  "PRE_CADASTRO",
  "ACTIVE",
  "ONBOARDING",
  "DELINQUENT",
  "PAUSED",
  "CANCELED",
];

const PLAN_CODE_OPTIONS: OfficialPlanCode[] = [
  "SOLO",
  "ESSENCIAL",
  "PRO",
  "PRIME",
  "ENTERPRISE",
];

const INFRA_OPTIONS: InfraType[] = [
  DEFAULT_INFRA_TYPE,
  "ORACLE_DEDICATED_VM",
  "PAID_DEDICATED_DB",
];

export function ClinicModal({
  open,
  clinic,
  partners: partnerOptions = [],
  defaultFidelityMonths = 12,
  presentationDefaults = SYSTEM_PRESENTATION_DEFAULTS,
  onClose,
  onSaved,
}: {
  open: boolean;
  clinic: ClinicRecord | null;
  partners?: PartnerOption[];
  defaultFidelityMonths?: number;
  presentationDefaults?: PresentationGlobalDefaults;
  onClose: () => void;
  onSaved: (result?: ClinicSaveResult) => void;
}) {
  const isEditing = Boolean(clinic);

  const [cnpj, setCnpj] = useState("");
  const [searchingCnpj, setSearchingCnpj] = useState(false);
  const [cnpjMessage, setCnpjMessage] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [partners, setPartners] = useState<QsaPartner[]>([]);

  const [name, setName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [address, setAddress] = useState("");
  const [responsibleName, setResponsibleName] = useState("");
  const [legalRepName, setLegalRepName] = useState("");
  const [legalRepCpf, setLegalRepCpf] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [subdomain, setSubdomain] = useState("");
  const [status, setStatus] = useState<ClinicStatus>("ACTIVE");

  const [activeDoctors, setActiveDoctors] = useState(1);
  const [planCode, setPlanCode] = useState<OfficialPlanCode>("SOLO");
  const [isFounder, setIsFounder] = useState(false);
  const [setupInput, setSetupInput] = useState("490,00");
  const [setupInstallments, setSetupInstallments] = useState("1");
  const [monthlyInput, setMonthlyInput] = useState("490,00");
  const [frdocPlusEnabled, setFrdocPlusEnabled] = useState(false);
  const [frdocPlusMonthlyInput, setFrdocPlusMonthlyInput] = useState("0,00");
  const [frdocPlusSetupInput, setFrdocPlusSetupInput] = useState("0,00");
  const [manualPriceOverride, setManualPriceOverride] = useState(false);
  const [dueDay, setDueDay] = useState(10);
  const [startDate, setStartDate] = useState(getTodaySaoPaulo().ymd);
  const [nextAdjustmentDate, setNextAdjustmentDate] = useState("");
  const [contractStartDate, setContractStartDate] = useState("");
  const [fidelityMonthsInput, setFidelityMonthsInput] = useState("");
  const [contractStatus, setContractStatus] = useState<ContractStatusValue>("DRAFT");

  const [infraType, setInfraType] = useState<InfraType>(DEFAULT_INFRA_TYPE);
  const [infraCostInput, setInfraCostInput] = useState("0,00");
  const [technicalNotes, setTechnicalNotes] = useState("");
  const [parceiroId, setParceiroId] = useState<string>("");
  const [generateContractOnSave, setGenerateContractOnSave] = useState(false);

  // Hub de Apresentação (QR Code) & Logo da Clínica
  const [logoUrl, setLogoUrl] = useState("");
  const [logoProcessing, setLogoProcessing] = useState(false);
  const [presentationSlug, setPresentationSlug] = useState("");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [presentationAtivo, setPresentationAtivo] = useState(true);
  const [showHubAdvanced, setShowHubAdvanced] = useState(false);
  const [hubEspecialidade, setHubEspecialidade] = useState(
    DEFAULT_PRESENTATION_ESPECIALIDADE
  );
  const [hubWhatsappDemo, setHubWhatsappDemo] = useState("");
  const [hubWhatsappDemoMsg, setHubWhatsappDemoMsg] = useState("");
  const [hubCpfTeste, setHubCpfTeste] = useState("");
  const [hubProntuarioUrl, setHubProntuarioUrl] = useState("");
  const [hubExibirCredenciais, setHubExibirCredenciais] = useState(false);
  const [hubDemoUsuario, setHubDemoUsuario] = useState("");
  const [hubDemoSenha, setHubDemoSenha] = useState("");
  const [hubWhatsappComercial, setHubWhatsappComercial] = useState("");
  const [copiedHubLink, setCopiedHubLink] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const officialPricing = useMemo(
    () => calculateOfficialPricing(activeDoctors),
    [activeDoctors]
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCnpjMessage(null);
    setPartners([]);
    setGenerateContractOnSave(false);
    setCopiedHubLink(false);

    if (clinic) {
      const parsedHub = parseClinicPresentationConfig(clinic.presentationConfig);
      const hasCustomOverrides = Boolean(
        parsedHub.especialidade ||
          parsedHub.whatsapp_demo_numero ||
          parsedHub.whatsapp_demo_mensagem ||
          parsedHub.cpf_teste_demo ||
          parsedHub.prontuario_demo_url ||
          parsedHub.exibir_credenciais_demo !== null ||
          parsedHub.demo_usuario ||
          parsedHub.demo_senha ||
          parsedHub.whatsapp_comercial
      );

      setName(clinic.name);
      setLegalName(clinic.legalName ?? "");
      setCnpj(clinic.cnpj ?? "");
      setAddress(clinic.address ?? "");
      setResponsibleName(clinic.responsibleName);
      setLegalRepName(clinic.legalRepName ?? "");
      setLegalRepCpf(clinic.legalRepCpf ?? "");
      setWhatsapp(clinic.whatsapp);
      setEmail(clinic.email ?? "");
      setSubdomain(clinic.subdomain ?? "");
      setStatus(clinic.status);
      setActiveDoctors(clinic.activeDoctors);
      setPlanCode(resolveClinicPlanCode(clinic.planTier, clinic.activeDoctors));
      setIsFounder(clinic.isFounder);
      const plusOn = Boolean(clinic.frdocPlusEnabled);
      const plusMonthly = plusOn ? Math.max(0, clinic.frdocPlusMonthlyCents ?? 0) : 0;
      const plusSetup = plusOn ? Math.max(0, clinic.frdocPlusSetupCents ?? 0) : 0;
      setFrdocPlusEnabled(plusOn);
      setFrdocPlusMonthlyInput(centsToReaisString(plusMonthly));
      setFrdocPlusSetupInput(centsToReaisString(plusSetup));
      setSetupInput(
        centsToReaisString(Math.max(0, clinic.setupFeeCents - plusSetup))
      );
      setSetupInstallments(String(clinic.setupInstallments ?? 1));
      setMonthlyInput(
        centsToReaisString(Math.max(0, clinic.monthlyFeeCents - plusMonthly))
      );
      setManualPriceOverride(true);
      setDueDay(clinic.dueDay);
      setStartDate(dateToInputYMD(clinic.startDate));
      setNextAdjustmentDate(dateToInputYMD(clinic.nextAdjustmentDate));
      setContractStartDate(dateToInputYMD(clinic.contractStartDate));
      setFidelityMonthsInput(
        clinic.fidelityMonths ? String(clinic.fidelityMonths) : ""
      );
      setContractStatus(normalizeContractStatus(clinic.contractStatus));
      setInfraType(clinic.infraType || DEFAULT_INFRA_TYPE);
      setInfraCostInput(centsToReaisString(clinic.infraCostCents));
      setTechnicalNotes(clinic.technicalNotes ?? "");
      setParceiroId(clinic.parceiroId ?? "");

      setLogoUrl(clinic.logoUrl ?? "");
      setPresentationSlug(
        clinic.presentationSlug ?? sanitizePresentationSlug(clinic.name)
      );
      setSlugManuallyEdited(Boolean(clinic.presentationSlug));
      setPresentationAtivo(parsedHub.ativo !== false);
      setShowHubAdvanced(hasCustomOverrides);
      setHubEspecialidade(
        parsedHub.especialidade || DEFAULT_PRESENTATION_ESPECIALIDADE
      );
      setHubWhatsappDemo(
        parsedHub.whatsapp_demo_numero ||
          presentationDefaults.whatsapp_demo_numero
      );
      setHubWhatsappDemoMsg(
        parsedHub.whatsapp_demo_mensagem ||
          presentationDefaults.whatsapp_demo_mensagem
      );
      setHubCpfTeste(
        parsedHub.cpf_teste_demo ?? presentationDefaults.cpf_teste_demo
      );
      setHubProntuarioUrl(
        parsedHub.prontuario_demo_url ||
          presentationDefaults.prontuario_demo_url
      );
      setHubExibirCredenciais(
        typeof parsedHub.exibir_credenciais_demo === "boolean"
          ? parsedHub.exibir_credenciais_demo
          : presentationDefaults.exibir_credenciais_demo
      );
      setHubDemoUsuario(
        parsedHub.demo_usuario ?? presentationDefaults.demo_usuario
      );
      setHubDemoSenha(
        parsedHub.demo_senha ?? presentationDefaults.demo_senha
      );
      setHubWhatsappComercial(
        parsedHub.whatsapp_comercial ?? presentationDefaults.whatsapp_comercial
      );
    } else {
      const todayYmd = getTodaySaoPaulo().ymd;
      const nextYearYmd = dateToInputYMD(addOneYearUTC(parseDateInputToUTC(todayYmd)));
      const initial = calculateOfficialPricing(1);

      setName("");
      setLegalName("");
      setCnpj("");
      setAddress("");
      setResponsibleName("");
      setLegalRepName("");
      setLegalRepCpf("");
      setWhatsapp("");
      setEmail("");
      setSubdomain("");
      setStatus("ACTIVE");
      setActiveDoctors(1);
      setPlanCode(initial.planCode);
      setIsFounder(false);
      setFrdocPlusEnabled(false);
      setFrdocPlusMonthlyInput("0,00");
      setFrdocPlusSetupInput("0,00");
      setSetupInput(centsToReaisString(initial.setupFeeCents));
      setSetupInstallments("1");
      setMonthlyInput(centsToReaisString(initial.monthlyFeeCents));
      setManualPriceOverride(false);
      setDueDay(10);
      setStartDate(todayYmd);
      setNextAdjustmentDate(nextYearYmd);
      setContractStartDate(todayYmd);
      setFidelityMonthsInput(String(defaultFidelityMonths));
      setContractStatus("DRAFT");
      setInfraType(DEFAULT_INFRA_TYPE);
      setInfraCostInput("0,00");
      setTechnicalNotes("");
      setParceiroId("");

      setLogoUrl("");
      setPresentationSlug("");
      setSlugManuallyEdited(false);
      setPresentationAtivo(true);
      setShowHubAdvanced(false);
      setHubEspecialidade(DEFAULT_PRESENTATION_ESPECIALIDADE);
      setHubWhatsappDemo(presentationDefaults.whatsapp_demo_numero);
      setHubWhatsappDemoMsg(presentationDefaults.whatsapp_demo_mensagem);
      setHubCpfTeste(presentationDefaults.cpf_teste_demo);
      setHubProntuarioUrl(presentationDefaults.prontuario_demo_url);
      setHubExibirCredenciais(presentationDefaults.exibir_credenciais_demo);
      setHubDemoUsuario(presentationDefaults.demo_usuario);
      setHubDemoSenha(presentationDefaults.demo_senha);
      setHubWhatsappComercial(presentationDefaults.whatsapp_comercial);
    }
  }, [open, clinic, defaultFidelityMonths, presentationDefaults]);

  const effectiveFidelityMonths = useMemo(() => {
    const parsed = Number.parseInt(fidelityMonthsInput, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultFidelityMonths;
  }, [fidelityMonthsInput, defaultFidelityMonths]);

  const fidelityEndPreview = useMemo(() => {
    if (!contractStartDate) return null;
    const end = getFidelityEndDate(
      parseDateInputToUTC(contractStartDate),
      effectiveFidelityMonths
    );
    return end ? formatDateBR(end) : null;
  }, [contractStartDate, effectiveFidelityMonths]);

  const missingContractFields = useMemo(
    () =>
      getClinicMissingContractFields({
        name,
        legalName,
        cnpj,
        address,
        responsibleName,
        legalRepName,
        legalRepCpf,
        subdomain,
      }),
    [
      name,
      legalName,
      cnpj,
      address,
      responsibleName,
      legalRepName,
      legalRepCpf,
      subdomain,
    ]
  );

  const parsedBaseMonthlyCents = useMemo(
    () => parseBRLToCents(monthlyInput),
    [monthlyInput]
  );
  const parsedBaseSetupCents = useMemo(
    () => parseBRLToCents(setupInput),
    [setupInput]
  );
  const parsedFrdocPlusMonthlyCents = useMemo(
    () => (frdocPlusEnabled ? parseBRLToCents(frdocPlusMonthlyInput) : 0),
    [frdocPlusEnabled, frdocPlusMonthlyInput]
  );
  const parsedFrdocPlusSetupCents = useMemo(
    () => (frdocPlusEnabled ? parseBRLToCents(frdocPlusSetupInput) : 0),
    [frdocPlusEnabled, frdocPlusSetupInput]
  );
  const parsedMonthlyCents = parsedBaseMonthlyCents + parsedFrdocPlusMonthlyCents;
  const parsedSetupCents = parsedBaseSetupCents + parsedFrdocPlusSetupCents;

  async function handleLookupCnpj() {
    const digits = cnpj.replace(/\D/g, "");
    if (digits.length !== 14) {
      setCnpjMessage({
        type: "err",
        text: "Digite os 14 números do CNPJ para consultar.",
      });
      return;
    }

    setSearchingCnpj(true);
    setCnpjMessage(null);
    try {
      const res = await fetch(`/api/cnpj/${digits}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCnpjMessage({
          type: "err",
          text: data.error ?? "Não foi possível consultar o CNPJ.",
        });
        return;
      }

      setCnpj(data.cnpj || cnpj);
      if (data.legalName) setLegalName(data.legalName);
      if (data.tradeName && !name.trim()) setName(data.tradeName);
      else if (data.tradeName) setName(data.tradeName);
      if (data.address) setAddress(data.address);
      if (data.email && !email.trim()) setEmail(data.email);
      if (data.phone && !whatsapp.trim()) setWhatsapp(data.phone);

      const qsa: QsaPartner[] = Array.isArray(data.partners) ? data.partners : [];
      setPartners(qsa);

      if (qsa.length === 1 && qsa[0]) {
        if (!responsibleName.trim()) setResponsibleName(qsa[0].name);
        if (!legalRepName.trim()) setLegalRepName(qsa[0].name);
      }

      setCnpjMessage({
        type: "ok",
        text: `Dados preenchidos (${data.statusText || "Receita Federal"}).`,
      });
    } catch {
      setCnpjMessage({
        type: "err",
        text: "Erro de conexão ao buscar dados do CNPJ.",
      });
    } finally {
      setSearchingCnpj(false);
    }
  }

  function selectPartner(partnerName: string) {
    setLegalRepName(partnerName);
    if (!responsibleName.trim()) {
      setResponsibleName(partnerName);
    }
  }

  function handleDoctorsChange(nextValue: number) {
    const safeDoctors = Math.max(1, Math.min(500, Math.trunc(nextValue || 1)));
    setActiveDoctors(safeDoctors);

    if (!manualPriceOverride) {
      const suggestion = calculateOfficialPricing(safeDoctors);
      setPlanCode(suggestion.planCode);
      if (!suggestion.isCustomPricing) {
        setSetupInput(
          centsToReaisString(isFounder ? 0 : suggestion.setupFeeCents)
        );
        setMonthlyInput(centsToReaisString(suggestion.monthlyFeeCents));
      }
    }
  }

  function applyOfficialTable() {
    setPlanCode(officialPricing.planCode);
    if (!officialPricing.isCustomPricing) {
      setSetupInput(
        centsToReaisString(isFounder ? 0 : officialPricing.setupFeeCents)
      );
      setMonthlyInput(centsToReaisString(officialPricing.monthlyFeeCents));
    }
    setManualPriceOverride(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);

    const parsedFidelity = fidelityMonthsInput.trim()
      ? Number.parseInt(fidelityMonthsInput.trim(), 10)
      : null;
    const parsedInstallments = setupInstallments.trim()
      ? Number.parseInt(setupInstallments.trim(), 10)
      : null;

    // Salva apenas overrides que diferem dos padrões globais para preservar herança automática
    const sameDigits = (a: string, b: string) =>
      sanitizeWhatsAppNumber(a) === sanitizeWhatsAppNumber(b);

    const presentationConfigPayload: ClinicPresentationConfigOverride = {
      ativo: presentationAtivo,
      especialidade:
        hubEspecialidade.trim() &&
        hubEspecialidade.trim().toLowerCase() !==
          DEFAULT_PRESENTATION_ESPECIALIDADE.toLowerCase()
          ? hubEspecialidade.trim()
          : null,
      whatsapp_demo_numero:
        hubWhatsappDemo.trim() &&
        !sameDigits(hubWhatsappDemo, presentationDefaults.whatsapp_demo_numero)
          ? hubWhatsappDemo.trim()
          : null,
      whatsapp_demo_mensagem:
        hubWhatsappDemoMsg.trim() &&
        hubWhatsappDemoMsg.trim() !==
          presentationDefaults.whatsapp_demo_mensagem.trim()
          ? hubWhatsappDemoMsg.trim()
          : null,
      cpf_teste_demo:
        hubCpfTeste.trim() !== presentationDefaults.cpf_teste_demo.trim()
          ? hubCpfTeste.trim() || null
          : null,
      prontuario_demo_url:
        hubProntuarioUrl.trim() &&
        hubProntuarioUrl.trim().replace(/\/+$/, "") !==
          presentationDefaults.prontuario_demo_url.trim().replace(/\/+$/, "")
          ? hubProntuarioUrl.trim()
          : null,
      exibir_credenciais_demo:
        hubExibirCredenciais !== presentationDefaults.exibir_credenciais_demo
          ? hubExibirCredenciais
          : null,
      demo_usuario:
        hubDemoUsuario.trim() !== presentationDefaults.demo_usuario.trim()
          ? hubDemoUsuario.trim() || null
          : null,
      demo_senha:
        hubDemoSenha.trim() !== presentationDefaults.demo_senha.trim()
          ? hubDemoSenha.trim() || null
          : null,
      whatsapp_comercial:
        !sameDigits(hubWhatsappComercial, presentationDefaults.whatsapp_comercial)
          ? hubWhatsappComercial.trim() || null
          : null,
    };

    const payload = {
      name,
      legalName: legalName || null,
      cnpj: cnpj || null,
      address: address || null,
      responsibleName,
      legalRepName: legalRepName || responsibleName || null,
      legalRepCpf: legalRepCpf || null,
      whatsapp,
      email: email || null,
      subdomain: subdomain || null,
      presentationSlug: presentationSlug.trim() || null,
      logoUrl: logoUrl.trim() || null,
      presentationConfig: presentationConfigPayload,
      status,
      activeDoctors,
      planTier: OFFICIAL_PLAN_BY_CODE[planCode].dbTier,
      isFounder,
      setupFeeCents: parsedSetupCents,
      setupInstallments:
        parsedInstallments && parsedInstallments > 0 ? parsedInstallments : null,
      monthlyFeeCents: parsedMonthlyCents,
      frdocPlusEnabled,
      frdocPlusMonthlyCents: parsedFrdocPlusMonthlyCents,
      frdocPlusSetupCents: parsedFrdocPlusSetupCents,
      dueDay,
      startDate,
      nextAdjustmentDate: nextAdjustmentDate || null,
      contractStartDate: contractStartDate || null,
      fidelityMonths:
        parsedFidelity && parsedFidelity > 0 ? parsedFidelity : null,
      contractStatus,
      infraType,
      infraCostCents: parseBRLToCents(infraCostInput),
      technicalNotes: technicalNotes || null,
      parceiroId: parceiroId || null,
      ...(!clinic ? { generateContract: generateContractOnSave } : {}),
    };

    try {
      const res = await fetch(
        clinic ? `/api/clinics/${clinic.id}` : "/api/clinics",
        {
          method: clinic ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao salvar clínica.");
        setSaving(false);
        return;
      }

      onSaved({
        clinic: data.clinic as ClinicRecord,
        contract: (data.contract as ContractGenerationSummary | null) ?? null,
      });
      onClose();
    } catch {
      setError("Falha de comunicação com o servidor.");
    } finally {
      setSaving(false);
    }
  }

  const effectivePresentationSlug = useMemo(() => {
    const manual = presentationSlug.trim();
    if (manual) return sanitizePresentationSlug(manual);
    if (name.trim()) return sanitizePresentationSlug(name);
    return "";
  }, [presentationSlug, name]);

  const savedClinicSlug = clinic?.presentationSlug?.trim() || "";

  async function handleCopyHubUrl(slugToCopy: string) {
    if (!slugToCopy) return;
    const origin =
      getConfiguredPublicAppOrigin() ||
      (typeof window !== "undefined" ? window.location.origin : "");
    const fullUrl = `${origin}${getPresentationHubPath(slugToCopy)}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedHubLink(true);
      window.setTimeout(() => setCopiedHubLink(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  }

  function handleRestoreGlobalHubDefaults() {
    setHubEspecialidade(DEFAULT_PRESENTATION_ESPECIALIDADE);
    setHubWhatsappDemo(presentationDefaults.whatsapp_demo_numero);
    setHubWhatsappDemoMsg(presentationDefaults.whatsapp_demo_mensagem);
    setHubCpfTeste(presentationDefaults.cpf_teste_demo);
    setHubProntuarioUrl(presentationDefaults.prontuario_demo_url);
    setHubExibirCredenciais(presentationDefaults.exibir_credenciais_demo);
    setHubDemoUsuario(presentationDefaults.demo_usuario);
    setHubDemoSenha(presentationDefaults.demo_senha);
    setHubWhatsappComercial(presentationDefaults.whatsapp_comercial);
  }

  const expectedSetupCents = isFounder ? 0 : officialPricing.setupFeeCents;
  const differsFromOfficial = officialPricing.isCustomPricing
    ? planCode !== officialPricing.planCode
    : parseBRLToCents(setupInput) !== expectedSetupCents ||
      parseBRLToCents(monthlyInput) !== officialPricing.monthlyFeeCents ||
      planCode !== officialPricing.planCode;

  return (
    <SlideOverDrawer
      open={open}
      title={isEditing ? "Editar Clínica" : "Nova Clínica"}
      subtitle="Consulta automática na Receita Federal, precificação FRdoc 2.0 e infraestrutura."
      widthClass="max-w-xl"
      onClose={onClose}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="clinic-drawer-form"
            disabled={saving || logoProcessing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {isEditing
              ? "Salvar Alterações"
              : generateContractOnSave
                ? "Cadastrar e Gerar Contrato"
                : "Cadastrar Clínica"}
          </button>
        </div>
      }
    >
      <form id="clinic-drawer-form" onSubmit={handleSubmit} className="space-y-6">
        {/* Topo: Consulta Pública de CNPJ */}
        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4">
          <label className="mb-1.5 block text-xs font-semibold text-[#0F172A]">
            Consulta Rápida por CNPJ (Receita Federal)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={cnpj}
              onChange={(e) => setCnpj(e.target.value)}
              placeholder="00.000.000/0001-00"
              className="flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
            />
            <button
              type="button"
              onClick={() => void handleLookupCnpj()}
              disabled={searchingCnpj}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {searchingCnpj ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Search className="h-3.5 w-3.5" />
              )}
              Buscar
            </button>
          </div>

          {cnpjMessage && (
            <p
              className={`mt-2 text-xs ${
                cnpjMessage.type === "ok" ? "text-[#059669]" : "text-rose-600"
              }`}
            >
              {cnpjMessage.text}
            </p>
          )}

          {/* Lista de Sócios (QSA) para seleção rápida */}
          {partners.length > 0 && (
            <div className="mt-3 border-t border-[#E2E8F0] pt-2.5">
              <p className="mb-1.5 text-[11px] font-medium text-[#64748B]">
                Quadro Societário (clique para selecionar o responsável legal):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {partners.map((p) => {
                  const selected = legalRepName === p.name;
                  return (
                    <button
                      key={`${p.name}-${p.role}`}
                      type="button"
                      onClick={() => selectPartner(p.name)}
                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs transition ${
                        selected
                          ? "border-[#059669] bg-emerald-50 font-medium text-[#059669]"
                          : "border-[#E2E8F0] bg-white text-[#0F172A] hover:bg-slate-50"
                      }`}
                    >
                      {selected ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <UserCheck className="h-3 w-3 text-[#64748B]" />
                      )}
                      <span>{p.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Seção 1: Identificação e Dados Jurídicos */}
        <div className="space-y-3">
          <h3 className="text-xs font-semibold tracking-wider text-[#64748B] uppercase">
            Identificação & Representação Legal
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Nome Fantasia / Clínica *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => {
                  const nextName = e.target.value;
                  setName(nextName);
                  if (!isEditing && !slugManuallyEdited) {
                    setPresentationSlug(
                      nextName.trim() ? sanitizePresentationSlug(nextName) : ""
                    );
                  }
                }}
                placeholder="Clínica Endocardio"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Status na Carteira
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ClinicStatus)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              >
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {CLINIC_STATUS_META[st].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Origem / Parceiro Indicador
              </label>
              <select
                value={parceiroId}
                onChange={(e) => setParceiroId(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              >
                <option value="">Venda Direta (sem parceiro indicador)</option>
                {partnerOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    Parceiro: {p.name} (@{p.username})
                    {!p.ativo ? " [Inativo]" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Razão Social (Contrato)
              </label>
              <input
                type="text"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                placeholder="Preenchido via CNPJ ou manualmente"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Endereço Completo da Sede
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Rua, nº, bairro, cidade/UF, CEP"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Médico / Contato Principal *
              </label>
              <input
                type="text"
                required
                value={responsibleName}
                onChange={(e) => setResponsibleName(e.target.value)}
                placeholder="Dr. Rafael Mendes"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                WhatsApp *
              </label>
              <input
                type="text"
                required
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="(31) 99999-9999"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Representante Legal (Contrato)
              </label>
              <input
                type="text"
                value={legalRepName}
                onChange={(e) => setLegalRepName(e.target.value)}
                placeholder="Nome completo do representante"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                CPF do Representante
              </label>
              <input
                type="text"
                value={legalRepCpf}
                onChange={(e) => setLegalRepCpf(e.target.value)}
                placeholder="000.000.000-00"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                E-mail
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="contato@clinica.com.br"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Subdomínio Dedicado
              </label>
              <input
                type="text"
                value={subdomain}
                onChange={(e) => setSubdomain(e.target.value)}
                placeholder="clinica.frdoc.com.br"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>
          </div>
        </div>

        {/* Seção 2: Plano FRdoc & Fidelidade */}
        <div className="space-y-3 border-t border-[#E2E8F0] pt-5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold tracking-wider text-[#64748B] uppercase">
              Plano FRdoc & Fidelidade
            </h3>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#0F172A]">
              <input
                type="checkbox"
                checked={isFounder}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setIsFounder(checked);
                  if (!manualPriceOverride && !officialPricing.isCustomPricing) {
                    setSetupInput(
                      centsToReaisString(
                        checked ? 0 : officialPricing.setupFeeCents
                      )
                    );
                  }
                }}
                className="h-3.5 w-3.5 accent-[#059669]"
              />
              Condição Abertura (Primeiras 5)
            </label>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs">
            <span className="text-[#64748B]">
              Tabela Oficial ({officialPricing.tierLabel}):{" "}
              {officialPricing.isCustomPricing ? (
                <strong className="text-[#0F172A]">
                  Sob consulta (defina valores negociados)
                </strong>
              ) : (
                <>
                  <strong className="font-mono-num text-[#0F172A]">
                    {formatBRL(officialPricing.monthlyFeeCents)}/mês
                  </strong>{" "}
                  + Setup{" "}
                  {isFounder
                    ? "R$ 0,00 (isento)"
                    : formatBRL(officialPricing.setupFeeCents)}
                </>
              )}
            </span>
            {differsFromOfficial && (
              <button
                type="button"
                onClick={applyOfficialTable}
                className="font-medium text-[#059669] hover:underline"
              >
                Restaurar tabela
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Médicos Ativos *
              </label>
              <input
                type="number"
                min={1}
                max={500}
                required
                value={activeDoctors}
                onChange={(e) => handleDoctorsChange(Number(e.target.value))}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Plano
              </label>
              <select
                value={planCode}
                onChange={(e) => {
                  const nextCode = e.target.value as OfficialPlanCode;
                  setPlanCode(nextCode);
                  const opt = OFFICIAL_PLAN_OPTIONS.find(
                    (o) => o.code === nextCode
                  );
                  if (opt && !opt.isCustomPricing && !manualPriceOverride) {
                    setSetupInput(
                      centsToReaisString(isFounder ? 0 : opt.setupFeeCents)
                    );
                    setMonthlyInput(centsToReaisString(opt.monthlyFeeCents));
                  } else {
                    setManualPriceOverride(true);
                  }
                }}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              >
                {PLAN_CODE_OPTIONS.map((code) => {
                  const meta = OFFICIAL_PLAN_BY_CODE[code];
                  return (
                    <option key={code} value={code}>
                      {meta.label} ({meta.range})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Vencimento (1–28)
              </label>
              <input
                type="number"
                min={1}
                max={28}
                required
                value={dueDay}
                onChange={(e) => setDueDay(Number(e.target.value))}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                {frdocPlusEnabled ? "Mensalidade Base (R$) *" : "Mensalidade (R$) *"}
              </label>
              <input
                type="text"
                required
                value={monthlyInput}
                onChange={(e) => {
                  setMonthlyInput(e.target.value);
                  setManualPriceOverride(true);
                }}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm font-semibold text-[#059669] outline-none focus:border-[#059669]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                {frdocPlusEnabled ? "Setup Base (R$)" : "Setup (R$)"}
              </label>
              <input
                type="text"
                required
                value={setupInput}
                onChange={(e) => {
                  setSetupInput(e.target.value);
                  setManualPriceOverride(true);
                }}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Parcelas Setup
              </label>
              <select
                value={setupInstallments}
                onChange={(e) => setSetupInstallments(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              >
                <option value="1">À vista (1x)</option>
                <option value="2">2x mensais</option>
                <option value="3">3x mensais</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Início Contrato
              </label>
              <input
                type="date"
                value={contractStartDate}
                onChange={(e) => setContractStartDate(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Fidelidade (meses)
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={fidelityMonthsInput}
                onChange={(e) => setFidelityMonthsInput(e.target.value)}
                placeholder={`${defaultFidelityMonths}`}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Próximo IPCA
              </label>
              <input
                type="date"
                value={nextAdjustmentDate}
                onChange={(e) => setNextAdjustmentDate(e.target.value)}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>
          </div>

          {/* Módulo Adicional — FRdoc Plus (Recepção & Triagem WhatsApp Oficial) */}
          <div
            className={`rounded-xl border p-3.5 transition ${
              frdocPlusEnabled
                ? "border-emerald-300 bg-emerald-50/40"
                : "border-[#E2E8F0] bg-[#F8FAFC]"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0F172A]">
                  Módulo Adicional — FRdoc Plus (WhatsApp Oficial)
                </p>
                <p className="text-[11px] text-[#64748B]">
                  Recepção clínica e triagem via WhatsApp Oficial (Meta Cloud API).
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={frdocPlusEnabled}
                aria-label="Ligar ou desligar FRdoc Plus"
                onClick={() => setFrdocPlusEnabled((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  frdocPlusEnabled ? "bg-[#059669]" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    frdocPlusEnabled ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>

            {frdocPlusEnabled && (
              <div className="mt-3 space-y-2.5 border-t border-emerald-200/70 pt-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                      Mensalidade FRdoc Plus (R$)
                    </label>
                    <input
                      type="text"
                      value={frdocPlusMonthlyInput}
                      onChange={(e) => setFrdocPlusMonthlyInput(e.target.value)}
                      placeholder="0,00"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm font-semibold text-[#059669] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                      Setup FRdoc Plus (R$)
                    </label>
                    <input
                      type="text"
                      value={frdocPlusSetupInput}
                      onChange={(e) => setFrdocPlusSetupInput(e.target.value)}
                      placeholder="0,00"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-[11px]">
                  <span className="text-[#64748B]">
                    Total consolidado (Contrato & Faturamento):
                  </span>
                  <span className="font-mono-num font-semibold text-[#0F172A]">
                    <span className="text-[#059669]">
                      {formatBRL(parsedMonthlyCents)}/mês
                    </span>{" "}
                    · Setup {formatBRL(parsedSetupCents)}
                  </span>
                </div>
                <p className="text-[11px] text-[#64748B]">
                  Respostas na janela de 24h são isentas; eventuais tarifas de templates ativos da Meta são pagas diretamente pela clínica à Meta.
                </p>
              </div>
            )}
          </div>

          {fidelityEndPreview && (
            <p className="text-[11px] text-[#64748B]">
              Término previsto da fidelidade:{" "}
              <strong className="font-mono-num text-[#0F172A]">
                {fidelityEndPreview}
              </strong>
            </p>
          )}
        </div>

        {/* Seção 3: Infraestrutura Dedicada */}
        <div className="space-y-3 border-t border-[#E2E8F0] pt-5">
          <h3 className="text-xs font-semibold tracking-wider text-[#64748B] uppercase">
            Infraestrutura Dedicada
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Ambiente Alocado
              </label>
              <select
                value={infraType}
                onChange={(e) => {
                  const nextType = e.target.value as InfraType;
                  setInfraType(nextType);
                  if (nextType === DEFAULT_INFRA_TYPE && !isEditing) {
                    setInfraCostInput("0,00");
                  }
                }}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              >
                {INFRA_OPTIONS.map((inf) => (
                  <option key={inf} value={inf}>
                    {INFRA_TYPE_LABELS[inf]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Custo Mensal de Nuvem (R$)
              </label>
              <input
                type="text"
                value={infraCostInput}
                onChange={(e) => setInfraCostInput(e.target.value)}
                placeholder="0,00"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Observações Técnicas
              </label>
              <input
                type="text"
                value={technicalNotes}
                onChange={(e) => setTechnicalNotes(e.target.value)}
                placeholder="Host/IP da VPS, container Docker, observações de backup..."
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669]"
              />
            </div>
          </div>
        </div>

        {/* Seção 4: Hub de Apresentação (QR Code) & Logo */}
        <div className="space-y-3.5 border-t border-[#E2E8F0] pt-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#64748B] uppercase">
                <QrCode className="h-3.5 w-3.5 text-[#059669]" />
                Hub de Apresentação (QR Code)
              </h3>
              <p className="mt-0.5 text-[11px] text-[#64748B]">
                Link mobile co-branded e tela de projeção com QR Code gerados automaticamente.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-[#64748B]">
                {presentationAtivo ? "Link ativo" : "Pausado"}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={presentationAtivo}
                aria-label="Ativar ou pausar link público de apresentação"
                onClick={() => setPresentationAtivo((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  presentationAtivo ? "bg-[#059669]" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    presentationAtivo ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Atalhos diretos (quando clínica já está salva) */}
          {isEditing && savedClinicSlug && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3">
              <a
                href={getPresentationTelaoPath(savedClinicSlug)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
              >
                <QrCode className="h-3.5 w-3.5 text-cyan-300" />
                Abrir Telão (QR Code)
              </a>
              <a
                href={getPresentationHubPath(savedClinicSlug)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-[#059669]"
              >
                <Smartphone className="h-3.5 w-3.5 text-[#059669]" />
                Abrir Hub Mobile
                <ExternalLink className="h-3 w-3 text-[#64748B]" />
              </a>
              <button
                type="button"
                onClick={() => void handleCopyHubUrl(savedClinicSlug)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
              >
                {copiedHubLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#059669]" />
                    <span className="text-[#059669]">Link copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#64748B]" />
                    <span>Copiar link</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Logo da Clínica */}
          <ClinicLogoUpload
            value={logoUrl}
            onChange={setLogoUrl}
            clinicName={name}
            label="Logo da Clínica (exibida no Hub e Telão)"
            optional
            hadInitialLogo={Boolean(clinic?.logoUrl)}
            disabled={saving}
            onProcessingChange={setLogoProcessing}
          />

          {/* Opção alternativa: colar URL pública da logo */}
          {!logoUrl.startsWith("data:") && (
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                Ou informe uma URL direta da logo (opcional)
              </label>
              <input
                type="text"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://clinica.com.br/logo.png"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 font-mono text-xs text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669]"
              />
            </div>
          )}

          {/* Slug automático editável */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Slug Público da Apresentação
              </label>
              <div className="flex items-center overflow-hidden rounded-lg border border-[#E2E8F0] bg-white focus-within:border-[#059669] focus-within:ring-2 focus-within:ring-emerald-500/15">
                <span className="border-r border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 font-mono text-xs text-[#64748B]">
                  /apresentacao/
                </span>
                <input
                  type="text"
                  value={presentationSlug}
                  onChange={(e) => {
                    setSlugManuallyEdited(true);
                    setPresentationSlug(
                      sanitizePresentationSlugTyping(e.target.value)
                    );
                  }}
                  placeholder={effectivePresentationSlug || "clinica-vida-endocrino"}
                  className="min-w-0 flex-1 bg-white px-3 py-2 font-mono text-xs text-[#0F172A] placeholder-slate-400 outline-none"
                />
              </div>
              <p className="mt-1 text-[11px] text-[#64748B]">
                Gerado automaticamente a partir do nome da clínica (colisões recebem sufixo automático).
              </p>
            </div>
          </div>

          {/* Edição opcional dos campos do Hub (pré-preenchidos com os padrões globais) */}
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
            <button
              type="button"
              onClick={() => setShowHubAdvanced((prev) => !prev)}
              className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-[#0F172A] transition hover:bg-slate-100/60"
            >
              <span>
                Personalizar links, CPF de teste e credenciais demo (opcional)
              </span>
              {showHubAdvanced ? (
                <ChevronUp className="h-4 w-4 text-[#64748B]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#64748B]" />
              )}
            </button>

            {showHubAdvanced && (
              <div className="space-y-3 border-t border-[#E2E8F0] px-3.5 py-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] text-[#64748B]">
                    Campos pré-preenchidos com os padrões globais de Configurações. Altere apenas se quiser sobrescrever para esta clínica.
                  </p>
                  <button
                    type="button"
                    onClick={handleRestoreGlobalHubDefaults}
                    className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#059669] hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Padrões globais
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                      Especialidade / Subtítulo
                    </label>
                    <input
                      type="text"
                      value={hubEspecialidade}
                      onChange={(e) => setHubEspecialidade(e.target.value)}
                      placeholder="Endocrinologia"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                      CPF Fictício de Teste (Demo)
                    </label>
                    <input
                      type="text"
                      value={hubCpfTeste}
                      onChange={(e) => setHubCpfTeste(e.target.value)}
                      placeholder="000.000.000-00"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 font-mono-num text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                      WhatsApp Demo (FRdoc Plus)
                    </label>
                    <input
                      type="text"
                      value={hubWhatsappDemo}
                      onChange={(e) => setHubWhatsappDemo(e.target.value)}
                      placeholder="553173008147"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 font-mono-num text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                      WhatsApp Comercial (FRdoc)
                    </label>
                    <input
                      type="text"
                      value={hubWhatsappComercial}
                      onChange={(e) => setHubWhatsappComercial(e.target.value)}
                      placeholder="5531999999999"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 font-mono-num text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                      Mensagem Inicial do WhatsApp Demo
                    </label>
                    <input
                      type="text"
                      value={hubWhatsappDemoMsg}
                      onChange={(e) => setHubWhatsappDemoMsg(e.target.value)}
                      placeholder="Olá! Quero testar a triagem da FRdoc."
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                      URL do Prontuário Demo
                    </label>
                    <input
                      type="text"
                      value={hubProntuarioUrl}
                      onChange={(e) => setHubProntuarioUrl(e.target.value)}
                      placeholder="https://demo.frdoc.com.br"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 font-mono text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                </div>

                {/* Credenciais opcionais de degustação */}
                <div className="rounded-lg border border-[#E2E8F0] bg-white p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-medium text-[#0F172A]">
                        Exibir credenciais de degustação no Hub
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        Desativado por padrão. Quando desligado, usuário e senha nunca são trafegados na página pública.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={hubExibirCredenciais}
                      onClick={() => setHubExibirCredenciais((prev) => !prev)}
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                        hubExibirCredenciais ? "bg-[#059669]" : "bg-slate-300"
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                          hubExibirCredenciais
                            ? "translate-x-5"
                            : "translate-x-0.5"
                        }`}
                      />
                    </button>
                  </div>

                  {hubExibirCredenciais && (
                    <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-[#E2E8F0] pt-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#0F172A]">
                          Usuário Demo
                        </label>
                        <input
                          type="text"
                          value={hubDemoUsuario}
                          onChange={(e) => setHubDemoUsuario(e.target.value)}
                          placeholder="demo@frdoc.com.br"
                          className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-[#0F172A]">
                          Senha Demo
                        </label>
                        <input
                          type="text"
                          value={hubDemoSenha}
                          onChange={(e) => setHubDemoSenha(e.target.value)}
                          placeholder="Senha fictícia de degustação"
                          className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 font-mono text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Gatilho 2 — Geração Automática de Contrato (somente para novas clínicas) */}
        {!isEditing && (
          <div className="border-t border-[#E2E8F0] pt-5">
            <div
              className={`rounded-xl border p-4 transition ${
                generateContractOnSave
                  ? "border-emerald-300 bg-emerald-50/60"
                  : "border-[#E2E8F0] bg-[#F8FAFC]"
              }`}
            >
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={generateContractOnSave}
                  onChange={(e) => setGenerateContractOnSave(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#059669]"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <FileSignature
                      className={`h-3.5 w-3.5 ${
                        generateContractOnSave
                          ? "text-[#059669]"
                          : "text-[#64748B]"
                      }`}
                    />
                    <span className="text-xs font-semibold text-[#0F172A]">
                      Gerar contrato automaticamente ao salvar
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#64748B]">
                    Cria o contrato digital vinculado na mesma operação com o
                    plano, valores oficiais, dados cadastrais e representante
                    legal preenchidos acima.
                  </p>
                </div>
              </label>

              {generateContractOnSave && (
                <div className="mt-3 space-y-2.5 border-t border-emerald-200/80 pt-3">
                  <div className="rounded-lg border border-emerald-200/80 bg-white px-3 py-2.5 text-[11px] text-[#334155]">
                    <p className="font-semibold text-[#0F172A]">
                      Prévia dos dados herdados no contrato:
                    </p>
                    <p className="mt-1">
                      <span className="text-[#64748B]">Contratante:</span>{" "}
                      <strong className="text-[#0F172A]">
                        {legalName.trim() || name.trim() || "Preencher nome"}
                      </strong>
                      {cnpj.trim() ? ` · CNPJ ${cnpj.trim()}` : ""}
                    </p>
                    <p className="mt-0.5">
                      <span className="text-[#64748B]">Representante:</span>{" "}
                      <strong className="text-[#0F172A]">
                        {legalRepName.trim() ||
                          responsibleName.trim() ||
                          "Preencher responsável"}
                      </strong>
                      {legalRepCpf.trim() ? ` · CPF ${legalRepCpf.trim()}` : ""}
                    </p>
                    <p className="mt-0.5 font-mono-num">
                      <span className="font-sans text-[#64748B]">Plano:</span>{" "}
                      <strong className="font-sans text-[#0F172A]">
                        {OFFICIAL_PLAN_BY_CODE[planCode].label}
                      </strong>{" "}
                      ({activeDoctors} méd.)
                      {frdocPlusEnabled ? " + FRdoc Plus" : ""} ·{" "}
                      <strong className="text-[#059669]">
                        {formatBRL(parsedMonthlyCents)}/mês
                      </strong>{" "}
                      · Setup {formatBRL(parsedSetupCents)} · Fidelidade{" "}
                      {effectiveFidelityMonths}m
                    </p>
                  </div>

                  {missingContractFields.length === 0 ? (
                    <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-white/80 px-3 py-2 text-[11px] text-emerald-900">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#059669]" />
                      <span>
                        Dados cadastrais da clínica completos. O contrato será
                        gerado pronto para envio e assinatura eletrônica (caso
                        os dados da Contratada em Configurações também estejam
                        preenchidos).
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span>
                        <strong>Campos pendentes para envio direto:</strong>{" "}
                        {missingContractFields.map((f) => f.label).join(", ")}.
                        Você pode preencher acima agora ou salvar mesmo assim —
                        o contrato será criado como <strong>Rascunho</strong>{" "}
                        pronto para revisão e complemento.
                      </span>
                    </div>
                  )}

                  {parsedMonthlyCents <= 0 && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/90 px-3 py-2 text-[11px] text-amber-900">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                      <span>
                        A mensalidade está em <strong>R$ 0,00</strong>. Caso
                        seja plano Enterprise, informe o valor negociado antes
                        de enviar o contrato ao cliente.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
      </form>
    </SlideOverDrawer>
  );
}
