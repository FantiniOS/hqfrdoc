import fs from "node:fs";
import path from "node:path";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import { formatBRL, formatDateBR } from "@/lib/format";
import {
  formatCnpjMask,
  formatCpfMask,
  formatSetupInstallmentsLabel,
} from "@/lib/contract";
import { getInfraTypeLabel } from "@/lib/pricing";

export interface PdfContractRecord {
  id: string;
  token: string;
  status: string;
  contentSnapshot: string;
  documentHash: string;
  planSnapshot: string;
  monthlyFeeSnapshot: number;
  setupFeeSnapshot: number;
  setupInstallments: number;
  isFounderSnapshot: boolean;
  dueDaySnapshot: number;
  infraSnapshot: string;
  penaltyPctSnapshot: number;
  courtSnapshot: string;
  clinicLegalNameSnapshot: string | null;
  clinicCnpjSnapshot: string | null;
  clinicSubdomainSnapshot: string | null;
  hqLegalNameSnapshot: string | null;
  hqCnpjSnapshot: string | null;
  fidelityMonths: number;
  startDate: Date | string;
  endDate: Date | string;
  signedAt: Date | string | null;
  signerName: string | null;
  signerCpf: string | null;
  signerIp: string | null;
  signerUserAgent: string | null;
  signatureDataUrl: string | null;
  createdAt: Date | string;
}

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 48;
const MARGIN_TOP = 72;
const MARGIN_BOTTOM = 58;
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2;

// Paleta Clara Executiva FRdoc
const COLOR_SLATE_900 = rgb(0.059, 0.09, 0.165); // #0F172A
const COLOR_SLATE_700 = rgb(0.204, 0.255, 0.333); // #334155
const COLOR_SLATE_500 = rgb(0.392, 0.455, 0.545); // #64748B
const COLOR_BORDER = rgb(0.886, 0.91, 0.941); // #E2E8F0
const COLOR_BG_SOFT = rgb(0.973, 0.98, 0.988); // #F8FAFC
const COLOR_BG_HEADER = rgb(0.945, 0.961, 0.976); // #F1F5F9
const COLOR_WHITE = rgb(1, 1, 1);

const COLOR_EMERALD = rgb(0.02, 0.588, 0.412); // #059669
const COLOR_EMERALD_DARK = rgb(0.024, 0.373, 0.275); // #065F46
const COLOR_EMERALD_BG = rgb(0.925, 0.992, 0.961); // #ECFDF5
const COLOR_EMERALD_LINE = rgb(0.655, 0.953, 0.816); // #A7F3D0

const ATOMIC_SPACE = "\u0001";

/**
 * Sanitiza caracteres fora do WinAnsi para evitar falha de codificação na StandardFont,
 * preservando integralmente acentuação pt-BR e pontuação executiva.
 */
function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/\u2192/g, "->")
    .replace(/[^\x20-\x7E\xA0-\xFF•—–]/g, "");
}

/**
 * Substitui eventuais menções legadas de infraestrutura Oracle ao renderizar PDFs
 * de contratos antigos já gravados no banco.
 */
function replaceLegacyInfraMentions(text: string): string {
  return text
    .replace(/VM\s+Oracle\s+Dedicada/gi, getInfraTypeLabel("ORACLE_DEDICATED_VM"))
    .replace(/Oracle\s+Always\s+Free/gi, getInfraTypeLabel("ORACLE_ALWAYS_FREE"));
}

/**
 * Formata automaticamente CPF (11 dígitos) e CNPJ (14 dígitos) encontrados em texto corrido.
 */
function formatInlineBrazilianIds(text: string): string {
  return text
    .replace(
      /(CNPJ(?:\s+sob\s+o\s+n[º°]?|\s+n[º°]?)?\s*:?\s*)(\d{14})\b/gi,
      (_, prefix: string, digits: string) => `${prefix}${formatCnpjMask(digits)}`
    )
    .replace(
      /(CPF(?:\s+sob\s+o\s+n[º°]?|\s+n[º°]?)?\s*:?\s*)(\d{11})\b/gi,
      (_, prefix: string, digits: string) => `${prefix}${formatCpfMask(digits)}`
    );
}

function prepareDisplayText(text: string): string {
  return sanitizeWinAnsi(
    formatInlineBrazilianIds(replaceLegacyInfraMentions(text))
  );
}

/**
 * Mantém valores monetários (R$ 890,00, R$ 0,00 (Isento)) e identificadores curtos
 * unidos no mesmo token para impedir quebras estranhas no meio de um valor.
 */
function tokenizePreservingAtomicValues(text: string): string[] {
  const clean = prepareDisplayText(text).trim();
  if (!clean) return [];

  const protectedText = clean
    .replace(/R\$\s+([\d.,]+(?:\/[a-zA-ZÀ-ÿ]+)?)/g, `R$${ATOMIC_SPACE}$1`)
    .replace(
      new RegExp(`(R\\$${ATOMIC_SPACE}0,00)\\s+(\\(Isento\\))`, "gi"),
      `$1${ATOMIC_SPACE}$2`
    )
    .replace(/(n[º°])\s+(\d[\d./-]*)/gi, `$1${ATOMIC_SPACE}$2`)
    .replace(/(CPF|CNPJ)\s+([\d./-]{11,18})/g, `$1${ATOMIC_SPACE}$2`)
    .replace(/\b(dia)\s+(\d{1,2})\b/gi, `$1${ATOMIC_SPACE}$2`);

  return protectedText
    .split(/\s+/)
    .map((tok) => tok.replaceAll(ATOMIC_SPACE, " "))
    .filter(Boolean);
}

function wrapTokens(
  tokens: string[],
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  if (tokens.length === 0) return [];

  const lines: string[] = [];
  let current = "";

  for (const token of tokens) {
    const candidate = current ? `${current} ${token}` : token;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);

      if (font.widthOfTextAtSize(token, fontSize) > maxWidth) {
        // Fallback para palavras/URLs/hashes maiores que a largura útil da coluna
        let chunk = "";
        for (const ch of token) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = token;
      }
    }
  }

  if (current) lines.push(current);
  return lines;
}

function wrapLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const tokens = tokenizePreservingAtomicValues(text);
  if (tokens.length === 0) return [""];
  return wrapTokens(tokens, font, fontSize, maxWidth);
}

function formatDateTimeSignBR(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(d);
}

function buildFallbackDpaClauses(infraLabel: string): string[] {
  return [
    `1. Papéis de Controlador e Operador: Para fins da Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 — LGPD), a CONTRATANTE atua como Controladora dos dados pessoais e dos dados pessoais sensíveis de saúde de seus pacientes, médicos e colaboradores, e a CONTRATADA atua estritamente como Operadora, tratando os dados exclusivamente conforme as finalidades deste contrato.`,
    `2. Finalidade e Base Legal: O tratamento de dados realizado pela CONTRATADA limita-se à hospedagem, manutenção, operação técnica e suporte do software FRdoc 2.0, competindo exclusivamente à CONTRATANTE assegurar base legal adequada para a coleta e inserção dos dados na plataforma.`,
    `3. Medidas Técnicas de Segurança e Criptografia: A CONTRATADA adota medidas proporcionais à sensibilidade dos dados de saúde, incluindo ambiente dedicado em ${infraLabel}, com banco de dados exclusivo por clínica, criptografia em trânsito (HTTPS/TLS), controle restrito de acesso administrativo e rotina automatizada de backups diários criptografados.`,
    `4. Suboperadores: A CONTRATANTE autoriza a utilização de suboperadores estritamente necessários à entrega da infraestrutura em nuvem/datacenter e armazenamento externo criptografado de backups, sob padrões equivalentes de segurança e confidencialidade.`,
    `5. Direitos dos Titulares: Compete à CONTRATANTE atender às solicitações dos titulares previstas no art. 18 da LGPD, contando com apoio técnico razoável da CONTRATADA para viabilizar acesso, correção, portabilidade ou eliminação de dados na plataforma.`,
    `6. Notificação de Incidentes de Segurança: Em caso de incidente de segurança confirmado que possa acarretar risco ou dano relevante aos titulares, a CONTRATADA notificará a CONTRATANTE em até 48 (quarenta e oito) horas após a confirmação técnica.`,
    `7. Eliminação e Portabilidade ao Término: Encerrado o contrato, mediante quitação das obrigações vencidas, os dados serão disponibilizados para exportação em até 15 (quinze) dias corridos e eliminados de forma irreversível após 30 (trinta) dias, conforme Cláusula 7ª do Contrato Principal.`,
  ];
}

