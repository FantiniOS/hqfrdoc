import fs from "node:fs";
import path from "node:path";
import type { PropostaFaixa, PropostaStatus } from "@prisma/client";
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
  calcularPropostaFRdoc,
  computeValidadeDate,
  CONDICAO_ABERTURA_META,
  ESCOPO_INCLUSO_TODOS_PLANOS,
  FRDOC_PLUS_META,
  GARANTIA_COMERCIAL_15_DIAS,
  inferModalidadeCobranca,
  isLegacyFundadoraDescontoParcial,
  normalizeServicosOpcionais,
  resolvePlanoComercial,
  SERVICOS_OPCIONAIS_CATALOGO,
  TABELA_PLANOS_OFICIAL,
  type PropostaCalculoResultado,
  type ServicoOpcionalItem,
} from "@/lib/proposta-pricing";

export interface PdfPropostaRecord {
  id: string;
  numero: string;
  clinicaNome: string;
  clinicaCnpj: string | null;
  responsavelNome: string;
  responsavelCargo: string | null;
  responsavelEmail: string | null;
  responsavelWhatsapp: string | null;
  dataEmissao: Date | string;
  validadeDias: number;
  status: PropostaStatus;
  faixa: PropostaFaixa;
  quantidadeMedicos: number;
  clinicaFundadora: boolean;
  setupTabela: number;
  setupFinal: number;
  mensalidadeBase: number;
  mensalidadeFinal: number;
  frdocPlusEnabled?: boolean;
  frdocPlusMonthlyCents?: number;
  frdocPlusSetupCents?: number;
  formaPagamentoSetup: string;
  diaVencimento: number;
  servicosOpcionais: unknown;
  observacoesComerciais: string | null;
}

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 44;
const MARGIN_TOP = 64;
const MARGIN_BOTTOM = 54;
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2;

// Paleta Executiva FRdoc
const C_NAVY = rgb(0.059, 0.09, 0.165); // #0F172A
const C_SLATE_700 = rgb(0.204, 0.255, 0.333); // #334155
const C_SLATE_500 = rgb(0.392, 0.455, 0.545); // #64748B
const C_BORDER = rgb(0.886, 0.91, 0.941); // #E2E8F0
const C_BG_SOFT = rgb(0.973, 0.98, 0.988); // #F8FAFC
const C_WHITE = rgb(1, 1, 1);

const C_EMERALD = rgb(0.02, 0.588, 0.412); // #059669
const C_EMERALD_DARK = rgb(0.024, 0.373, 0.275); // #065F46
const C_EMERALD_BG = rgb(0.925, 0.992, 0.961); // #ECFDF5
const C_EMERALD_BORDER = rgb(0.655, 0.953, 0.816); // #A7F3D0

const C_CYAN = rgb(0.031, 0.569, 0.698); // #0891B2
const C_CYAN_BG = rgb(0.925, 0.996, 1.0); // #ECFEFF
const C_INDIGO = rgb(0.31, 0.275, 0.898); // #4F46E5
const C_INDIGO_BG = rgb(0.933, 0.949, 1.0); // #EEF2FF
const C_AMBER = rgb(0.706, 0.325, 0.035); // #B45309
const C_AMBER_BG = rgb(1.0, 0.984, 0.922); // #FFFBEB

/**
 * Sanitiza strings para WinAnsi seguro com StandardFonts do pdf-lib,
 * preservando integralmente acentuação pt-BR e pontuação executiva.
 */
function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ")
    .replace(/\u2192/g, "->")
    .replace(/\u2713|\u2714/g, "OK")
    .replace(/[^\x20-\x7E\xA0-\xFF•—–]/g, "");
}

function wrapLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const clean = sanitizeWinAnsi(text.trim());
  if (!clean) return [];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
        let chunk = "";
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function generatePropostaPdfBytes(
  proposta: PdfPropostaRecord,
  precomputedCalc?: PropostaCalculoResultado
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(
    sanitizeWinAnsi(`Proposta Comercial FRdoc - ${proposta.clinicaNome}`)
  );
  pdfDoc.setAuthor("Carlos Henrique Fantini — FRdoc");
  pdfDoc.setSubject(
    sanitizeWinAnsi(`Proposta Comercial ${proposta.numero} — FRdoc`)
  );
  pdfDoc.setProducer("FRdoc HQ Commercial Proposal Engine");
  pdfDoc.setCreator("FRdoc HQ");

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontOblique = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  // Carrega a logo oficial FRdoc (PNG transparente) de forma segura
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

  const opcionaisSelecionados: ServicoOpcionalItem[] =
    normalizeServicosOpcionais(proposta.servicosOpcionais);
  const opcionaisMap = new Map(opcionaisSelecionados.map((o) => [o.id, o]));

  const modalidade = inferModalidadeCobranca(proposta.formaPagamentoSetup);
  const plano = resolvePlanoComercial(
    proposta.quantidadeMedicos,
    proposta.faixa
  );
  const isEnterprise = plano.codigo === "ENTERPRISE";

  const frdocPlusEnabled = Boolean(
    precomputedCalc?.frdocPlusEnabled ?? proposta.frdocPlusEnabled
  );
  const frdocPlusMonthlyCents = frdocPlusEnabled
    ? Math.max(
        0,
        Math.round(
          precomputedCalc?.frdocPlusMonthlyCents ??
            proposta.frdocPlusMonthlyCents ??
            0
        )
      )
    : 0;
  const frdocPlusSetupCents = frdocPlusEnabled
    ? Math.max(
        0,
        Math.round(
          precomputedCalc?.frdocPlusSetupCents ??
            proposta.frdocPlusSetupCents ??
            0
        )
      )
    : 0;
  const baseSetupFinalCents =
    precomputedCalc?.setupPlanoFinalCents ??
    Math.max(0, proposta.setupFinal - frdocPlusSetupCents);
  const baseMensalidadeFinalCents =
    precomputedCalc?.mensalidadePlanoFinalCents ??
    Math.max(0, proposta.mensalidadeFinal - frdocPlusMonthlyCents);

  const calc =
    precomputedCalc ??
    calcularPropostaFRdoc({
      quantidadeMedicos: proposta.quantidadeMedicos,
      modalidade,
      clinicaFundadora: proposta.clinicaFundadora,
      setupFinalOverrideCents: baseSetupFinalCents,
      mensalidadeFinalOverrideCents: baseMensalidadeFinalCents,
      frdocPlusEnabled,
      frdocPlusMonthlyCents,
      frdocPlusSetupCents,
      servicosOpcionais: opcionaisSelecionados,
    });

  const setupFinalTotalCents = calc.setupFinalCents;
  const mensalidadeFinalTotalCents = calc.mensalidadeFinalCents;

  const isLegacyParcial = isLegacyFundadoraDescontoParcial(
    proposta.clinicaFundadora,
    proposta.setupTabela,
    baseSetupFinalCents
  );
  const isCondicaoAbertura =
    modalidade === "MENSAL" &&
    proposta.clinicaFundadora &&
    baseSetupFinalCents === 0;
  const isSetupAnualIsento =
    modalidade === "ANUAL" && baseSetupFinalCents === 0;

  const setupTabelaRef =
    proposta.setupTabela > 0 ? proposta.setupTabela : plano.setupCents;
  const setupSobConsulta =
    isEnterprise &&
    !isSetupAnualIsento &&
    !isCondicaoAbertura &&
    setupFinalTotalCents === 0;
  const mensalidadeSobConsulta =
    isEnterprise && mensalidadeFinalTotalCents === 0;
  const valorAnualFinalCents = mensalidadeFinalTotalCents * 12;
  const setupParcela3xCents = Math.round(setupFinalTotalCents / 3);

  const validadeDate = computeValidadeDate(
    proposta.dataEmissao,
    proposta.validadeDias
  );
  const validadeText = `${proposta.validadeDias} dias corridos — até ${formatDateBR(validadeDate)}`;
  const medicosTexto =
    proposta.quantidadeMedicos === 1
      ? "1 médico ativo"
      : `${proposta.quantidadeMedicos} médicos ativos`;

  let page: PDFPage = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  let y = A4_HEIGHT;

  const addPage = (): void => {
    page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);

    // Faixa fina esmeralda no topo da página
    page.drawRectangle({
      x: 0,
      y: A4_HEIGHT - 3,
      width: A4_WIDTH,
      height: 3,
      color: C_EMERALD,
    });

    if (logoImage) {
      const hdrLogoH = 14;
      const hdrLogoW = (logoImage.width / logoImage.height) * hdrLogoH;
      page.drawImage(logoImage, {
        x: MARGIN_X,
        y: A4_HEIGHT - 37.5,
        width: hdrLogoW,
        height: hdrLogoH,
        opacity: 0.94,
      });
      page.drawText("  |  Proposta Comercial Executiva", {
        x: MARGIN_X + hdrLogoW + 2,
        y: A4_HEIGHT - 33.5,
        size: 8.3,
        font: fontRegular,
        color: C_SLATE_500,
      });
    } else {
      page.drawText("FRdoc", {
        x: MARGIN_X,
        y: A4_HEIGHT - 34,
        size: 9.5,
        font: fontBold,
        color: C_EMERALD,
      });
      const brandW = fontBold.widthOfTextAtSize("FRdoc", 9.5);
      page.drawText("  |  Proposta Comercial Executiva", {
        x: MARGIN_X + brandW,
        y: A4_HEIGHT - 34,
        size: 8.5,
        font: fontRegular,
        color: C_SLATE_500,
      });
    }

    const rightText = sanitizeWinAnsi(
      `${proposta.numero}  •  ${proposta.clinicaNome}`
    ).slice(0, 56);
    const rightW = fontRegular.widthOfTextAtSize(rightText, 8);
    page.drawText(rightText, {
      x: A4_WIDTH - MARGIN_X - rightW,
      y: A4_HEIGHT - 34,
      size: 8,
      font: fontRegular,
      color: C_SLATE_500,
    });

    page.drawLine({
      start: { x: MARGIN_X, y: A4_HEIGHT - 44 },
      end: { x: A4_WIDTH - MARGIN_X, y: A4_HEIGHT - 44 },
      thickness: 0.7,
      color: C_BORDER,
    });

    y = A4_HEIGHT - MARGIN_TOP;
  };

  const ensureSpace = (needed: number) => {
    if (y - needed < MARGIN_BOTTOM) {
      addPage();
    }
  };

  const drawSectionHeading = (num: string, title: string, subtitle?: string) => {
    const needed = subtitle ? 58 : 44;
    ensureSpace(needed);
    y -= 6;

    const pillW = 22;
    const pillH = 16;
    page.drawRectangle({
      x: MARGIN_X,
      y: y - 12,
      width: pillW,
      height: pillH,
      color: C_NAVY,
    });
    const numTxt = sanitizeWinAnsi(num);
    const numW = fontBold.widthOfTextAtSize(numTxt, 8.5);
    page.drawText(numTxt, {
      x: MARGIN_X + (pillW - numW) / 2,
      y: y - 7.5,
      size: 8.5,
      font: fontBold,
      color: C_WHITE,
    });

    page.drawText(sanitizeWinAnsi(title), {
      x: MARGIN_X + pillW + 8,
      y: y - 8,
      size: 12,
      font: fontBold,
      color: C_NAVY,
    });

    page.drawLine({
      start: { x: MARGIN_X, y: y - 18 },
      end: { x: MARGIN_X + 46, y: y - 18 },
      thickness: 1.6,
      color: C_EMERALD,
    });
    page.drawLine({
      start: { x: MARGIN_X + 46, y: y - 18 },
      end: { x: A4_WIDTH - MARGIN_X, y: y - 18 },
      thickness: 0.6,
      color: C_BORDER,
    });

    y -= 28;

    if (subtitle) {
      const subLines = wrapLines(subtitle, fontOblique, 8.5, CONTENT_WIDTH);
      for (const sl of subLines) {
        page.drawText(sl, {
          x: MARGIN_X,
          y,
          size: 8.5,
          font: fontOblique,
          color: C_SLATE_500,
        });
        y -= 12;
      }
      y -= 3;
    }
  };

  const drawParagraph = (
    text: string,
    opts?: {
      size?: number;
      color?: RGB;
      font?: PDFFont;
      leading?: number;
      spaceAfter?: number;
    }
  ) => {
    const size = opts?.size ?? 9;
    const color = opts?.color ?? C_SLATE_700;
    const font = opts?.font ?? fontRegular;
    const leading = opts?.leading ?? 13.2;
    const spaceAfter = opts?.spaceAfter ?? 5;

    const lines = wrapLines(text, font, size, CONTENT_WIDTH);
    ensureSpace(lines.length * leading + spaceAfter);
    for (const line of lines) {
      page.drawText(line, { x: MARGIN_X, y, size, font, color });
      y -= leading;
    }
    y -= spaceAfter;
  };

  // =========================================================================
  // PÁGINA 1 — CAPA / CABEÇALHO EXECUTIVO + QUADRO DE IDENTIFICAÇÃO DO PROJETO
  // =========================================================================
  const brandBarH = 40;
  page.drawRectangle({
    x: 0,
    y: A4_HEIGHT - brandBarH,
    width: A4_WIDTH,
    height: brandBarH,
    color: C_WHITE,
  });
  page.drawRectangle({
    x: 0,
    y: A4_HEIGHT - 3.5,
    width: A4_WIDTH,
    height: 3.5,
    color: C_EMERALD,
  });

  if (logoImage) {
    const coverLogoH = 21;
    const coverLogoW = (logoImage.width / logoImage.height) * coverLogoH;
    page.drawImage(logoImage, {
      x: MARGIN_X,
      y: A4_HEIGHT - brandBarH + 7.75,
      width: coverLogoW,
      height: coverLogoH,
      opacity: 0.96,
    });
  } else {
    page.drawText("FRdoc", {
      x: MARGIN_X,
      y: A4_HEIGHT - 26,
      size: 13,
      font: fontBold,
      color: C_NAVY,
    });
  }

  const numBanner = sanitizeWinAnsi(proposta.numero);
  const numBannerW = fontBold.widthOfTextAtSize(numBanner, 9.2);
  page.drawRectangle({
    x: A4_WIDTH - MARGIN_X - numBannerW - 18,
    y: A4_HEIGHT - 31,
    width: numBannerW + 18,
    height: 19,
    color: C_BG_SOFT,
    borderColor: C_BORDER,
    borderWidth: 0.8,
  });
  page.drawText(numBanner, {
    x: A4_WIDTH - MARGIN_X - numBannerW - 9,
    y: A4_HEIGHT - 24.5,
    size: 9.2,
    font: fontBold,
    color: C_NAVY,
  });

  const badgeText = "PROPOSTA COMERCIAL OFICIAL";
  const badgeLabelW = fontBold.widthOfTextAtSize(badgeText, 7.5);
  page.drawText(badgeText, {
    x: A4_WIDTH - MARGIN_X - numBannerW - 28 - badgeLabelW,
    y: A4_HEIGHT - 24,
    size: 7.5,
    font: fontBold,
    color: C_EMERALD,
  });

  // Hero Banner Azul-Marinho Escuro (#0F172A)
  const heroHeight = 96;
  const heroTop = A4_HEIGHT - brandBarH;
  page.drawRectangle({
    x: 0,
    y: heroTop - heroHeight,
    width: A4_WIDTH,
    height: heroHeight,
    color: C_NAVY,
  });
  page.drawRectangle({
    x: A4_WIDTH - 5,
    y: heroTop - heroHeight,
    width: 5,
    height: heroHeight,
    color: C_CYAN,
  });

  page.drawText("PROPOSTA COMERCIAL — FRdoc", {
    x: MARGIN_X,
    y: heroTop - 34,
    size: 19.5,
    font: fontBold,
    color: C_WHITE,
  });

  page.drawText(
    sanitizeWinAnsi(
      "Ambiente Próprio (<clinica>.frdoc.com.br) + PWA Instalável do Paciente + Backup Diário Criptografado"
    ),
    {
      x: MARGIN_X,
      y: heroTop - 54,
      size: 9.1,
      font: fontRegular,
      color: rgb(0.796, 0.835, 0.882),
    }
  );

  page.drawText(
    sanitizeWinAnsi(
      `Preparada exclusivamente para ${proposta.clinicaNome}  •  Emissão: ${formatDateBR(proposta.dataEmissao)}`
    ),
    {
      x: MARGIN_X,
      y: heroTop - 75,
      size: 8.7,
      font: fontBold,
      color: rgb(0.431, 0.906, 0.718),
    }
  );

  y = heroTop - heroHeight - 16;

  // QUADRO DE IDENTIFICAÇÃO DO PROJETO
  const responsavelLinha = proposta.responsavelCargo?.trim()
    ? `${proposta.responsavelNome} — ${proposta.responsavelCargo.trim()}`
    : proposta.responsavelNome;

  const clinicaLinha = proposta.clinicaCnpj?.trim()
    ? `${proposta.clinicaNome}  |  CNPJ: ${proposta.clinicaCnpj.trim()}`
    : proposta.clinicaNome;

  const contatoClienteParts: string[] = [];
  if (proposta.responsavelEmail?.trim()) {
    contatoClienteParts.push(proposta.responsavelEmail.trim());
  }
  if (proposta.responsavelWhatsapp?.trim()) {
    contatoClienteParts.push(`WhatsApp: ${proposta.responsavelWhatsapp.trim()}`);
  }

  const idRows: Array<[string, string]> = [
    ["Número da Proposta", proposta.numero],
    ["Clínica Contratante", clinicaLinha],
    [
      "Responsável / Diretoria",
      contatoClienteParts.length > 0
        ? `${responsavelLinha} (${contatoClienteParts.join(" · ")})`
        : responsavelLinha,
    ],
    ["Data de Emissão", formatDateBR(proposta.dataEmissao)],
    ["Validade da Proposta", validadeText],
    ["Apresentado por", "Carlos Henrique Fantini — Diretor de Produto | FRdoc"],
    ["Contato Comercial", "contato@frdoc.com.br  |  frdoc.com.br"],
  ];

  const idHeaderH = 22;
  page.drawRectangle({
    x: MARGIN_X,
    y: y - idHeaderH,
    width: CONTENT_WIDTH,
    height: idHeaderH,
    color: C_BG_SOFT,
    borderColor: C_BORDER,
    borderWidth: 0.8,
  });
  page.drawRectangle({
    x: MARGIN_X,
    y: y - idHeaderH,
    width: 3.5,
    height: idHeaderH,
    color: C_EMERALD,
  });
  page.drawText("QUADRO DE IDENTIFICAÇÃO DO PROJETO", {
    x: MARGIN_X + 12,
    y: y - 14.5,
    size: 8.5,
    font: fontBold,
    color: C_NAVY,
  });
  y -= idHeaderH;

  const idCol1 = 152;
  const idCol2 = CONTENT_WIDTH - idCol1;

  idRows.forEach(([label, value], idx) => {
    const wrappedVal = wrapLines(value, fontRegular, 8.8, idCol2 - 18);
    const rowH = Math.max(20, wrappedVal.length * 11.5 + 9);

    if (idx % 2 === 1) {
      page.drawRectangle({
        x: MARGIN_X,
        y: y - rowH,
        width: CONTENT_WIDTH,
        height: rowH,
        color: C_BG_SOFT,
      });
    }
    page.drawRectangle({
      x: MARGIN_X,
      y: y - rowH,
      width: CONTENT_WIDTH,
      height: rowH,
      borderColor: C_BORDER,
      borderWidth: 0.6,
    });
    page.drawLine({
      start: { x: MARGIN_X + idCol1, y },
      end: { x: MARGIN_X + idCol1, y: y - rowH },
      thickness: 0.6,
      color: C_BORDER,
    });

    page.drawText(sanitizeWinAnsi(label), {
      x: MARGIN_X + 10,
      y: y - 13,
      size: 8.3,
      font: fontBold,
      color: C_SLATE_700,
    });

    wrappedVal.forEach((line, lIdx) => {
      page.drawText(line, {
        x: MARGIN_X + idCol1 + 10,
        y: y - 13 - lIdx * 11.5,
        size: 8.8,
        font: idx === 0 || idx === 1 ? fontBold : fontRegular,
        color: C_NAVY,
      });
    });

    y -= rowH;
  });

  y -= 14;

  // Strip de 4 KPIs Executivos da Proposta
  const kpiGap = 8;
  const kpiW = (CONTENT_WIDTH - kpiGap * 3) / 4;
  const kpiH = 56;

  const setupKpiValue = setupSobConsulta
    ? "Sob consulta"
    : setupFinalTotalCents === 0
      ? "R$ 0,00 (Isento)"
      : formatBRL(setupFinalTotalCents);

  const setupKpiSub =
    frdocPlusEnabled && frdocPlusSetupCents > 0 && baseSetupFinalCents === 0
      ? `Base isento + Plus ${formatBRL(frdocPlusSetupCents)}`
      : frdocPlusEnabled && frdocPlusSetupCents > 0 && baseSetupFinalCents > 0
        ? "Base + FRdoc Plus (até 3x)"
        : isSetupAnualIsento
          ? "Plano Anual (12 meses)"
          : isCondicaoAbertura
            ? "Abertura · Primeiras 5"
            : isLegacyParcial
              ? `Cond. especial (${proposta.formaPagamentoSetup})`
              : setupSobConsulta
                ? "Escopo personalizado"
                : `Parcelável em até 3x`;

  const mensalKpiValue = mensalidadeSobConsulta
    ? "Sob consulta"
    : `${formatBRL(mensalidadeFinalTotalCents)}/mês`;

  const mensalKpiSub = mensalidadeSobConsulta
    ? "Proposta sob medida"
    : modalidade === "ANUAL"
      ? `Anual: ${formatBRL(valorAnualFinalCents)} (12x)`
      : `Mensal · Venc. dia ${String(proposta.diaVencimento).padStart(2, "0")}`;

  const quartoKpiLabel = mensalidadeSobConsulta
    ? "GARANTIA COMERCIAL"
    : "MÉDIA POR MÉDICO";
  const quartoKpiValue = mensalidadeSobConsulta
    ? "15 dias (100%)"
    : `${formatBRL(calc.valorMedioPorMedicoCents)}/mês`;
  const quartoKpiSub = mensalidadeSobConsulta
    ? "Reembolso integral se não adaptar"
    : "Garantia 15 dias · 0 taxa/paciente";

  const kpiCards: Array<{
    label: string;
    value: string;
    sub: string;
    accent: RGB;
    bg: RGB;
  }> = [
    {
      label: "PLANO SELECIONADO",
      value: `Plano ${plano.nome}`,
      sub: frdocPlusEnabled
        ? `${medicosTexto} · + FRdoc Plus`
        : `${medicosTexto} · ${modalidade === "ANUAL" ? "Anual" : "Mensal"}`,
      accent: C_NAVY,
      bg: C_BG_SOFT,
    },
    {
      label: "IMPLANTAÇÃO (SETUP)",
      value: setupKpiValue,
      sub: setupKpiSub,
      accent: C_EMERALD,
      bg: C_EMERALD_BG,
    },
    {
      label:
        modalidade === "ANUAL"
          ? "PLANO ANUAL (12 MESES)"
          : frdocPlusEnabled
            ? "MENSALIDADE CONSOLIDADA"
            : "MENSALIDADE (CHEIA)",
      value: mensalKpiValue,
      sub: mensalKpiSub,
      accent: C_CYAN,
      bg: C_CYAN_BG,
    },
    {
      label: quartoKpiLabel,
      value: quartoKpiValue,
      sub: quartoKpiSub,
      accent: C_INDIGO,
      bg: C_INDIGO_BG,
    },
  ];

  kpiCards.forEach((card, i) => {
    const cx = MARGIN_X + i * (kpiW + kpiGap);
    page.drawRectangle({
      x: cx,
      y: y - kpiH,
      width: kpiW,
      height: kpiH,
      color: card.bg,
      borderColor: C_BORDER,
      borderWidth: 0.7,
    });
    page.drawRectangle({
      x: cx,
      y: y - 3,
      width: kpiW,
      height: 3,
      color: card.accent,
    });
    page.drawText(sanitizeWinAnsi(card.label), {
      x: cx + 8,
      y: y - 14,
      size: 6.6,
      font: fontBold,
      color: C_SLATE_500,
    });
    page.drawText(sanitizeWinAnsi(card.value), {
      x: cx + 8,
      y: y - 31,
      size: 10.4,
      font: fontBold,
      color: C_NAVY,
    });
    const subTrunc = sanitizeWinAnsi(card.sub).slice(0, 32);
    page.drawText(subTrunc, {
      x: cx + 8,
      y: y - 46,
      size: 6.7,
      font: fontRegular,
      color: C_SLATE_700,
    });
  });

  y -= kpiH + 16;

  // =========================================================================
  // SEÇÃO 1 — VISÃO EXECUTIVA: POR QUE O FRdoc É DIFERENTE + 4 PILARES
  // =========================================================================
  drawSectionHeading(
    "01",
    "Visão Executiva: Por Que o FRdoc É Diferente",
    "Do prontuário passivo para um ecossistema clínico ativo de retenção, segurança jurídica e experiência premium."
  );

  drawParagraph(
    "A maioria das clínicas opera com sistemas genéricos em servidores compartilhados, onde o prontuário funciona apenas como arquivo estático e o paciente desaparece entre uma consulta e outra. O FRdoc foi desenhado para inverter essa lógica: entregamos um ambiente próprio exclusivo (<clinica>.frdoc.com.br) com infraestrutura isolada, conectado em tempo real ao PWA instalável do paciente compatível com Android e iPhone — com acesso direto usando CPF e data de nascimento, backup diário criptografado, suporte técnico e zero taxas extras por paciente."
  );

  const pilares: Array<{ title: string; desc: string; accent: RGB }> = [
    {
      title: "1. Ambiente Próprio & Soberania de Dados (LGPD / CFM)",
      desc: "Endereço dedicado (<clinica>.frdoc.com.br), banco de dados isolado por clínica (Single-Tenant), backup diário criptografado e trilha de auditoria imutável.",
      accent: C_NAVY,
    },
    {
      title: "2. Experiência Premium com PWA Instalável",
      desc: "Aplicativo Web Instalável (PWA) compatível com Android e iPhone: acesso direto com CPF e data de nascimento e ícone da clínica fixado na tela inicial.",
      accent: C_EMERALD,
    },
    {
      title: "3. Retenção, Renovações e Sem Taxas por Paciente",
      desc: "Base ilimitada de pacientes sem taxas extras por paciente, gestão de programas com semáforo visual, telemetria de adesão e laudos comparativos.",
      accent: C_CYAN,
    },
    {
      title: "4. Implantação Turnkey + Garantia de 15 Dias",
      desc: "Nossa equipe cuida do provisionamento, identidade visual, treinamento por perfil e suporte técnico incluso — respaldados pela garantia comercial de 15 dias.",
      accent: C_INDIGO,
    },
  ];

  const pilarGap = 10;
  const pilarW = (CONTENT_WIDTH - pilarGap) / 2;

  for (let row = 0; row < 2; row++) {
    const rowPilares = [pilares[row * 2], pilares[row * 2 + 1]];
    const wrappedPilares = rowPilares.map((p) =>
      wrapLines(p.desc, fontRegular, 8, pilarW - 18)
    );
    const maxPilarLines = Math.max(...wrappedPilares.map((l) => l.length));
    const pilarH = Math.max(66, 30 + maxPilarLines * 10.5 + 8);

    ensureSpace(pilarH + 10);
    for (let col = 0; col < 2; col++) {
      const p = rowPilares[col];
      const dLines = wrappedPilares[col];
      const px = MARGIN_X + col * (pilarW + pilarGap);

      page.drawRectangle({
        x: px,
        y: y - pilarH,
        width: pilarW,
        height: pilarH,
        color: C_WHITE,
        borderColor: C_BORDER,
        borderWidth: 0.75,
      });
      page.drawRectangle({
        x: px,
        y: y - pilarH,
        width: 3.5,
        height: pilarH,
        color: p.accent,
      });

      page.drawText(sanitizeWinAnsi(p.title), {
        x: px + 11,
        y: y - 16,
        size: 8.4,
        font: fontBold,
        color: C_NAVY,
      });

      dLines.forEach((dl, lIdx) => {
        page.drawText(dl, {
          x: px + 11,
          y: y - 30 - lIdx * 10.5,
          size: 8,
          font: fontRegular,
          color: C_SLATE_700,
        });
      });
    }
    y -= pilarH + 8;
  }

  // =========================================================================
  // SEÇÃO 2 — ESCOPO INCLUSO EM TODOS OS PLANOS + ECOSSISTEMA FRdoc
  // =========================================================================
  addPage();
  drawSectionHeading(
    "02",
    "O Que Está Incluso em Todos os Planos FRdoc",
    "Ambiente próprio (<clinica>.frdoc.com.br), PWA instalável do paciente, backup diário criptografado, suporte técnico e zero taxas extras por paciente."
  );

  // Quadro Destaque: Escopo Garantido em Todos os Planos
  const scopeRowH = 15.5;
  const scopeBoxH = 26 + ESCOPO_INCLUSO_TODOS_PLANOS.length * scopeRowH + 8;
  ensureSpace(scopeBoxH + 10);

  page.drawRectangle({
    x: MARGIN_X,
    y: y - scopeBoxH,
    width: CONTENT_WIDTH,
    height: scopeBoxH,
    color: C_EMERALD_BG,
    borderColor: C_EMERALD,
    borderWidth: 1,
  });
  page.drawRectangle({
    x: MARGIN_X,
    y: y - scopeBoxH,
    width: 4,
    height: scopeBoxH,
    color: C_EMERALD,
  });

  page.drawText("ESCOPO INCLUSO EM TODOS OS PLANOS (SEM COBRANÇAS ADICIONAIS)", {
    x: MARGIN_X + 13,
    y: y - 15,
    size: 8.6,
    font: fontBold,
    color: C_EMERALD_DARK,
  });

  let sy = y - 30;
  for (const item of ESCOPO_INCLUSO_TODOS_PLANOS) {
    const bulletTxt = sanitizeWinAnsi(`• ${item.titulo}: ${item.resumo}`);
    const truncated =
      fontRegular.widthOfTextAtSize(bulletTxt, 7.8) <= CONTENT_WIDTH - 24
        ? bulletTxt
        : `${bulletTxt.slice(0, 108)}...`;
    page.drawText(truncated, {
      x: MARGIN_X + 13,
      y: sy,
      size: 7.8,
      font: fontRegular,
      color: C_NAVY,
    });
    sy -= scopeRowH;
  }
  y -= scopeBoxH + 12;

  const drawSubBlockHeader = (tag: string, title: string, accent: RGB) => {
    ensureSpace(34);
    const barH = 20;
    page.drawRectangle({
      x: MARGIN_X,
      y: y - barH,
      width: CONTENT_WIDTH,
      height: barH,
      color: C_BG_SOFT,
      borderColor: C_BORDER,
      borderWidth: 0.6,
    });
    page.drawRectangle({
      x: MARGIN_X,
      y: y - barH,
      width: 24,
      height: barH,
      color: accent,
    });
    const tagW = fontBold.widthOfTextAtSize(tag, 9);
    page.drawText(tag, {
      x: MARGIN_X + (24 - tagW) / 2,
      y: y - 13.5,
      size: 9,
      font: fontBold,
      color: C_WHITE,
    });
    page.drawText(sanitizeWinAnsi(title), {
      x: MARGIN_X + 32,
      y: y - 13.5,
      size: 9.5,
      font: fontBold,
      color: C_NAVY,
    });
    y -= barH + 8;
  };

  drawSubBlockHeader(
    "A",
    "Painel Web da Clínica (Ambiente Próprio <clinica>.frdoc.com.br)",
    C_NAVY
  );

  const webFeatures: Array<{ title: string; desc: string; highlight?: boolean }> =
    [
      {
        title: "Prontuário Clínico com Telemetria em Tempo Real",
        desc: "Evolução estruturada, prescrições digitais, anamnese e visualização instantânea da adesão, peso, medidas e rotina registradas pelo paciente no PWA.",
      },
      {
        title: "Mapa Glicêmico & Protocolo de Insulina",
        desc: "Acompanhamento de glicemias capilares/sensores por horário, alertas de hipo/hiperglicemia e ajuste claro de esquemas basais e bolus.",
      },
      {
        title: "Biblioteca e Prescrição de Dietas (1.437 alimentos oficiais)",
        desc: "Montagem rápida de planos alimentares com base oficial de 1.437 alimentos, substituições inteligentes e entrega imediata no aplicativo do paciente.",
      },
      {
        title: "Gestão de Programas e Pacotes de Consultas (Semáforo Visual)",
        desc: "Controle automático de sessões realizadas, saldo restante, vencimento de ciclos e alertas visuais para renovação proativa pela recepção.",
      },
      {
        title: "Agenda Inteligente Multi-Especialidade & Perfis RBAC",
        desc: "Grades individuais por médico, confirmações e permissões granulares por perfil (Médico, Recepção/Secretária, Equipe e Diretoria — sem custo extra).",
      },
      {
        title: "Exames Laboratoriais Inteligentes & Laudos Comparativos",
        desc: "+125 exames catalogados e 7 laudos estruturados com cálculo automático de HOMA-IR, HOMA-Beta, Não-HDL e razão TG/HDL; digitação ultrarrápida sem mouse, placar evolutivo, gráfico histórico em 1 clique e geração de PDF comparativo profissional.",
        highlight: true,
      },
      {
        title: "Importador Padrão iClinic, Portabilidade & Auditoria (LGPD / CFM)",
        desc: "Assistente guiado de migração em 3 passos, exportação integral sob demanda e trilha de auditoria imutável de acessos.",
      },
    ];

  for (const feat of webFeatures) {
    const descLines = wrapLines(feat.desc, fontRegular, 8.1, CONTENT_WIDTH - 24);
    const boxH = descLines.length * 10.8 + 20;
    ensureSpace(boxH + 4);

    if (feat.highlight) {
      page.drawRectangle({
        x: MARGIN_X,
        y: y - boxH,
        width: CONTENT_WIDTH,
        height: boxH,
        color: C_EMERALD_BG,
        borderColor: C_EMERALD_BORDER,
        borderWidth: 0.8,
      });
      page.drawRectangle({
        x: MARGIN_X,
        y: y - boxH,
        width: 3,
        height: boxH,
        color: C_EMERALD,
      });
    } else {
      page.drawCircle({
        x: MARGIN_X + 7,
        y: y - 9.5,
        size: 2.3,
        color: C_EMERALD,
      });
    }

    page.drawText(sanitizeWinAnsi(feat.title), {
      x: MARGIN_X + 16,
      y: y - 12,
      size: 8.7,
      font: fontBold,
      color: feat.highlight ? C_EMERALD_DARK : C_NAVY,
    });

    if (feat.highlight) {
      const tagTxt = "DIFERENCIAL FRdoc";
      const tagW = fontBold.widthOfTextAtSize(tagTxt, 6.8) + 10;
      page.drawRectangle({
        x: A4_WIDTH - MARGIN_X - tagW - 8,
        y: y - 15,
        width: tagW,
        height: 12,
        color: C_EMERALD,
      });
      page.drawText(tagTxt, {
        x: A4_WIDTH - MARGIN_X - tagW - 3,
        y: y - 11.5,
        size: 6.8,
        font: fontBold,
        color: C_WHITE,
      });
    }

    descLines.forEach((dl, idx) => {
      page.drawText(dl, {
        x: MARGIN_X + 16,
        y: y - 23.5 - idx * 10.8,
        size: 8.1,
        font: fontRegular,
        color: C_SLATE_700,
      });
    });

    y -= boxH + (feat.highlight ? 6 : 2);
  }

  y -= 4;

  // Sub-bloco B: PWA Instalável do Paciente
  drawSubBlockHeader(
    "B",
    "PWA Instalável do Paciente (Android e iPhone — Sem Taxas Extras por Paciente)",
    C_EMERALD
  );

  const appItems: Array<[string, string]> = [
    [
      "Acesso direto: CPF e data de nascimento",
      "Entrada direta pelo link exclusivo da clínica usando apenas CPF e data de nascimento — sem senhas complexas e sem cobrança por paciente ativo.",
    ],
    [
      "Instalável na tela inicial com sua marca",
      "Instalação imediata na tela inicial do celular (Android e iPhone), com o ícone e a identidade da clínica, abrindo em tela cheia e sempre atualizado.",
    ],
  ];

  const appColW = (CONTENT_WIDTH - 10) / 2;
  const wrappedAppDescs = appItems.map(([, d]) =>
    wrapLines(d, fontRegular, 7.9, appColW - 18)
  );
  const appCardH = Math.max(
    52,
    26 + Math.max(...wrappedAppDescs.map((l) => l.length)) * 10 + 6
  );

  ensureSpace(appCardH + 10);
  appItems.forEach(([t], c) => {
    const lines = wrappedAppDescs[c];
    const ax = MARGIN_X + c * (appColW + 10);
    page.drawRectangle({
      x: ax,
      y: y - appCardH,
      width: appColW,
      height: appCardH,
      color: C_WHITE,
      borderColor: C_BORDER,
      borderWidth: 0.7,
    });
    page.drawText(sanitizeWinAnsi(t), {
      x: ax + 10,
      y: y - 14,
      size: 8.4,
      font: fontBold,
      color: C_EMERALD_DARK,
    });
    lines.forEach((ln, idx) => {
      page.drawText(ln, {
        x: ax + 10,
        y: y - 26 - idx * 10,
        size: 7.9,
        font: fontRegular,
        color: C_SLATE_700,
      });
    });
  });
  y -= appCardH + 10;

  // Sub-bloco C: Infraestrutura Dedicada, Backup Diário Criptografado e Suporte Técnico
  drawSubBlockHeader(
    "C",
    "Ambiente Próprio, Backup Diário Criptografado e Suporte Técnico",
    C_CYAN
  );

  const infraItems: Array<[string, string]> = [
    [
      "Ambiente próprio (<clinica>.frdoc.com.br)",
      "Instância e banco de dados isolados (Single-Tenant) com subdomínio exclusivo, SSL ativo e conformidade LGPD.",
    ],
    [
      "Backup diário criptografado & Suporte técnico",
      "Backups diários criptografados automatizados, monitoramento contínuo, atualizações e suporte técnico incluso.",
    ],
  ];

  ensureSpace(64);
  infraItems.forEach(([t, d], idx) => {
    const ix = MARGIN_X + idx * (appColW + 10);
    page.drawRectangle({
      x: ix,
      y: y - 56,
      width: appColW,
      height: 56,
      color: C_CYAN_BG,
      borderColor: C_BORDER,
      borderWidth: 0.7,
    });
    page.drawText(sanitizeWinAnsi(t), {
      x: ix + 10,
      y: y - 14,
      size: 8.3,
      font: fontBold,
      color: C_NAVY,
    });
    const lines = wrapLines(d, fontRegular, 7.9, appColW - 18);
    lines.slice(0, 3).forEach((ln, lIdx) => {
      page.drawText(ln, {
        x: ix + 10,
        y: y - 26 - lIdx * 10,
        size: 7.9,
        font: fontRegular,
        color: C_SLATE_700,
      });
    });
  });
  y -= 68;

  // Sub-bloco D: Módulo Adicional FRdoc Plus (exibido somente quando ativado na proposta)
  if (frdocPlusEnabled) {
    const plusScopeDesc = `${FRDOC_PLUS_META.escopoResumo} Ativação assistida das credenciais oficiais da Meta em conjunto com a clínica.`;
    const plusScopeNote =
      "Observação Meta Cloud API: respostas iniciadas pelo paciente na janela de 24h são isentas; eventuais cobranças diretas da Meta aplicam-se apenas a templates ativos fora da janela de 24h e são pagas diretamente pela clínica à Meta.";
    const pDescLines = wrapLines(
      plusScopeDesc,
      fontRegular,
      8.0,
      CONTENT_WIDTH - 24
    );
    const pNoteLines = wrapLines(
      plusScopeNote,
      fontOblique,
      7.6,
      CONTENT_WIDTH - 24
    );
    const pBoxH =
      18 + pDescLines.length * 10.6 + 6 + pNoteLines.length * 10 + 10;

    // Garante cabeçalho "D" e card do FRdoc Plus sempre na mesma página (sem órfão)
    ensureSpace(28 + pBoxH + 10);

    drawSubBlockHeader(
      "D",
      "Módulo Adicional FRdoc Plus (Recepção & Triagem WhatsApp Oficial — Meta Cloud API)",
      C_EMERALD
    );

    page.drawRectangle({
      x: MARGIN_X,
      y: y - pBoxH,
      width: CONTENT_WIDTH,
      height: pBoxH,
      color: C_EMERALD_BG,
      borderColor: C_EMERALD_BORDER,
      borderWidth: 0.85,
    });
    page.drawRectangle({
      x: MARGIN_X,
      y: y - pBoxH,
      width: 3.5,
      height: pBoxH,
      color: C_EMERALD,
    });

    page.drawText(
      sanitizeWinAnsi("MÓDULO INCLUSO NESTA PROPOSTA — FRDOC PLUS"),
      {
        x: MARGIN_X + 12,
        y: y - 13.5,
        size: 8.2,
        font: fontBold,
        color: C_EMERALD_DARK,
      }
    );

    let py = y - 26;
    for (const dl of pDescLines) {
      page.drawText(dl, {
        x: MARGIN_X + 12,
        y: py,
        size: 8.0,
        font: fontRegular,
        color: C_NAVY,
      });
      py -= 10.6;
    }
    py -= 3;
    for (const nl of pNoteLines) {
      page.drawText(nl, {
        x: MARGIN_X + 12,
        y: py,
        size: 7.6,
        font: fontOblique,
        color: C_SLATE_700,
      });
      py -= 10;
    }
    y -= pBoxH + 10;
  }

  // =========================================================================
  // SEÇÃO 3 — IMPLANTAÇÃO TURNKEY (ESCOPO DO SETUP INICIAL)
  // =========================================================================
  ensureSpace(190);
  drawSectionHeading(
    "03",
    "Implantação Turnkey (Escopo do Setup Inicial)",
    "Entrega completa chave na mão em 5 a 10 dias úteis, sem sobrecarga para a equipe médica ou administrativa."
  );

  const turnkeySteps: Array<{ step: string; title: string; desc: string }> = [
    {
      step: "01",
      title: "Provisionamento do Ambiente Próprio",
      desc: "Criação do ambiente isolado (<clinica>.frdoc.com.br), banco de dados exclusivo, certificado SSL, rotina de backup diário criptografado e contas iniciais.",
    },
    {
      step: "02",
      title: "Personalização com a Marca da Clínica",
      desc: "Identidade visual no painel web, ícone do PWA instalável do paciente e cabeçalhos de receitas/laudos/PDFs, cadastro de perfis (RBAC), especialidades e agendas.",
    },
    {
      step: "03",
      title: "Treinamento Prático por Perfil",
      desc: "Sessões ao vivo direcionadas: (a) Recepção & Administração (agenda, pacotes, ativação de pacientes) e (b) Equipe Médica (prontuário, telemetria, dietas e exames inteligentes).",
    },
    {
      step: "04",
      title: "Material de Ativação para Pacientes",
      desc: "Roteiro pronto de WhatsApp e guia rápido para orientar o paciente a acessar pelo link da clínica com CPF + data de nascimento e instalar o PWA na tela inicial.",
    },
  ];

  for (const st of turnkeySteps) {
    const lines = wrapLines(st.desc, fontRegular, 8.2, CONTENT_WIDTH - 46);
    const stepH = Math.max(36, lines.length * 10.8 + 18);
    ensureSpace(stepH + 6);

    page.drawRectangle({
      x: MARGIN_X,
      y: y - stepH,
      width: CONTENT_WIDTH,
      height: stepH,
      color: C_WHITE,
      borderColor: C_BORDER,
      borderWidth: 0.7,
    });
    page.drawRectangle({
      x: MARGIN_X,
      y: y - stepH,
      width: 30,
      height: stepH,
      color: C_NAVY,
    });
    const stW = fontBold.widthOfTextAtSize(st.step, 10);
    page.drawText(st.step, {
      x: MARGIN_X + (30 - stW) / 2,
      y: y - stepH / 2 - 3.5,
      size: 10,
      font: fontBold,
      color: C_WHITE,
    });

    page.drawText(sanitizeWinAnsi(st.title), {
      x: MARGIN_X + 40,
      y: y - 13,
      size: 8.9,
      font: fontBold,
      color: C_NAVY,
    });
    lines.forEach((ln, idx) => {
      page.drawText(ln, {
        x: MARGIN_X + 40,
        y: y - 24.5 - idx * 10.8,
        size: 8.2,
        font: fontRegular,
        color: C_SLATE_700,
      });
    });

    y -= stepH + 6;
  }

  // =========================================================================
  // SEÇÃO 4 — INVESTIMENTO — NOVA TABELA OFICIAL DE PLANOS FRdoc
  // =========================================================================
  addPage();
  drawSectionHeading(
    "04",
    "Investimento — Tabela Oficial de Planos FRdoc",
    "Estrutura transparente por faixa de médicos ativos, com opção Mensal (setup parcelável em até 3x) ou Anual / Fidelidade 12 meses (isenção total de setup)."
  );

  // Banner Regra Transparente de Cobrança
  const ruleText =
    "Todos os planos incluem ambiente próprio (<clinica>.frdoc.com.br), PWA instalável do paciente, backup diário criptografado e suporte técnico, sem taxas extras por paciente. Recepção, secretárias e diretoria administrativa são sempre inclusas sem custo adicional.";
  const ruleLines = wrapLines(ruleText, fontRegular, 8.2, CONTENT_WIDTH - 24);
  const ruleH = ruleLines.length * 11.2 + 14;
  ensureSpace(ruleH + 10);

  page.drawRectangle({
    x: MARGIN_X,
    y: y - ruleH,
    width: CONTENT_WIDTH,
    height: ruleH,
    color: C_CYAN_BG,
    borderColor: C_CYAN,
    borderWidth: 0.7,
  });
  ruleLines.forEach((rl, idx) => {
    page.drawText(rl, {
      x: MARGIN_X + 12,
      y: y - 12.5 - idx * 11.2,
      size: 8.2,
      font: idx === 0 ? fontBold : fontRegular,
      color: C_NAVY,
    });
  });
  y -= ruleH + 12;

  // TABELA OFICIAL DE 5 PLANOS (Solo, Essencial, Pro, Prime, Enterprise)
  const planosTableH = 20 + 22 + TABELA_PLANOS_OFICIAL.length * 30 + 14;
  ensureSpace(planosTableH);

  page.drawText("Tabela Oficial de Planos FRdoc", {
    x: MARGIN_X,
    y,
    size: 9.5,
    font: fontBold,
    color: C_NAVY,
  });
  y -= 13;

  const pCols = [104, 92, 82, 85, CONTENT_WIDTH - 363];
  const pHeaders = [
    "Plano",
    "Médicos Ativos",
    "Implantação",
    "Mensalidade",
    "Plano Anual (Setup Isento)",
  ];

  const thH = 22;
  page.drawRectangle({
    x: MARGIN_X,
    y: y - thH,
    width: CONTENT_WIDTH,
    height: thH,
    color: C_NAVY,
  });
  let colX = MARGIN_X;
  pHeaders.forEach((h, i) => {
    page.drawText(sanitizeWinAnsi(h), {
      x: colX + 6,
      y: y - 14.5,
      size: 7.4,
      font: fontBold,
      color: C_WHITE,
    });
    colX += pCols[i];
  });
  y -= thH;

  TABELA_PLANOS_OFICIAL.forEach((row, idx) => {
    const isSelected = row.codigo === plano.codigo;
    const rowH = 30;

    page.drawRectangle({
      x: MARGIN_X,
      y: y - rowH,
      width: CONTENT_WIDTH,
      height: rowH,
      color: isSelected ? C_EMERALD_BG : idx % 2 === 1 ? C_BG_SOFT : C_WHITE,
      borderColor: isSelected ? C_EMERALD : C_BORDER,
      borderWidth: isSelected ? 1.1 : 0.6,
    });

    if (isSelected) {
      page.drawRectangle({
        x: MARGIN_X,
        y: y - rowH,
        width: 3.5,
        height: rowH,
        color: C_EMERALD,
      });
    }

    // Col 0: Plano
    page.drawText(
      sanitizeWinAnsi(isSelected ? `${row.nome} (SELECIONADO)` : row.nome),
      {
        x: MARGIN_X + 7,
        y: y - (isSelected ? 13 : 18),
        size: isSelected ? 7.4 : 8,
        font: fontBold,
        color: isSelected ? C_EMERALD_DARK : C_NAVY,
      }
    );
    if (isSelected) {
      page.drawText(sanitizeWinAnsi(row.destaque).slice(0, 24), {
        x: MARGIN_X + 7,
        y: y - 23.5,
        size: 6.5,
        font: fontRegular,
        color: C_SLATE_500,
      });
    }

    // Col 1: Médicos
    page.drawText(sanitizeWinAnsi(row.medicos), {
      x: MARGIN_X + pCols[0] + 6,
      y: y - 18,
      size: 7.6,
      font: isSelected ? fontBold : fontRegular,
      color: C_NAVY,
    });

    // Col 2: Implantação (Setup)
    page.drawText(sanitizeWinAnsi(row.setupLabel), {
      x: MARGIN_X + pCols[0] + pCols[1] + 6,
      y: y - 18,
      size: 7.8,
      font: isSelected ? fontBold : fontRegular,
      color: C_NAVY,
    });

    // Col 3: Mensalidade
    page.drawText(sanitizeWinAnsi(row.mensalidadeLabel), {
      x: MARGIN_X + pCols[0] + pCols[1] + pCols[2] + 6,
      y: y - 18,
      size: 7.8,
      font: isSelected ? fontBold : fontRegular,
      color: isSelected ? C_EMERALD_DARK : C_NAVY,
    });

    // Col 4: Plano Anual (2 linhas para máxima clareza)
    const anualColX = MARGIN_X + pCols[0] + pCols[1] + pCols[2] + pCols[3] + 6;
    if (row.sobConsulta) {
      page.drawText("Sob consulta", {
        x: anualColX,
        y: y - 18,
        size: 7.8,
        font: isSelected ? fontBold : fontRegular,
        color: C_NAVY,
      });
    } else {
      page.drawText(sanitizeWinAnsi(row.anualLabel), {
        x: anualColX,
        y: y - 13,
        size: 7.8,
        font: fontBold,
        color: isSelected ? C_EMERALD_DARK : C_NAVY,
      });
      page.drawText(sanitizeWinAnsi(`(${row.anualParcelasLabel})`), {
        x: anualColX,
        y: y - 23.5,
        size: 6.8,
        font: fontRegular,
        color: C_SLATE_500,
      });
    }

    y -= rowH;
  });

  y -= 14;

  // COMPARATIVO DAS MODALIDADES PARA O PLANO SELECIONADO (MENSAL vs ANUAL)
  const modCardW = (CONTENT_WIDTH - 10) / 2;
  const modCardH = 78;
  ensureSpace(modCardH + 22);

  page.drawText(
    sanitizeWinAnsi(
      `Modalidades de Contratação — Plano ${plano.nome} (${medicosTexto})`
    ),
    {
      x: MARGIN_X,
      y,
      size: 9.4,
      font: fontBold,
      color: C_NAVY,
    }
  );
  y -= 13;

  const isMensalActive = modalidade === "MENSAL";
  const isAnualActive = modalidade === "ANUAL";

  const mensalSetupTotalRef = isMensalActive
    ? setupFinalTotalCents
    : setupTabelaRef + frdocPlusSetupCents;

  const mensalSetupTxt = isCondicaoAbertura
    ? frdocPlusEnabled && frdocPlusSetupCents > 0
      ? `Setup: Base R$ 0,00 + Plus ${formatBRL(frdocPlusSetupCents)}`
      : `Setup: R$ 0,00 (Isento — Abertura / Primeiras 5)`
    : setupSobConsulta
      ? `Setup: Sob consulta`
      : `Setup: ${formatBRL(mensalSetupTotalRef)} (até 3x de ${formatBRL(Math.round(mensalSetupTotalRef / 3))})`;
  const mensalRecTxt = mensalidadeSobConsulta
    ? `Mensalidade: Sob consulta`
    : frdocPlusEnabled
      ? `Mensalidade consolidada: ${formatBRL(mensalidadeFinalTotalCents)}/mês`
      : `Mensalidade cheia: ${formatBRL(mensalidadeFinalTotalCents)}/mês`;

  const anualSetupTxt =
    frdocPlusEnabled && frdocPlusSetupCents > 0
      ? `Setup: Base R$ 0,00 + Plus ${formatBRL(frdocPlusSetupCents)}`
      : setupTabelaRef > 0
        ? `Setup: R$ 0,00 (Isento · economia ${formatBRL(setupTabelaRef)})`
        : `Setup: R$ 0,00 (Isenção total na fidelidade 12 meses)`;
  const anualRecTxt = mensalidadeSobConsulta
    ? `Plano Anual: Sob consulta`
    : `Anual: ${formatBRL(valorAnualFinalCents)}/ano (12x ${formatBRL(mensalidadeFinalTotalCents)})`;

  const modalidadeCards = [
    {
      active: isMensalActive,
      badge: isMensalActive ? "SELECIONADA NESTA PROPOSTA" : "OPÇÃO MENSAL",
      title: "Modalidade Mensal",
      line1: mensalSetupTxt,
      line2: mensalRecTxt,
      line3:
        "Setup integral parcelável em até 3x + mensalidade cheia, com flexibilidade mensal.",
    },
    {
      active: isAnualActive,
      badge: isAnualActive
        ? "SELECIONADA NESTA PROPOSTA"
        : "SETUP ISENTO (12 MESES)",
      title: "Modalidade Anual / Fidelidade 12 meses",
      line1: anualSetupTxt,
      line2: anualRecTxt,
      line3:
        "Isenção total da taxa de implantação (Setup R$ 0,00), mantendo a mensalidade cheia.",
    },
  ];

  modalidadeCards.forEach((mc, idx) => {
    const mx = MARGIN_X + idx * (modCardW + 10);
    page.drawRectangle({
      x: mx,
      y: y - modCardH,
      width: modCardW,
      height: modCardH,
      color: mc.active ? C_EMERALD_BG : C_WHITE,
      borderColor: mc.active ? C_EMERALD : C_BORDER,
      borderWidth: mc.active ? 1.2 : 0.7,
    });
    page.drawRectangle({
      x: mx,
      y: y - 3,
      width: modCardW,
      height: 3,
      color: mc.active ? C_EMERALD : C_SLATE_500,
    });

    page.drawText(sanitizeWinAnsi(mc.badge), {
      x: mx + 10,
      y: y - 14,
      size: 6.7,
      font: fontBold,
      color: mc.active ? C_EMERALD_DARK : C_SLATE_500,
    });
    page.drawText(sanitizeWinAnsi(mc.title), {
      x: mx + 10,
      y: y - 26.5,
      size: 8.8,
      font: fontBold,
      color: C_NAVY,
    });
    const line1Clean = sanitizeWinAnsi(mc.line1);
    const line1Size =
      fontBold.widthOfTextAtSize(line1Clean, 7.6) <= modCardW - 20 ? 7.6 : 7.0;
    page.drawText(line1Clean, {
      x: mx + 10,
      y: y - 40,
      size: line1Size,
      font: fontBold,
      color: mc.active ? C_EMERALD_DARK : C_SLATE_700,
    });
    const line2Clean = sanitizeWinAnsi(mc.line2);
    const line2Size =
      fontBold.widthOfTextAtSize(line2Clean, 7.7) <= modCardW - 20 ? 7.7 : 7.1;
    page.drawText(line2Clean, {
      x: mx + 10,
      y: y - 52,
      size: line2Size,
      font: fontBold,
      color: C_NAVY,
    });
    const noteLines = wrapLines(mc.line3, fontRegular, 7.1, modCardW - 20);
    noteLines.slice(0, 2).forEach((nl, nIdx) => {
      page.drawText(nl, {
        x: mx + 10,
        y: y - 63.5 - nIdx * 8.8,
        size: 7.1,
        font: fontRegular,
        color: C_SLATE_500,
      });
    });
  });

  y -= modCardH + 12;

  // BLOCO MÓDULO ADICIONAL FRDOC PLUS — COMPOSIÇÃO DISCRIMINADA DO INVESTIMENTO (quando ativado)
  if (frdocPlusEnabled) {
    const plusNoteText =
      "Observação Meta Cloud API: respostas iniciadas pelo paciente dentro da janela de 24 horas são isentas. Eventuais cobranças da Meta aplicam-se exclusivamente a disparos ativos de templates fora da janela de 24h e são pagas diretamente pela clínica à Meta.";
    const plusNoteLines = wrapLines(
      plusNoteText,
      fontOblique,
      7.6,
      CONTENT_WIDTH - 28
    );
    const plusInvH = 68 + plusNoteLines.length * 10 + 10;
    ensureSpace(plusInvH + 10);

    page.drawRectangle({
      x: MARGIN_X,
      y: y - plusInvH,
      width: CONTENT_WIDTH,
      height: plusInvH,
      color: C_EMERALD_BG,
      borderColor: C_EMERALD,
      borderWidth: 1.1,
    });
    page.drawRectangle({
      x: MARGIN_X,
      y: y - plusInvH,
      width: 4.5,
      height: plusInvH,
      color: C_EMERALD,
    });

    page.drawText(
      sanitizeWinAnsi(
        "MÓDULO ADICIONAL FRDOC PLUS (WHATSAPP OFICIAL) — COMPOSIÇÃO DO INVESTIMENTO"
      ),
      {
        x: MARGIN_X + 14,
        y: y - 15.5,
        size: 8.7,
        font: fontBold,
        color: C_EMERALD_DARK,
      }
    );

    const colW3 = (CONTENT_WIDTH - 36) / 3;
    const baseSetupLabel =
      isEnterprise &&
      !isSetupAnualIsento &&
      !isCondicaoAbertura &&
      baseSetupFinalCents === 0
        ? "Setup: Sob consulta"
        : baseSetupFinalCents === 0 && (isSetupAnualIsento || isCondicaoAbertura)
          ? "Setup: R$ 0,00 (Isento)"
          : `Setup: ${formatBRL(baseSetupFinalCents)}`;
    const plusCols = [
      {
        label: `Plano Base (${plano.nome})`,
        line1:
          isEnterprise && baseMensalidadeFinalCents === 0
            ? "Sob consulta"
            : `${formatBRL(baseMensalidadeFinalCents)}/mês`,
        line2: baseSetupLabel,
        color: C_NAVY,
      },
      {
        label: "Módulo FRdoc Plus",
        line1:
          frdocPlusMonthlyCents > 0
            ? `+ ${formatBRL(frdocPlusMonthlyCents)}/mês`
            : "R$ 0,00/mês (Cortesia)",
        line2:
          frdocPlusSetupCents > 0
            ? `Setup Plus: + ${formatBRL(frdocPlusSetupCents)}`
            : "Setup Plus: R$ 0,00 (Isento)",
        color: C_EMERALD_DARK,
      },
      {
        label: "Total Consolidado",
        line1: mensalidadeSobConsulta
          ? "Sob consulta"
          : `${formatBRL(mensalidadeFinalTotalCents)}/mês`,
        line2: `Setup Total: ${
          setupSobConsulta
            ? "Sob consulta"
            : setupFinalTotalCents === 0
              ? "R$ 0,00 (Isento)"
              : formatBRL(setupFinalTotalCents)
        }`,
        color: C_NAVY,
      },
    ];

    plusCols.forEach((col, cIdx) => {
      const cx = MARGIN_X + 14 + cIdx * (colW3 + 4);
      page.drawText(sanitizeWinAnsi(col.label), {
        x: cx,
        y: y - 31,
        size: 7.3,
        font: fontBold,
        color: C_SLATE_500,
      });
      page.drawText(sanitizeWinAnsi(col.line1), {
        x: cx,
        y: y - 43.5,
        size: 8.8,
        font: fontBold,
        color: col.color,
      });
      page.drawText(sanitizeWinAnsi(col.line2), {
        x: cx,
        y: y - 55,
        size: 7.5,
        font: fontRegular,
        color: C_SLATE_700,
      });
    });

    let noteY = y - 70;
    for (const nl of plusNoteLines) {
      page.drawText(nl, {
        x: MARGIN_X + 14,
        y: noteY,
        size: 7.6,
        font: fontOblique,
        color: C_SLATE_700,
      });
      noteY -= 10;
    }

    y -= plusInvH + 12;
  }

  // BLOCO CONDIÇÃO ESPECIAL — ABERTURA / PRIMEIRAS 5 CLÍNICAS (quando ativada)
  if (isCondicaoAbertura) {
    const abH = 88;
    ensureSpace(abH + 10);

    page.drawRectangle({
      x: MARGIN_X,
      y: y - abH,
      width: CONTENT_WIDTH,
      height: abH,
      color: C_EMERALD_BG,
      borderColor: C_EMERALD,
      borderWidth: 1.2,
    });
    page.drawRectangle({
      x: MARGIN_X,
      y: y - abH,
      width: 5,
      height: abH,
      color: C_EMERALD,
    });

    page.drawText(
      "CONDIÇÃO ESPECIAL — ABERTURA / PRIMEIRAS 5 CLÍNICAS (SETUP R$ 0,00)",
      {
        x: MARGIN_X + 15,
        y: y - 16,
        size: 9.2,
        font: fontBold,
        color: C_EMERALD_DARK,
      }
    );

    const abLines = wrapLines(
      CONDICAO_ABERTURA_META.descricao,
      fontRegular,
      8.1,
      CONTENT_WIDTH - 28
    );
    abLines.forEach((al, idx) => {
      page.drawText(al, {
        x: MARGIN_X + 15,
        y: y - 29.5 - idx * 10.8,
        size: 8.1,
        font: fontRegular,
        color: C_SLATE_700,
      });
    });

    const boxY = y - 61;
    const compW = (CONTENT_WIDTH - 36) / 3;
    const compItems = [
      {
        label: "Setup Tabela Oficial",
        val: setupTabelaRef > 0 ? formatBRL(setupTabelaRef) : "Sob consulta",
        color: C_SLATE_500,
      },
      {
        label:
          frdocPlusEnabled && frdocPlusSetupCents > 0
            ? "Setup Plano Base (Abertura)"
            : "Setup Condição Abertura",
        val: "R$ 0,00 (Isenção 100%)",
        color: C_EMERALD_DARK,
      },
      {
        label: frdocPlusEnabled
          ? "Mensalidade Consolidada"
          : "Mensalidade (Sem Desconto)",
        val: mensalidadeSobConsulta
          ? "Sob consulta"
          : `${formatBRL(mensalidadeFinalTotalCents)}/mês`,
        color: C_NAVY,
      },
    ];

    compItems.forEach((ci, idx) => {
      const bx = MARGIN_X + 15 + idx * (compW + 4);
      page.drawText(sanitizeWinAnsi(ci.label), {
        x: bx,
        y: boxY,
        size: 7.2,
        font: fontBold,
        color: C_SLATE_500,
      });
      page.drawText(sanitizeWinAnsi(ci.val), {
        x: bx,
        y: boxY - 12.5,
        size: 8.6,
        font: fontBold,
        color: ci.color,
      });
    });

    y -= abH + 12;
  } else if (isLegacyParcial) {
    // Retrocompatibilidade limpa para propostas antigas já salvas com desconto parcial no setup
    const legH = 52;
    ensureSpace(legH + 10);
    page.drawRectangle({
      x: MARGIN_X,
      y: y - legH,
      width: CONTENT_WIDTH,
      height: legH,
      color: C_EMERALD_BG,
      borderColor: C_EMERALD,
      borderWidth: 1,
    });
    page.drawText("CONDIÇÃO ESPECIAL APLICADA NA IMPLANTAÇÃO", {
      x: MARGIN_X + 12,
      y: y - 16,
      size: 8.6,
      font: fontBold,
      color: C_EMERALD_DARK,
    });
    page.drawText(
      sanitizeWinAnsi(
        `Setup: de ${formatBRL(proposta.setupTabela)} por ${formatBRL(proposta.setupFinal)} (${proposta.formaPagamentoSetup})  •  Mensalidade: ${formatBRL(proposta.mensalidadeFinal)}/mês`
      ),
      {
        x: MARGIN_X + 12,
        y: y - 33,
        size: 8.3,
        font: fontBold,
        color: C_NAVY,
      }
    );
    y -= legH + 12;
  } else if (
    !isEnterprise &&
    !isSetupAnualIsento &&
    (baseSetupFinalCents !== proposta.setupTabela ||
      baseMensalidadeFinalCents !== proposta.mensalidadeBase)
  ) {
    const negH = 44;
    ensureSpace(negH + 8);
    page.drawRectangle({
      x: MARGIN_X,
      y: y - negH,
      width: CONTENT_WIDTH,
      height: negH,
      color: C_AMBER_BG,
      borderColor: C_AMBER,
      borderWidth: 0.8,
    });
    page.drawText("CONDIÇÃO COMERCIAL NEGOCIADA PARA ESTA PROPOSTA", {
      x: MARGIN_X + 12,
      y: y - 15,
      size: 8.4,
      font: fontBold,
      color: C_AMBER,
    });
    page.drawText(
      sanitizeWinAnsi(
        `Setup Plano Base: de ${formatBRL(proposta.setupTabela)} por ${formatBRL(baseSetupFinalCents)} (${proposta.formaPagamentoSetup})  •  Mensalidade Plano Base: de ${formatBRL(proposta.mensalidadeBase)} por ${formatBRL(baseMensalidadeFinalCents)}/mês`
      ),
      {
        x: MARGIN_X + 12,
        y: y - 30,
        size: 8.2,
        font: fontBold,
        color: C_NAVY,
      }
    );
    y -= negH + 12;
  }

  // BLOCO GARANTIA COMERCIAL DE 15 DIAS (Obrigatório em todas as propostas)
  const garLines = wrapLines(
    GARANTIA_COMERCIAL_15_DIAS.descricao,
    fontRegular,
    8.1,
    CONTENT_WIDTH - 28
  );
  const garH = 28 + garLines.length * 10.8 + 8;
  ensureSpace(garH + 10);

  page.drawRectangle({
    x: MARGIN_X,
    y: y - garH,
    width: CONTENT_WIDTH,
    height: garH,
    color: C_INDIGO_BG,
    borderColor: C_INDIGO,
    borderWidth: 0.9,
  });
  page.drawRectangle({
    x: MARGIN_X,
    y: y - garH,
    width: 4,
    height: garH,
    color: C_INDIGO,
  });
  page.drawText(
    "GARANTIA COMERCIAL DE 15 DIAS — CANCELAMENTO COM REEMBOLSO INTEGRAL",
    {
      x: MARGIN_X + 14,
      y: y - 15,
      size: 8.6,
      font: fontBold,
      color: C_NAVY,
    }
  );
  garLines.forEach((gl, idx) => {
    page.drawText(gl, {
      x: MARGIN_X + 14,
      y: y - 28 - idx * 10.8,
      size: 8.1,
      font: fontRegular,
      color: C_SLATE_700,
    });
  });
  y -= garH + 12;

  // BLOCO SERVIÇOS OPCIONAIS SOB DEMANDA
  const optBlockEstimatedH = 20 + SERVICOS_OPCIONAIS_CATALOGO.length * 26 + 14;
  ensureSpace(optBlockEstimatedH);

  page.drawText("Serviços Opcionais Sob Demanda (Contratação Avulsa)", {
    x: MARGIN_X,
    y,
    size: 9.4,
    font: fontBold,
    color: C_NAVY,
  });
  y -= 13;

  SERVICOS_OPCIONAIS_CATALOGO.forEach((cat, idx) => {
    const selected = opcionaisMap.get(cat.id);
    const isIncluded = Boolean(selected);
    const rowH = 25;

    page.drawRectangle({
      x: MARGIN_X,
      y: y - rowH,
      width: CONTENT_WIDTH,
      height: rowH,
      color: isIncluded ? C_EMERALD_BG : idx % 2 === 1 ? C_BG_SOFT : C_WHITE,
      borderColor: isIncluded ? C_EMERALD : C_BORDER,
      borderWidth: isIncluded ? 0.9 : 0.6,
    });

    const priceLabel = isIncluded
      ? selected!.sobConsulta || selected!.valorCents === null
        ? "INCLUSO (Sob consulta)"
        : `INCLUSO: ${formatBRL(selected!.valorCents)}`
      : `Ref.: ${cat.referenciaPreco}`;

    page.drawText(sanitizeWinAnsi(cat.titulo), {
      x: MARGIN_X + 10,
      y: y - 15,
      size: 8.0,
      font: isIncluded ? fontBold : fontRegular,
      color: isIncluded ? C_EMERALD_DARK : C_NAVY,
    });

    const pW = fontBold.widthOfTextAtSize(sanitizeWinAnsi(priceLabel), 7.9);
    page.drawText(sanitizeWinAnsi(priceLabel), {
      x: A4_WIDTH - MARGIN_X - pW - 10,
      y: y - 15,
      size: 7.9,
      font: isIncluded ? fontBold : fontRegular,
      color: isIncluded ? C_EMERALD_DARK : C_SLATE_500,
    });

    y -= rowH;
  });

  for (const extra of opcionaisSelecionados) {
    if (SERVICOS_OPCIONAIS_CATALOGO.some((c) => c.id === extra.id)) continue;
    const rowH = 25;
    ensureSpace(rowH + 4);
    page.drawRectangle({
      x: MARGIN_X,
      y: y - rowH,
      width: CONTENT_WIDTH,
      height: rowH,
      color: C_EMERALD_BG,
      borderColor: C_EMERALD,
      borderWidth: 0.9,
    });
    const priceLabel =
      extra.sobConsulta || extra.valorCents === null
        ? "INCLUSO (Sob consulta)"
        : `INCLUSO: ${formatBRL(extra.valorCents)}`;
    page.drawText(sanitizeWinAnsi(extra.titulo), {
      x: MARGIN_X + 10,
      y: y - 15,
      size: 8.0,
      font: fontBold,
      color: C_EMERALD_DARK,
    });
    const pW = fontBold.widthOfTextAtSize(sanitizeWinAnsi(priceLabel), 7.9);
    page.drawText(sanitizeWinAnsi(priceLabel), {
      x: A4_WIDTH - MARGIN_X - pW - 10,
      y: y - 15,
      size: 7.9,
      font: fontBold,
      color: C_EMERALD_DARK,
    });
    y -= rowH;
  }

  y -= 16;

  // =========================================================================
  // SEÇÃO 5 — RETORNO SOBRE O INVESTIMENTO (POR QUE O FRdoc SE PAGA)
  // =========================================================================
  ensureSpace(165);
  drawSectionHeading(
    "05",
    "Retorno Sobre o Investimento (Por Que o FRdoc Se Paga)",
    "Impacto financeiro direto na retenção de pacientes, renovação de protocolos e produtividade da equipe."
  );

  const roiPoints = [
    "• Retenção imediata: basta evitar a evasão de apenas 1 a 2 pacientes em acompanhamento mensal ou renovar 1 único pacote de consultas para cobrir integralmente a assinatura do FRdoc.",
    "• Valor percebido elevado: pacientes que acompanham evolução laboratorial, dieta e glicemia no PWA instalável com a identidade da clínica têm aderência superior e maior indicação espontânea.",
    "• Zero taxas extras por paciente: conforme sua base cresce, o investimento permanece previsível no plano contratado, com recepção, diretoria, backup criptografado e suporte técnico já inclusos.",
  ];

  const wrappedRoiPoints = roiPoints.map((pt) =>
    wrapLines(pt, fontRegular, 8.1, CONTENT_WIDTH - 28)
  );
  const totalRoiLines = wrappedRoiPoints.reduce((acc, l) => acc + l.length, 0);
  const roiBoxH = 34 + totalRoiLines * 11 + roiPoints.length * 3 + 10;

  ensureSpace(roiBoxH + 12);
  page.drawRectangle({
    x: MARGIN_X,
    y: y - roiBoxH,
    width: CONTENT_WIDTH,
    height: roiBoxH,
    color: C_BG_SOFT,
    borderColor: C_BORDER,
    borderWidth: 0.8,
  });
  page.drawRectangle({
    x: MARGIN_X,
    y: y - roiBoxH,
    width: 4,
    height: roiBoxH,
    color: C_INDIGO,
  });

  const roiTitle = mensalidadeSobConsulta
    ? `Plano ${plano.nome} (${medicosTexto}) — Escopo dedicado sob medida`
    : `Investimento médio nesta proposta: ${formatBRL(calc.valorMedioPorMedicoCents)}/mês por médico ativo`;
  page.drawText(sanitizeWinAnsi(roiTitle), {
    x: MARGIN_X + 14,
    y: y - 17,
    size: 9.3,
    font: fontBold,
    color: C_NAVY,
  });

  let ry = y - 34;
  for (const pLines of wrappedRoiPoints) {
    for (const pl of pLines) {
      page.drawText(pl, {
        x: MARGIN_X + 14,
        y: ry,
        size: 8.1,
        font: fontRegular,
        color: C_SLATE_700,
      });
      ry -= 11;
    }
    ry -= 3;
  }
  y -= roiBoxH + 16;

  // =========================================================================
  // SEÇÃO 6 — SEGURANÇA, LGPD E CONDIÇÕES COMERCIAIS GERAIS
  // =========================================================================
  ensureSpace(210);
  drawSectionHeading(
    "06",
    "Segurança, LGPD e Condições Comerciais Gerais",
    "Transparência jurídica, garantia de 15 dias e governança técnica construídas para clínicas médicas."
  );

  const condicoes: Array<[string, string]> = [
    [
      "Garantia Comercial de 15 Dias (Reembolso Integral)",
      "A clínica conta com garantia comercial de 15 (quinze) dias corridos para cancelamento com reembolso integral (100%) dos valores pagos caso não se adapte à plataforma.",
    ],
    [
      "Modalidade Mensal vs. Modalidade Anual (Fidelidade 12 meses)",
      "Na modalidade Mensal, a taxa de implantação (Setup) é integral e parcelável em até 3x, somada à mensalidade cheia. Na modalidade Anual (fidelidade 12 meses), há isenção total da taxa de implantação (Setup R$ 0,00), mantendo a mensalidade cheia.",
    ],
    [
      "Ambiente Próprio, Backup Diário Criptografado e Sem Taxas por Paciente",
      "Todos os planos incluem ambiente isolado (<clinica>.frdoc.com.br), PWA instalável do paciente, backup diário criptografado, suporte técnico e base ilimitada de pacientes sem taxas adicionais por paciente.",
    ],
    [
      "Propriedade dos Dados 100% da Clínica & Portabilidade (LGPD / CFM)",
      "Todos os dados cadastrais, prontuários, exames e históricos pertencem integralmente à clínica (Controladora nos termos da Lei 13.709/2018), com exportação estruturada sob demanda e auditoria imutável.",
    ],
    [
      "Upgrade Fluido entre Planos & Reajuste Anual (IPCA)",
      "Ao expandir o corpo clínico entre os planos (Solo, Essencial, Pro, Prime e Enterprise), o reenquadramento ocorre de forma fluida sem cobrança de novo Setup integral. Reajuste anual pela variação positiva do IPCA.",
    ],
    [
      "Prazo de Entrega & Go-Live",
      "De 5 a 10 dias úteis após o aceite desta proposta, assinatura eletrônica do contrato e confirmação da etapa inicial.",
    ],
  ];

  for (const [titulo, desc] of condicoes) {
    const dLines = wrapLines(desc, fontRegular, 8.1, CONTENT_WIDTH - 18);
    const itemH = dLines.length * 10.8 + 15;
    ensureSpace(itemH + 4);

    page.drawRectangle({
      x: MARGIN_X,
      y: y - 10,
      width: 5,
      height: 5,
      color: C_EMERALD,
    });
    page.drawText(sanitizeWinAnsi(titulo), {
      x: MARGIN_X + 12,
      y: y - 10,
      size: 8.5,
      font: fontBold,
      color: C_NAVY,
    });
    dLines.forEach((dl, idx) => {
      page.drawText(dl, {
        x: MARGIN_X + 12,
        y: y - 21 - idx * 10.8,
        size: 8.1,
        font: fontRegular,
        color: C_SLATE_700,
      });
    });

    y -= itemH + 3;
  }

  // =========================================================================
  // SEÇÃO 7 — ACEITE DA PROPOSTA E PRÓXIMOS PASSOS
  // =========================================================================
  const opcionaisResumo =
    opcionaisSelecionados.length > 0
      ? opcionaisSelecionados
          .map((o) =>
            o.sobConsulta || o.valorCents === null
              ? `${o.titulo} (Sob consulta)`
              : `${o.titulo} (${formatBRL(o.valorCents)})`
          )
          .join("; ")
      : "Nenhum serviço opcional contratado nesta etapa";

  let setupResumoAceite: string;
  if (isSetupAnualIsento && setupFinalTotalCents === 0) {
    setupResumoAceite =
      setupTabelaRef > 0
        ? `R$ 0,00 — Isenção total no Plano Anual / Fidelidade 12 meses (economia de ${formatBRL(setupTabelaRef)})`
        : "R$ 0,00 — Isenção total no Plano Anual / Fidelidade 12 meses";
  } else if (isSetupAnualIsento && frdocPlusEnabled && frdocPlusSetupCents > 0) {
    setupResumoAceite = `${formatBRL(setupFinalTotalCents)} (Plano Base R$ 0,00 isento no Plano Anual + Setup FRdoc Plus: ${formatBRL(frdocPlusSetupCents)})`;
  } else if (isCondicaoAbertura && setupFinalTotalCents === 0) {
    setupResumoAceite =
      setupTabelaRef > 0
        ? `R$ 0,00 — Isento pela Condição Especial Abertura / Primeiras 5 Clínicas (de ${formatBRL(setupTabelaRef)} por R$ 0,00 no plano mensal mediante depoimento e autorização de referência)`
        : "R$ 0,00 — Isento pela Condição Especial Abertura / Primeiras 5 Clínicas (mediante depoimento e autorização de referência)";
  } else if (isCondicaoAbertura && frdocPlusEnabled && frdocPlusSetupCents > 0) {
    setupResumoAceite = `${formatBRL(setupFinalTotalCents)} (Plano Base R$ 0,00 pela Condição Abertura + Setup FRdoc Plus: ${formatBRL(frdocPlusSetupCents)})`;
  } else if (isLegacyParcial) {
    setupResumoAceite = `${formatBRL(setupFinalTotalCents)} — Condição especial aplicada (de ${formatBRL(proposta.setupTabela)}) · Pagamento: ${proposta.formaPagamentoSetup}`;
  } else if (setupSobConsulta) {
    setupResumoAceite = "Sob consulta (escopo Enterprise personalizado)";
  } else {
    const plusSetupSuffix =
      frdocPlusEnabled && frdocPlusSetupCents > 0
        ? ` · Plano Base ${formatBRL(baseSetupFinalCents)} + FRdoc Plus ${formatBRL(frdocPlusSetupCents)}`
        : "";
    setupResumoAceite = `${formatBRL(setupFinalTotalCents)} · Parcelável em até 3x de ${formatBRL(setupParcela3xCents)} · ${proposta.formaPagamentoSetup}${plusSetupSuffix}`;
  }

  let mensalidadeResumoAceite: string;
  if (mensalidadeSobConsulta) {
    mensalidadeResumoAceite = "Sob consulta (escopo Enterprise personalizado)";
  } else if (modalidade === "ANUAL") {
    const plusMonthlySuffix = frdocPlusEnabled
      ? ` · Plano Base ${formatBRL(baseMensalidadeFinalCents)}/mês + FRdoc Plus ${formatBRL(frdocPlusMonthlyCents)}/mês`
      : "";
    mensalidadeResumoAceite = `${formatBRL(valorAnualFinalCents)}/ano (12x de ${formatBRL(mensalidadeFinalTotalCents)}/mês · Venc. dia ${String(proposta.diaVencimento).padStart(2, "0")}${plusMonthlySuffix})`;
  } else {
    const plusMonthlySuffix = frdocPlusEnabled
      ? ` · Plano Base ${formatBRL(baseMensalidadeFinalCents)} + FRdoc Plus ${formatBRL(frdocPlusMonthlyCents)}`
      : "";
    mensalidadeResumoAceite = `${formatBRL(mensalidadeFinalTotalCents)}/mês (${frdocPlusEnabled ? "total consolidado" : "mensalidade cheia"}) · Venc. todo dia ${String(proposta.diaVencimento).padStart(2, "0")} · Média ${formatBRL(calc.valorMedioPorMedicoCents)}/médico${plusMonthlySuffix}`;
  }

  const aceiteRows: Array<[string, string]> = [
    ["Clínica Contratante", clinicaLinha],
    ["Plano Escolhido", `Plano ${plano.nome} (${plano.medicos})`],
    [
      "Médicos Ativos & Equipe",
      `${medicosTexto} (recepção, secretárias e diretoria inclusas)`,
    ],
    [
      "Modalidade de Contratação",
      modalidade === "ANUAL"
        ? "Anual / Fidelidade 12 meses (Setup isento)"
        : "Mensal",
    ],
    ["Implantação (Setup)", setupResumoAceite],
    [
      modalidade === "ANUAL" ? "Assinatura Anual" : "Mensalidade",
      mensalidadeResumoAceite,
    ],
    ...(frdocPlusEnabled
      ? [
          [
            "Módulo Adicional FRdoc Plus",
            `Recepção & Triagem via WhatsApp Oficial (Meta Cloud API) — Mensalidade ${formatBRL(frdocPlusMonthlyCents)}/mês${frdocPlusSetupCents > 0 ? ` + Setup ${formatBRL(frdocPlusSetupCents)}` : " (Setup R$ 0,00)"}. Respostas na janela de 24h isentas; tarifas de templates ativos fora da janela de 24h pagas diretamente pela clínica à Meta.`,
          ] as [string, string],
        ]
      : []),
    [
      "Escopo Incluso",
      frdocPlusEnabled
        ? "Ambiente próprio (<clinica>.frdoc.com.br), PWA instalável do paciente, backup diário criptografado, suporte técnico, zero taxas extras por paciente e Módulo FRdoc Plus (Recepção & Triagem WhatsApp Oficial)"
        : "Ambiente próprio (<clinica>.frdoc.com.br), PWA instalável do paciente, backup diário criptografado, suporte técnico e zero taxas extras por paciente",
    ],
    [
      "Garantia Comercial",
      "15 dias corridos para cancelamento com reembolso integral (100%) caso a clínica não se adapte",
    ],
    ["Serviços Opcionais Inclusos", opcionaisResumo],
  ];

  if (proposta.observacoesComerciais?.trim()) {
    aceiteRows.push([
      "Observações Comerciais",
      proposta.observacoesComerciais.trim(),
    ]);
  }

  const aceiteCol1 = 162;
  const aceiteCol2 = CONTENT_WIDTH - aceiteCol1;
  const computedAceiteHeights = aceiteRows.map(([, v]) => {
    const lines = wrapLines(v, fontRegular, 8.4, aceiteCol2 - 18);
    return Math.max(21, lines.length * 11.2 + 9);
  });
  const totalAceiteH =
    66 + 22 + computedAceiteHeights.reduce((a, b) => a + b, 0) + 115;

  ensureSpace(Math.min(totalAceiteH, 360));
  drawSectionHeading(
    "07",
    "Aceite da Proposta e Próximos Passos",
    "Após o aceite, enviamos o contrato eletrônico para assinatura em 1 clique e iniciamos imediatamente o provisionamento."
  );

  const nextStepsText =
    "1. Confirmação deste quadro comercial   •   2. Assinatura eletrônica do Contrato SaaS FRdoc   •   3. Provisionamento, personalização e Go-Live (5 a 10 dias úteis)";
  const nsLines = wrapLines(nextStepsText, fontBold, 8.1, CONTENT_WIDTH - 20);
  const nsH = nsLines.length * 11 + 12;
  ensureSpace(nsH + 10);
  page.drawRectangle({
    x: MARGIN_X,
    y: y - nsH,
    width: CONTENT_WIDTH,
    height: nsH,
    color: C_EMERALD_BG,
    borderColor: C_EMERALD_BORDER,
    borderWidth: 0.7,
  });
  nsLines.forEach((nl, idx) => {
    page.drawText(nl, {
      x: MARGIN_X + 10,
      y: y - 12 - idx * 11,
      size: 8.1,
      font: fontBold,
      color: C_EMERALD_DARK,
    });
  });
  y -= nsH + 10;

  const aceiteHeaderH = 22;
  const tableTotalH =
    aceiteHeaderH + computedAceiteHeights.reduce((a, b) => a + b, 0);
  ensureSpace(Math.min(tableTotalH + 10, 220));

  page.drawRectangle({
    x: MARGIN_X,
    y: y - aceiteHeaderH,
    width: CONTENT_WIDTH,
    height: aceiteHeaderH,
    color: C_NAVY,
  });
  page.drawText("QUADRO DE ACEITE COMERCIAL — CONDIÇÕES APROVADAS", {
    x: MARGIN_X + 12,
    y: y - 14.5,
    size: 8.5,
    font: fontBold,
    color: C_WHITE,
  });
  const propRefRight = sanitizeWinAnsi(`${proposta.numero}`);
  const propRefW = fontBold.widthOfTextAtSize(propRefRight, 8.2);
  page.drawText(propRefRight, {
    x: A4_WIDTH - MARGIN_X - propRefW - 12,
    y: y - 14.5,
    size: 8.2,
    font: fontBold,
    color: rgb(0.431, 0.906, 0.718),
  });
  y -= aceiteHeaderH;

  aceiteRows.forEach(([label, val], idx) => {
    const valLines = wrapLines(val, fontRegular, 8.4, aceiteCol2 - 18);
    const rowH = computedAceiteHeights[idx];
    ensureSpace(rowH + 4);

    if (idx % 2 === 1) {
      page.drawRectangle({
        x: MARGIN_X,
        y: y - rowH,
        width: CONTENT_WIDTH,
        height: rowH,
        color: C_BG_SOFT,
      });
    }
    page.drawRectangle({
      x: MARGIN_X,
      y: y - rowH,
      width: CONTENT_WIDTH,
      height: rowH,
      borderColor: C_BORDER,
      borderWidth: 0.7,
    });
    page.drawLine({
      start: { x: MARGIN_X + aceiteCol1, y },
      end: { x: MARGIN_X + aceiteCol1, y: y - rowH },
      thickness: 0.6,
      color: C_BORDER,
    });

    page.drawText(sanitizeWinAnsi(label), {
      x: MARGIN_X + 10,
      y: y - 13.5,
      size: 8.1,
      font: fontBold,
      color: C_SLATE_700,
    });

    valLines.forEach((vl, lIdx) => {
      page.drawText(vl, {
        x: MARGIN_X + aceiteCol1 + 10,
        y: y - 13.5 - lIdx * 11.2,
        size: 8.4,
        font: idx === 4 || idx === 5 ? fontBold : fontRegular,
        color: C_NAVY,
      });
    });

    y -= rowH;
  });

  // Bloco de Assinatura Limpo
  ensureSpace(112);
  y -= 16;

  page.drawText(
    sanitizeWinAnsi(
      `Declaro ciência e aprovação das condições comerciais descritas nesta proposta (${proposta.numero}), válida até ${formatDateBR(validadeDate)}.`
    ),
    {
      x: MARGIN_X,
      y,
      size: 8.2,
      font: fontOblique,
      color: C_SLATE_500,
    }
  );
  y -= 36;

  const sigGap = 32;
  const sigColW = (CONTENT_WIDTH - sigGap) / 2;

  page.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: MARGIN_X + sigColW, y },
    thickness: 0.8,
    color: C_SLATE_500,
  });
  page.drawText("Assinatura do Responsável pela Clínica", {
    x: MARGIN_X,
    y: y - 12,
    size: 8.2,
    font: fontBold,
    color: C_NAVY,
  });
  page.drawText(
    sanitizeWinAnsi(
      `Nome / CRM ou CPF: ${proposta.responsavelNome}  ______________________`
    ).slice(0, 56),
    {
      x: MARGIN_X,
      y: y - 26,
      size: 7.8,
      font: fontRegular,
      color: C_SLATE_700,
    }
  );
  page.drawText("Data: ____ / ____ / ________", {
    x: MARGIN_X,
    y: y - 40,
    size: 7.8,
    font: fontRegular,
    color: C_SLATE_700,
  });

  const rightSigX = MARGIN_X + sigColW + sigGap;
  page.drawLine({
    start: { x: rightSigX, y },
    end: { x: rightSigX + sigColW, y },
    thickness: 0.8,
    color: C_SLATE_500,
  });
  page.drawText("Carlos Henrique Fantini", {
    x: rightSigX,
    y: y - 12,
    size: 8.2,
    font: fontBold,
    color: C_NAVY,
  });
  page.drawText("Diretor de Produto  |  FRdoc", {
    x: rightSigX,
    y: y - 26,
    size: 7.8,
    font: fontRegular,
    color: C_SLATE_700,
  });
  page.drawText("contato@frdoc.com.br  |  frdoc.com.br", {
    x: rightSigX,
    y: y - 40,
    size: 7.8,
    font: fontRegular,
    color: C_EMERALD,
  });

  // =========================================================================
  // RODAPÉ INSTITUCIONAL + NUMERAÇÃO EM TODAS AS PÁGINAS
  // =========================================================================
  const allPages = pdfDoc.getPages();
  const totalPages = allPages.length;
  const footerLeft = sanitizeWinAnsi(
    "FRdoc — Ambiente Próprio, PWA do Paciente e Backup Criptografado | frdoc.com.br | contato@frdoc.com.br"
  );

  allPages.forEach((p, idx) => {
    p.drawLine({
      start: { x: MARGIN_X, y: 36 },
      end: { x: A4_WIDTH - MARGIN_X, y: 36 },
      thickness: 0.6,
      color: C_BORDER,
    });

    p.drawText(footerLeft, {
      x: MARGIN_X,
      y: 23,
      size: 7.3,
      font: fontRegular,
      color: C_SLATE_500,
    });

    const pageLabel = sanitizeWinAnsi(`Página ${idx + 1} de ${totalPages}`);
    const pageLabelW = fontBold.widthOfTextAtSize(pageLabel, 7.6);
    p.drawText(pageLabel, {
      x: A4_WIDTH - MARGIN_X - pageLabelW,
      y: 23,
      size: 7.6,
      font: fontBold,
      color: C_NAVY,
    });
  });

  return pdfDoc.save();
}