export async function generateContractPdfBytes(
  contract: PdfContractRecord
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const safeClinicTitle = prepareDisplayText(
    contract.clinicLegalNameSnapshot || "Clínica"
  );
  pdfDoc.setTitle(`Contrato FRdoc 2.0 — ${safeClinicTitle}`);
  pdfDoc.setAuthor("FRdoc");
  pdfDoc.setSubject(
    `Instrumento Contratual SaaS & Infraestrutura Dedicada — ${safeClinicTitle}`
  );
  pdfDoc.setProducer("FRdoc HQ Native Contract Engine");
  pdfDoc.setCreator("FRdoc HQ");

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  let logoImage: PDFImage | null = null;
  try {
    const logoPath = path.join(process.cwd(), "public", "frdoc-logo.png");
    if (fs.existsSync(logoPath)) {
      const logoBytes = fs.readFileSync(logoPath);
      logoImage = await pdfDoc.embedPng(logoBytes);
    }
  } catch {
    logoImage = null;
  }

  const refCode = `FRDOC-${contract.id.slice(-6).toUpperCase()}`;
  const infraLabel = getInfraTypeLabel(contract.infraSnapshot);
  const formattedHqCnpj = formatCnpjMask(contract.hqCnpjSnapshot);
  const formattedClinicCnpj = formatCnpjMask(contract.clinicCnpjSnapshot);
  const formattedSignerCpf = formatCpfMask(contract.signerCpf);

  const addNewPage = (): { page: PDFPage; y: number } => {
    const page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);

    // Cabeçalho executivo limpo (logo oficial transparente à esquerda, título e REF à direita)
    if (logoImage) {
      const hdrLogoH = 19;
      const hdrLogoW = (logoImage.width / logoImage.height) * hdrLogoH;
      page.drawImage(logoImage, {
        x: MARGIN_X,
        y: A4_HEIGHT - 44.5,
        width: hdrLogoW,
        height: hdrLogoH,
      });
    } else {
      page.drawText("FRdoc", {
        x: MARGIN_X,
        y: A4_HEIGHT - 38,
        size: 13,
        font: fontBold,
        color: COLOR_EMERALD_DARK,
      });
    }

    const headerTitle = sanitizeWinAnsi(
      "Instrumento Contratual SaaS & Infraestrutura Dedicada"
    );
    page.drawText(headerTitle, {
      x: A4_WIDTH - MARGIN_X - fontBold.widthOfTextAtSize(headerTitle, 8.4),
      y: A4_HEIGHT - 30.5,
      size: 8.4,
      font: fontBold,
      color: COLOR_SLATE_700,
    });

    const rightRef = sanitizeWinAnsi(`REF: ${refCode}`);
    page.drawText(rightRef, {
      x: A4_WIDTH - MARGIN_X - fontMono.widthOfTextAtSize(rightRef, 8),
      y: A4_HEIGHT - 42,
      size: 8,
      font: fontMono,
      color: COLOR_EMERALD_DARK,
    });

    // Linha divisória institucional sutil em verde esmeralda
    const dividerY = A4_HEIGHT - 52;
    page.drawLine({
      start: { x: MARGIN_X, y: dividerY },
      end: { x: A4_WIDTH - MARGIN_X, y: dividerY },
      thickness: 0.85,
      color: COLOR_EMERALD_LINE,
    });
    page.drawLine({
      start: { x: MARGIN_X, y: dividerY },
      end: { x: MARGIN_X + 76, y: dividerY },
      thickness: 1.8,
      color: COLOR_EMERALD,
    });

    return { page, y: A4_HEIGHT - MARGIN_TOP };
  };

  let { page, y } = addNewPage();

  const ensureSpace = (neededHeight: number) => {
    if (y - neededHeight < MARGIN_BOTTOM) {
      const next = addNewPage();
      page = next.page;
      y = next.y;
    }
  };

  /**
   * Desenha cabeçalho de seção (Documento Principal, Anexo I, Anexo II)
   * com eyebrow institucional, título em destaque e traço esmeralda.
   */
  const drawSectionTitle = (eyebrow: string, title: string, titleSize = 12.5) => {
    const cleanEyebrow = sanitizeWinAnsi(eyebrow);
    const titleLines = wrapLines(title, fontBold, titleSize, CONTENT_WIDTH);
    const lineH = titleSize + 4;
    const totalH = 12 + titleLines.length * lineH + 14;
    ensureSpace(totalH + 24);

    page.drawText(cleanEyebrow, {
      x: MARGIN_X,
      y,
      size: 7.8,
      font: fontBold,
      color: COLOR_EMERALD,
    });
    y -= 14;

    for (const line of titleLines) {
      page.drawText(line, {
        x: MARGIN_X,
        y,
        size: titleSize,
        font: fontBold,
        color: COLOR_SLATE_900,
      });
      y -= lineH;
    }

    page.drawRectangle({
      x: MARGIN_X,
      y: y + 4,
      width: 44,
      height: 2,
      color: COLOR_EMERALD,
    });
    y -= 14;
  };

  /**
   * Desenha faixa limpa de cabeçalho de cláusula com barra lateral esmeralda.
   */
  const drawClauseBanner = (clauseTitle: string) => {
    const textMaxW = CONTENT_WIDTH - 22;
    const lines = wrapLines(clauseTitle, fontBold, 9.4, textMaxW);
    const lineH = 13.2;
    const boxH = lines.length * lineH + 10;

    // Garante espaço para o banner + início do próximo parágrafo (sem cabeçalho órfão)
    ensureSpace(boxH + 42);
    y -= 6;

    const boxBottom = y - boxH;
    page.drawRectangle({
      x: MARGIN_X,
      y: boxBottom,
      width: CONTENT_WIDTH,
      height: boxH,
      color: COLOR_BG_SOFT,
    });
    page.drawRectangle({
      x: MARGIN_X,
      y: boxBottom,
      width: 2.8,
      height: boxH,
      color: COLOR_EMERALD,
    });
    page.drawLine({
      start: { x: MARGIN_X, y: boxBottom },
      end: { x: MARGIN_X + CONTENT_WIDTH, y: boxBottom },
      thickness: 0.5,
      color: COLOR_BORDER,
    });

    lines.forEach((line, idx) => {
      page.drawText(line, {
        x: MARGIN_X + 11,
        y: y - 13.5 - idx * lineH,
        size: 9.4,
        font: fontBold,
        color: COLOR_SLATE_900,
      });
    });

    y = boxBottom - 9;
  };

  /**
   * Desenha card limpo para qualificação de CONTRATADA e CONTRATANTE.
   */
  const drawPartyCard = (
    roleLabel: "CONTRATADA" | "CONTRATANTE",
    bodyText: string,
    accentColor: RGB
  ) => {
    const padX = 12;
    const bodyLines = wrapLines(bodyText, fontRegular, 9, CONTENT_WIDTH - padX * 2 - 4);
    const lineH = 13.2;
    const cardH = 16 + bodyLines.length * lineH + 12;
    ensureSpace(cardH + 8);

    const cardBottom = y - cardH;
    page.drawRectangle({
      x: MARGIN_X,
      y: cardBottom,
      width: CONTENT_WIDTH,
      height: cardH,
      color: COLOR_BG_SOFT,
      borderColor: COLOR_BORDER,
      borderWidth: 0.6,
    });
    page.drawRectangle({
      x: MARGIN_X,
      y: cardBottom,
      width: 2.8,
      height: cardH,
      color: accentColor,
    });

    page.drawText(roleLabel, {
      x: MARGIN_X + padX,
      y: y - 13.5,
      size: 7.8,
      font: fontBold,
      color: accentColor,
    });

    bodyLines.forEach((line, idx) => {
      page.drawText(line, {
        x: MARGIN_X + padX,
        y: y - 27 - idx * lineH,
        size: 9,
        font: fontRegular,
        color: COLOR_SLATE_700,
      });
    });

    y = cardBottom - 8;
  };

  /**
   * Desenha parágrafo com suporte a prefixo em negrito inline (ex.: "1.2. Ambiente Exclusivo:").
   */
  const drawRichParagraph = (
    rawText: string,
    options?: {
      x?: number;
      maxWidth?: number;
      fontSize?: number;
      lineHeight?: number;
      gapAfter?: number;
      color?: RGB;
    }
  ) => {
    const x = options?.x ?? MARGIN_X;
    const maxWidth = options?.maxWidth ?? CONTENT_WIDTH;
    const fontSize = options?.fontSize ?? 9.2;
    const lineHeight = options?.lineHeight ?? 14;
    const gapAfter = options?.gapAfter ?? 5;
    const bodyColor = options?.color ?? COLOR_SLATE_700;

    const clean = prepareDisplayText(rawText).trim();
    if (!clean) return;

    // Detecta lead-in de subcláusula: "1.2. Título:" ou "1.2."
    const titledMatch = /^(\d+(?:\.\d+)?\.\s+[^:.]{2,64}:)\s+(.+)$/.exec(clean);
    const numOnlyMatch = !titledMatch
      ? /^(\d+\.\d+\.)\s+(.+)$/.exec(clean)
      : null;

    const leadBold = titledMatch?.[1] ?? numOnlyMatch?.[1] ?? null;
    const restText = titledMatch?.[2] ?? numOnlyMatch?.[2] ?? clean;

    if (leadBold) {
      const leadWidth = fontBold.widthOfTextAtSize(leadBold, fontSize) + 3.5;

      if (leadWidth <= maxWidth * 0.78) {
        const restTokens = tokenizePreservingAtomicValues(restText);
        let firstLineRest = "";
        let consumed = 0;

        for (let i = 0; i < restTokens.length; i++) {
          const tok = restTokens[i];
          const candidate = firstLineRest ? `${firstLineRest} ${tok}` : tok;
          if (
            leadWidth + fontRegular.widthOfTextAtSize(candidate, fontSize) <=
            maxWidth
          ) {
            firstLineRest = candidate;
            consumed = i + 1;
          } else {
            break;
          }
        }

        const remainingLines = wrapTokens(
          restTokens.slice(consumed),
          fontRegular,
          fontSize,
          maxWidth
        );
        const totalLines = 1 + remainingLines.length;
        ensureSpace(Math.min(totalLines, 3) * lineHeight + gapAfter);

        page.drawText(leadBold, {
          x,
          y,
          size: fontSize,
          font: fontBold,
          color: COLOR_SLATE_900,
        });
        if (firstLineRest) {
          page.drawText(firstLineRest, {
            x: x + leadWidth,
            y,
            size: fontSize,
            font: fontRegular,
            color: bodyColor,
          });
        }
        y -= lineHeight;

        for (const line of remainingLines) {
          ensureSpace(lineHeight + 2);
          page.drawText(line, {
            x,
            y,
            size: fontSize,
            font: fontRegular,
            color: bodyColor,
          });
          y -= lineHeight;
        }

        y -= gapAfter;
        return;
      }
    }

    const lines = wrapLines(clean, fontRegular, fontSize, maxWidth);
    ensureSpace(Math.min(lines.length, 3) * lineHeight + gapAfter);
    for (const line of lines) {
      ensureSpace(lineHeight + 2);
      page.drawText(line, {
        x,
        y,
        size: fontSize,
        font: fontRegular,
        color: bodyColor,
      });
      y -= lineHeight;
    }
    y -= gapAfter;
  };

  /**
   * Renderiza a tabela executiva de 2 colunas proporcionais (38% rótulo / 62% valor)
   * do Anexo I — Quadro Resumo Comercial.
   */
  const renderAnexoISection = (lines: string[]) => {
    drawSectionTitle("ANEXO I — CONDIÇÕES COMERCIAIS", "QUADRO RESUMO COMERCIAL", 13);

    const setupSummary = `${formatBRL(contract.setupFeeSnapshot)} (${formatSetupInstallmentsLabel(
      contract.setupFeeSnapshot,
      contract.setupInstallments
    )})`;

    const clinicSummary = formattedClinicCnpj
      ? `${contract.clinicLegalNameSnapshot || "—"} (CNPJ ${formattedClinicCnpj})`
      : contract.clinicLegalNameSnapshot || "—";

    const summaryRows: Array<{ label: string; value: string; highlight?: "emerald" | "bold" }> = [
      {
        label: "Clínica Contratante",
        value: clinicSummary,
      },
      {
        label: "Endereço de Acesso Dedicado",
        value: contract.clinicSubdomainSnapshot || "—",
      },
      {
        label: "Plano Contratado",
        value: contract.planSnapshot,
        highlight: "bold",
      },
      {
        label: "Condição Especial (Abertura)",
        value: contract.isFounderSnapshot
          ? "Sim — Isenção de setup (Primeiras 5 Clínicas)"
          : "Não",
      },
      {
        label: "Valor da Mensalidade",
        value: `${formatBRL(contract.monthlyFeeSnapshot)}/mês`,
        highlight: "emerald",
      },
      {
        label: "Dia de Vencimento",
        value: `Todo dia ${String(contract.dueDaySnapshot).padStart(2, "0")} de cada mês`,
      },
      {
        label: "Taxa de Implantação (Setup)",
        value: setupSummary,
        highlight: "bold",
      },
      {
        label: "Prazo de Fidelidade",
        value: `${contract.fidelityMonths} meses (${formatDateBR(
          contract.startDate
        )} a ${formatDateBR(contract.endDate)})`,
      },
      {
        label: "Multa por Rescisão Antecipada",
        value: `${contract.penaltyPctSnapshot}% sobre as mensalidades restantes`,
      },
      {
        label: "Infraestrutura Alocada",
        value: `Ambiente Isolado — ${infraLabel}`,
      },
    ];

    // Preserva linhas extras do snapshot do Anexo I (ex.: médicos contratados, proposta, descontos, opcionais)
    const standardAnexoKeys = new Set([
      "clinica contratante",
      "endereco de acesso dedicado",
      "plano contratado",
      "condicao especial (abertura / primeiras 5)",
      "condicao especial (abertura)",
      "valor da mensalidade",
      "dia de vencimento",
      "taxa de implantacao (setup)",
      "prazo de fidelidade",
      "multa por rescisao antecipada",
      "infraestrutura alocada",
    ]);

    for (const rawBullet of lines.slice(1)) {
      const trimmedBullet = rawBullet.trim();
      if (!trimmedBullet.startsWith("•")) continue;
      const stripped = trimmedBullet.replace(/^•\s*/, "");
      const colonIdx = stripped.indexOf(":");
      if (colonIdx <= 0) continue;
      const rawLabel = stripped.slice(0, colonIdx).trim();
      const rawValue = stripped.slice(colonIdx + 1).trim();
      if (!rawLabel || !rawValue) continue;
      const normKey = rawLabel
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();
      if (!standardAnexoKeys.has(normKey)) {
        summaryRows.push({ label: rawLabel, value: rawValue });
      }
    }

    // Tabela estruturada em 2 colunas proporcionais: 38% rótulo / 62% valor
    const col1Width = Math.round(CONTENT_WIDTH * 0.38);
    const col2Width = CONTENT_WIDTH - col1Width;
    const padX = 11;
    const padY = 7.5;
    const lineH = 13;

    const drawTableHeader = () => {
      const headerH = 24;
      ensureSpace(headerH + 30);
      const bottomY = y - headerH;

      page.drawRectangle({
        x: MARGIN_X,
        y: bottomY,
        width: CONTENT_WIDTH,
        height: headerH,
        color: COLOR_BG_HEADER,
        borderColor: COLOR_BORDER,
        borderWidth: 0.6,
      });
      page.drawLine({
        start: { x: MARGIN_X, y: bottomY },
        end: { x: MARGIN_X + CONTENT_WIDTH, y: bottomY },
        thickness: 1.2,
        color: COLOR_EMERALD,
      });
      page.drawLine({
        start: { x: MARGIN_X + col1Width, y },
        end: { x: MARGIN_X + col1Width, y: bottomY },
        thickness: 0.6,
        color: COLOR_BORDER,
      });

      page.drawText(sanitizeWinAnsi("ITEM COMERCIAL"), {
        x: MARGIN_X + padX,
        y: y - 15,
        size: 7.8,
        font: fontBold,
        color: COLOR_SLATE_700,
      });
      page.drawText(sanitizeWinAnsi("CONDIÇÃO CONTRATADA"), {
        x: MARGIN_X + col1Width + padX,
        y: y - 15,
        size: 7.8,
        font: fontBold,
        color: COLOR_SLATE_700,
      });

      y = bottomY;
    };

    drawTableHeader();

    summaryRows.forEach((row, idx) => {
      const labelLines = wrapLines(row.label, fontBold, 8.8, col1Width - padX * 2);
      const valFont = row.highlight ? fontBold : fontRegular;
      const valColor =
        row.highlight === "emerald" ? COLOR_EMERALD_DARK : COLOR_SLATE_900;
      const valLines = wrapLines(row.value, valFont, 9.2, col2Width - padX * 2);

      const maxLineCount = Math.max(labelLines.length, valLines.length);
      const rowHeight = Math.max(25, maxLineCount * lineH + padY * 2);

      if (y - rowHeight < MARGIN_BOTTOM) {
        const next = addNewPage();
        page = next.page;
        y = next.y;
        drawTableHeader();
      }

      const rowBottom = y - rowHeight;

      page.drawRectangle({
        x: MARGIN_X,
        y: rowBottom,
        width: CONTENT_WIDTH,
        height: rowHeight,
        color: idx % 2 === 0 ? COLOR_WHITE : COLOR_BG_SOFT,
        borderColor: COLOR_BORDER,
        borderWidth: 0.55,
      });

      page.drawLine({
        start: { x: MARGIN_X + col1Width, y },
        end: { x: MARGIN_X + col1Width, y: rowBottom },
        thickness: 0.55,
        color: COLOR_BORDER,
      });

      const labelBlockH = labelLines.length * lineH;
      const labelStartY = y - (rowHeight - labelBlockH) / 2 - 9.2;
      labelLines.forEach((lLine, lIdx) => {
        page.drawText(lLine, {
          x: MARGIN_X + padX,
          y: labelStartY - lIdx * lineH,
          size: 8.8,
          font: fontBold,
          color: COLOR_SLATE_700,
        });
      });

      const valBlockH = valLines.length * lineH;
      const valStartY = y - (rowHeight - valBlockH) / 2 - 9.4;
      valLines.forEach((vLine, lIdx) => {
        page.drawText(vLine, {
          x: MARGIN_X + col1Width + padX,
          y: valStartY - lIdx * lineH,
          size: 9.2,
          font: valFont,
          color: valColor,
        });
      });

      y = rowBottom;
    });

    // Nota jurídica de vinculação do Anexo I
    y -= 16;
    const noteText =
      "Este Quadro Resumo Comercial integra o Contrato de Licenciamento de Uso de Software (SaaS) FRdoc 2.0 para todos os fins de direito, prevalecendo os valores, prazos e condições comerciais nele descritos.";
    const noteLines = wrapLines(noteText, fontRegular, 8.6, CONTENT_WIDTH - 24);
    const noteBoxH = noteLines.length * 12.5 + 14;
    ensureSpace(noteBoxH + 8);

    const noteBottom = y - noteBoxH;
    page.drawRectangle({
      x: MARGIN_X,
      y: noteBottom,
      width: CONTENT_WIDTH,
      height: noteBoxH,
      color: COLOR_BG_SOFT,
      borderColor: COLOR_BORDER,
      borderWidth: 0.55,
    });
    page.drawRectangle({
      x: MARGIN_X,
      y: noteBottom,
      width: 2.5,
      height: noteBoxH,
      color: COLOR_EMERALD,
    });

    noteLines.forEach((nl, idx) => {
      page.drawText(nl, {
        x: MARGIN_X + 12,
        y: y - 14 - idx * 12.5,
        size: 8.6,
        font: fontRegular,
        color: COLOR_SLATE_500,
      });
    });
    y = noteBottom - 8;
  };

  /**
   * Renderiza o Anexo II — Termo de Proteção de Dados Pessoais (DPA — LGPD)
   * exibindo o texto completo das cláusulas de proteção de dados.
   */
  const renderAnexoIISection = (lines: string[]) => {
    drawSectionTitle(
      "ANEXO II — LEI Nº 13.709/2018 (LGPD)",
      "TERMO DE PROTEÇÃO DE DADOS PESSOAIS (DPA — LGPD)",
      12.2
    );

    // Quadro introdutório de contexto do DPA
    const preamble =
      "O presente Termo de Proteção de Dados Pessoais (Data Processing Agreement — DPA) integra o Contrato Principal de Licenciamento SaaS FRdoc 2.0, estabelecendo as diretrizes de segurança, privacidade e conformidade com a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018) aplicáveis ao tratamento de dados pessoais e dados pessoais sensíveis de saúde.";
    const preLines = wrapLines(preamble, fontRegular, 8.5, CONTENT_WIDTH - 24);
    const preH = preLines.length * 12 + 12;
    ensureSpace(preH + 10);

    const preBottom = y - preH;
    page.drawRectangle({
      x: MARGIN_X,
      y: preBottom,
      width: CONTENT_WIDTH,
      height: preH,
      color: COLOR_EMERALD_BG,
      borderColor: COLOR_EMERALD_LINE,
      borderWidth: 0.6,
    });
    page.drawRectangle({
      x: MARGIN_X,
      y: preBottom,
      width: 2.8,
      height: preH,
      color: COLOR_EMERALD,
    });

    preLines.forEach((line, idx) => {
      page.drawText(line, {
        x: MARGIN_X + 12,
        y: y - 13 - idx * 12,
        size: 8.5,
        font: fontRegular,
        color: COLOR_SLATE_700,
      });
    });
    y = preBottom - 13;

    const rawBodyLines = lines
      .slice(1)
      .map((l) => l.trim())
      .filter(Boolean);
    const dpaClauses =
      rawBodyLines.length > 0 ? rawBodyLines : buildFallbackDpaClauses(infraLabel);

    dpaClauses.forEach((clauseLine, clauseIdx) => {
      const cleanLine = prepareDisplayText(clauseLine);
      const match = /^(\d+)\.\s+([^:]{2,80}):\s*(.+)$/.exec(cleanLine);

      if (match) {
        const clauseNum = match[1];
        const clauseHeading = match[2].trim();
        const clauseBody = match[3].trim();

        const headingLines = wrapLines(
          `${clauseNum}. ${clauseHeading}`,
          fontBold,
          9.2,
          CONTENT_WIDTH - 14
        );
        const bodyLines = wrapLines(
          clauseBody,
          fontRegular,
          8.8,
          CONTENT_WIDTH - 14
        );
        const headingBlockH = headingLines.length * 12.5;
        const neededH = headingBlockH + 4 + Math.min(bodyLines.length, 4) * 12.6 + 8;
        ensureSpace(neededH);

        // Barra lateral discreta no título de cada cláusula do DPA
        page.drawRectangle({
          x: MARGIN_X,
          y: y - headingBlockH + 2,
          width: 2.4,
          height: headingBlockH - 1.5,
          color: COLOR_EMERALD,
        });
        headingLines.forEach((hLine, hIdx) => {
          page.drawText(hLine, {
            x: MARGIN_X + 9,
            y: y - 8 - hIdx * 12.5,
            size: 9.2,
            font: fontBold,
            color: COLOR_SLATE_900,
          });
        });
        y -= headingBlockH + 7;

        for (const bLine of bodyLines) {
          ensureSpace(13);
          page.drawText(bLine, {
            x: MARGIN_X + 9,
            y,
            size: 8.8,
            font: fontRegular,
            color: COLOR_SLATE_700,
          });
          y -= 12.6;
        }

        if (clauseIdx < dpaClauses.length - 1) {
          y -= 4;
          page.drawLine({
            start: { x: MARGIN_X, y: y + 2 },
            end: { x: MARGIN_X + CONTENT_WIDTH, y: y + 2 },
            thickness: 0.4,
            color: COLOR_BORDER,
          });
          y -= 5;
        }
      } else {
        drawRichParagraph(cleanLine, {
          fontSize: 8.8,
          lineHeight: 12.6,
          gapAfter: 6,
        });
      }
    });
  };

  // Divide o snapshot pelas quebras de página (Principal / Anexo I / Anexo II)
  const sections = contract.contentSnapshot.split("=== PAGE_BREAK ===");

  sections.forEach((rawSection, sectionIdx) => {
    if (sectionIdx > 0) {
      const next = addNewPage();
      page = next.page;
      y = next.y;
    }

    const lines = rawSection.trim().split("\n");
    const firstLine = (lines[0] ?? "").trim();

    // Detecção estrita: "ANEXO I" NÃO pode capturar "ANEXO II"
    const isAnexoII = /^ANEXO\s+II(?:\s|$|[—–\-:])/i.test(firstLine);
    const isAnexoI = !isAnexoII && /^ANEXO\s+I(?:\s|$|[—–\-:])/i.test(firstLine);

    if (isAnexoI) {
      renderAnexoISection(lines);
      return;
    }

    if (isAnexoII) {
      renderAnexoIISection(lines);
      return;
    }

    // Contrato Principal (seção 0) ou eventual seção adicional textual
    const nonEmptyLines = lines.map((l) => l.trim());
    for (let i = 0; i < nonEmptyLines.length; i++) {
      const trimmed = nonEmptyLines[i];
      if (!trimmed) {
        y -= 4;
        continue;
      }

      if (trimmed.startsWith("CONTRATO DE LICENCIAMENTO")) {
        drawSectionTitle(
          "INSTRUMENTO PARTICULAR DE LICENCIAMENTO SAAS",
          trimmed,
          12
        );
        continue;
      }

      if (trimmed.startsWith("CONTRATADA:")) {
        drawPartyCard(
          "CONTRATADA",
          trimmed.replace(/^CONTRATADA:\s*/i, ""),
          COLOR_EMERALD
        );
        continue;
      }

      if (trimmed.startsWith("CONTRATANTE:")) {
        drawPartyCard(
          "CONTRATANTE",
          trimmed.replace(/^CONTRATANTE:\s*/i, ""),
          COLOR_SLATE_700
        );
        continue;
      }

      if (/^CL[ÁA]USULA\s+/i.test(trimmed)) {
        drawClauseBanner(trimmed);
        continue;
      }

      // Se estamos na frase final de encerramento da seção principal, mantém junto às assinaturas
      if (sectionIdx === 0 && trimmed.startsWith("E, por estarem justas")) {
        ensureSpace(160);
        y -= 4;
        drawRichParagraph(trimmed, {
          fontSize: 9.2,
          lineHeight: 14,
          gapAfter: 6,
          color: COLOR_SLATE_900,
        });
        continue;
      }

      drawRichParagraph(trimmed, {
        fontSize: 9.2,
        lineHeight: 14,
        gapAfter: 4.5,
      });
    }

    // No final do Contrato Principal, desenha bloco de assinaturas bem distribuído em duas colunas
    if (sectionIdx === 0) {
      const gutter = 32;
      const colW = (CONTENT_WIDTH - gutter) / 2;
      const hqName = prepareDisplayText(contract.hqLegalNameSnapshot || "FRdoc");
      const clinicName = prepareDisplayText(
        contract.clinicLegalNameSnapshot || "Clínica Contratante"
      );

      const hqNameLines = wrapLines(hqName, fontBold, 8.6, colW);
      const clinicNameLines = wrapLines(clinicName, fontBold, 8.6, colW);
      const maxNameLines = Math.max(hqNameLines.length, clinicNameLines.length);
      const signedNoteLines =
        contract.status === "SIGNED" && contract.signerName
          ? wrapLines(
              `Assinado eletronicamente por ${contract.signerName}`,
              fontRegular,
              7.6,
              colW
            )
          : [];

      const blockNeededH =
        34 + 14 + maxNameLines * 11.5 + 14 + signedNoteLines.length * 10 + 16;
      ensureSpace(blockNeededH);

      y -= 28;
      const leftX = MARGIN_X;
      const rightX = MARGIN_X + colW + gutter;

      // Linhas de assinatura
      page.drawLine({
        start: { x: leftX, y },
        end: { x: leftX + colW, y },
        thickness: 0.8,
        color: COLOR_SLATE_500,
      });
      page.drawLine({
        start: { x: rightX, y },
        end: { x: rightX + colW, y },
        thickness: 0.8,
        color: COLOR_SLATE_500,
      });

      // Coluna Esquerda: CONTRATADA
      page.drawText("CONTRATADA", {
        x: leftX,
        y: y - 13,
        size: 8.2,
        font: fontBold,
        color: COLOR_EMERALD_DARK,
      });
      hqNameLines.forEach((l, idx) => {
        page.drawText(l, {
          x: leftX,
          y: y - 25 - idx * 11.5,
          size: 8.6,
          font: fontBold,
          color: COLOR_SLATE_900,
        });
      });
      const hqCnpjY = y - 25 - hqNameLines.length * 11.5 - 2;
      page.drawText(
        sanitizeWinAnsi(`CNPJ: ${formattedHqCnpj || "—"}`),
        {
          x: leftX,
          y: hqCnpjY,
          size: 8,
          font: fontRegular,
          color: COLOR_SLATE_500,
        }
      );

      // Coluna Direita: CONTRATANTE
      page.drawText("CONTRATANTE", {
        x: rightX,
        y: y - 13,
        size: 8.2,
        font: fontBold,
        color: COLOR_SLATE_900,
      });
      clinicNameLines.forEach((l, idx) => {
        page.drawText(l, {
          x: rightX,
          y: y - 25 - idx * 11.5,
          size: 8.6,
          font: fontBold,
          color: COLOR_SLATE_900,
        });
      });
      const clinicCnpjY = y - 25 - clinicNameLines.length * 11.5 - 2;
      page.drawText(
        sanitizeWinAnsi(`CNPJ: ${formattedClinicCnpj || "—"}`),
        {
          x: rightX,
          y: clinicCnpjY,
          size: 8,
          font: fontRegular,
          color: COLOR_SLATE_500,
        }
      );

      signedNoteLines.forEach((l, idx) => {
        page.drawText(l, {
          x: rightX,
          y: clinicCnpjY - 12 - idx * 10,
          size: 7.6,
          font: fontRegular,
          color: COLOR_EMERALD,
        });
      });

      y = Math.min(hqCnpjY, clinicCnpjY - signedNoteLines.length * 10) - 20;
    }
  });

  // Página Final: Certificado de Assinatura Eletrônica (Lei nº 14.063/2020) quando ASSINADO
  if (contract.status === "SIGNED" && contract.signedAt) {
    const certPageSetup = addNewPage();
    page = certPageSetup.page;
    y = certPageSetup.y;

    // Banner Verde Esmeralda Sóbrio
    const bannerH = 50;
    page.drawRectangle({
      x: MARGIN_X,
      y: y - bannerH,
      width: CONTENT_WIDTH,
      height: bannerH,
      color: COLOR_EMERALD_BG,
      borderColor: COLOR_EMERALD,
      borderWidth: 0.9,
    });
    page.drawRectangle({
      x: MARGIN_X,
      y: y - bannerH,
      width: 3.5,
      height: bannerH,
      color: COLOR_EMERALD,
    });

    page.drawText(
      sanitizeWinAnsi("CERTIFICADO DE ASSINATURA ELETRÔNICA (LEI Nº 14.063/2020)"),
      {
        x: MARGIN_X + 14,
        y: y - 20,
        size: 10.8,
        font: fontBold,
        color: COLOR_EMERALD_DARK,
      }
    );
    page.drawText(
      sanitizeWinAnsi(
        "Documento assinado eletronicamente com validade jurídica nos termos da MP nº 2.200-2/2001 e Lei nº 14.063/2020."
      ),
      {
        x: MARGIN_X + 14,
        y: y - 36,
        size: 8.3,
        font: fontRegular,
        color: COLOR_SLATE_700,
      }
    );

    y -= bannerH + 18;

    const auditItems: Array<[string, string, boolean?]> = [
      ["Código de Referência", refCode, true],
      ["Token de Verificação", contract.token, true],
      [
        "Contratada",
        `${contract.hqLegalNameSnapshot || "—"} (CNPJ ${formattedHqCnpj || "—"})`,
      ],
      [
        "Contratante",
        `${contract.clinicLegalNameSnapshot || "—"} (CNPJ ${formattedClinicCnpj || "—"})`,
      ],
      ["Signatário (Representante)", contract.signerName || "—"],
      ["CPF do Signatário", formattedSignerCpf || "—"],
      [
        "Data e Hora da Assinatura",
        `${formatDateTimeSignBR(contract.signedAt)} (Horário Oficial de Brasília)`,
      ],
      [
        "Registro UTC (ISO 8601)",
        (typeof contract.signedAt === "string"
          ? new Date(contract.signedAt)
          : contract.signedAt
        ).toISOString(),
        true,
      ],
      ["Endereço IP de Origem", contract.signerIp || "—", true],
      ["Navegador / Dispositivo", contract.signerUserAgent || "—"],
    ];

    const auditCol1W = Math.round(CONTENT_WIDTH * 0.34);
    const auditCol2W = CONTENT_WIDTH - auditCol1W;

    auditItems.forEach(([k, val, isMono], idx) => {
      const valueFont = isMono ? fontMono : fontRegular;
      const valueSize = isMono ? 8.4 : 9;
      const wrappedKey = wrapLines(k, fontBold, 8.6, auditCol1W - 14);
      const wrappedVal = wrapLines(val, valueFont, valueSize, auditCol2W - 14);
      const itemH = Math.max(
        22,
        Math.max(wrappedKey.length, wrappedVal.length) * 12.5 + 10
      );
      ensureSpace(itemH + 6);

      const bottomY = y - itemH;
      if (idx % 2 === 1) {
        page.drawRectangle({
          x: MARGIN_X,
          y: bottomY,
          width: CONTENT_WIDTH,
          height: itemH,
          color: COLOR_BG_SOFT,
        });
      }

      page.drawLine({
        start: { x: MARGIN_X, y: bottomY },
        end: { x: A4_WIDTH - MARGIN_X, y: bottomY },
        thickness: 0.5,
        color: COLOR_BORDER,
      });

      wrappedKey.forEach((line, lIdx) => {
        page.drawText(line, {
          x: MARGIN_X + 6,
          y: y - 14 - lIdx * 12.5,
          size: 8.6,
          font: fontBold,
          color: COLOR_SLATE_700,
        });
      });

      wrappedVal.forEach((line, lIdx) => {
        page.drawText(line, {
          x: MARGIN_X + auditCol1W + 6,
          y: y - 14 - lIdx * 12.5,
          size: valueSize,
          font: valueFont,
          color: COLOR_SLATE_900,
        });
      });

      y = bottomY;
    });

    // Bloco do Hash SHA-256
    y -= 16;
    ensureSpace(190);
    const hashBoxH = 48;
    page.drawRectangle({
      x: MARGIN_X,
      y: y - hashBoxH,
      width: CONTENT_WIDTH,
      height: hashBoxH,
      color: COLOR_BG_SOFT,
      borderColor: COLOR_BORDER,
      borderWidth: 0.75,
    });
    page.drawText(
      sanitizeWinAnsi("HASH CRIPTOGRÁFICO SHA-256 DO CONTEÚDO CONGELADO:"),
      {
        x: MARGIN_X + 12,
        y: y - 17,
        size: 7.8,
        font: fontBold,
        color: COLOR_SLATE_500,
      }
    );
    page.drawText(sanitizeWinAnsi(contract.documentHash), {
      x: MARGIN_X + 12,
      y: y - 33,
      size: 8.6,
      font: fontMono,
      color: COLOR_SLATE_900,
    });

    y -= hashBoxH + 20;

    // Rubrica / Assinatura Manuscrita em Canvas (se presente)
    page.drawText(
      sanitizeWinAnsi("REGISTRO GRÁFICO DA ASSINATURA / ACEITE EXPRESSO:"),
      {
        x: MARGIN_X,
        y,
        size: 8.4,
        font: fontBold,
        color: COLOR_SLATE_700,
      }
    );
    y -= 10;

    const sigBoxW = 290;
    const sigBoxH = 96;
    page.drawRectangle({
      x: MARGIN_X,
      y: y - sigBoxH,
      width: sigBoxW,
      height: sigBoxH,
      color: COLOR_WHITE,
      borderColor: COLOR_BORDER,
      borderWidth: 0.8,
    });

    if (
      contract.signatureDataUrl &&
      contract.signatureDataUrl.startsWith("data:image/png;base64,")
    ) {
      try {
        const base64 = contract.signatureDataUrl.replace(
          /^data:image\/png;base64,/,
          ""
        );
        const pngBytes = Buffer.from(base64, "base64");
        const pngImage = await pdfDoc.embedPng(pngBytes);
        const dims = pngImage.scaleToFit(sigBoxW - 24, sigBoxH - 18);
        page.drawImage(pngImage, {
          x: MARGIN_X + (sigBoxW - dims.width) / 2,
          y: y - sigBoxH + (sigBoxH - dims.height) / 2,
          width: dims.width,
          height: dims.height,
        });
      } catch {
        page.drawText(
          sanitizeWinAnsi("Aceite eletrônico validado via token criptográfico."),
          {
            x: MARGIN_X + 16,
            y: y - 52,
            size: 8.5,
            font: fontRegular,
            color: COLOR_SLATE_500,
          }
        );
      }
    } else {
      page.drawText(
        sanitizeWinAnsi("Aceite eletrônico expresso registrado com sucesso."),
        {
          x: MARGIN_X + 16,
          y: y - 52,
          size: 9,
          font: fontBold,
          color: COLOR_EMERALD_DARK,
        }
      );
    }

    page.drawText(
      prepareDisplayText(
        `${contract.signerName || ""} — CPF ${formattedSignerCpf || "—"}`
      ),
      {
        x: MARGIN_X,
        y: y - sigBoxH - 14,
        size: 8.5,
        font: fontBold,
        color: COLOR_SLATE_900,
      }
    );
  }

  // Numeração de páginas e rodapé de integridade em TODAS as páginas
  const pages = pdfDoc.getPages();
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.drawLine({
      start: { x: MARGIN_X, y: 38 },
      end: { x: A4_WIDTH - MARGIN_X, y: 38 },
      thickness: 0.6,
      color: COLOR_BORDER,
    });

    const hashShort = sanitizeWinAnsi(
      `SHA-256: ${contract.documentHash.slice(0, 28)}...`
    );
    p.drawText(hashShort, {
      x: MARGIN_X,
      y: 24,
      size: 7.5,
      font: fontMono,
      color: COLOR_SLATE_500,
    });

    const pageLabel = sanitizeWinAnsi(`Página ${idx + 1} de ${totalPages}`);
    p.drawText(pageLabel, {
      x: A4_WIDTH - MARGIN_X - fontRegular.widthOfTextAtSize(pageLabel, 8),
      y: 24,
      size: 8,
      font: fontRegular,
      color: COLOR_SLATE_500,
    });
  });

  return pdfDoc.save();
}
