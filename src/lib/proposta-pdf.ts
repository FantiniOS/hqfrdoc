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
  getReferenciaMedicosTable,
  normalizeServicosOpcionais,
  PROPOSTA_FAIXA_META,
  SERVICOS_OPCIONAIS_CATALOGO,
  TABELA_PLANOS_OFICIAL,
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
const C_NAVY_LIGHT = rgb(0.118, 0.161, 0.231); // #1E293B
const C_SLATE_700 = rgb(0.204, 0.255, 0.333); // #334155
const C_SLATE_500 = rgb(0.392, 0.455, 0.545); // #64748B
const C_SLATE_400 = rgb(0.58, 0.639, 0.722); // #94A3B8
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
  proposta: PdfPropostaRecord
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(
    sanitizeWinAnsi(`Proposta Comercial FRdoc 2.0 - ${proposta.clinicaNome}`)
  );
  pdfDoc.setAuthor("Carlos Henrique Fantini — FRdoc");
  pdfDoc.setSubject(
    sanitizeWinAnsi(`Proposta Comercial ${proposta.numero} — FRdoc 2.0`)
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

  const opcionaisSelecionados: ServicoOpcionalItem[] = normalizeServicosOpcionais(
    proposta.servicosOpcionais
  );
  const opcionaisMap = new Map(opcionaisSelecionados.map((o) => [o.id, o]));

  const calc = calcularPropostaFRdoc({
    quantidadeMedicos: proposta.quantidadeMedicos,
    clinicaFundadora: proposta.clinicaFundadora,
    setupFinalOverrideCents: proposta.setupFinal,
    mensalidadeFinalOverrideCents: proposta.mensalidadeFinal,
    servicosOpcionais: opcionaisSelecionados,
  });

  const validadeDate = computeValidadeDate(
    proposta.dataEmissao,
    proposta.validadeDias
  );
  const validadeText = `${proposta.validadeDias} dias corridos — até ${formatDateBR(validadeDate)}`;
  const faixaMeta = PROPOSTA_FAIXA_META[proposta.faixa];
  const medicosTexto =
    proposta.quantidadeMedicos === 1
      ? "1 médico com agenda ativa"
      : `${proposta.quantidadeMedicos} médicos com agenda ativa`;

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
      page.drawText("FRdoc 2.0", {
        x: MARGIN_X,
        y: A4_HEIGHT - 34,
        size: 9.5,
        font: fontBold,
        color: C_EMERALD,
      });
      const brandW = fontBold.widthOfTextAtSize("FRdoc 2.0", 9.5);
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

    // Pill numérico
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

    // Linha fina esmeralda + cinza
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
    opts?: { size?: number; color?: RGB; font?: PDFFont; leading?: number; spaceAfter?: number }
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

  // Faixa superior branca institucional com logo discreta FRdoc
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

  // Número da proposta discreto no canto direito da faixa branca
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

  // Hero Banner Azul-Marinho Escuro (#0F172A) logo abaixo da faixa institucional
  const heroHeight = 96;
  const heroTop = A4_HEIGHT - brandBarH;
  page.drawRectangle({
    x: 0,
    y: heroTop - heroHeight,
    width: A4_WIDTH,
    height: heroHeight,
    color: C_NAVY,
  });

  // Acento lateral discreto em ciano na direita do banner
  page.drawRectangle({
    x: A4_WIDTH - 5,
    y: heroTop - heroHeight,
    width: 5,
    height: heroHeight,
    color: C_CYAN,
  });

  // Título Principal
  page.drawText("PROPOSTA COMERCIAL — FRdoc 2.0", {
    x: MARGIN_X,
    y: heroTop - 34,
    size: 19.5,
    font: fontBold,
    color: C_WHITE,
  });

  page.drawText(
    sanitizeWinAnsi(
      "Ecossistema Clínico 100% Web: Painel Exclusivo + Aplicativo Web Instalável (PWA) para Pacientes"
    ),
    {
      x: MARGIN_X,
      y: heroTop - 54,
      size: 9.3,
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

  // Cabeçalho do Quadro de Identificação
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
  const kpiH = 54;
  const kpiCards: Array<{
    label: string;
    value: string;
    sub: string;
    accent: RGB;
    bg: RGB;
  }> = [
    {
      label: "PLANO SELECIONADO",
      value: `Faixa ${faixaMeta.label}`,
      sub: medicosTexto,
      accent: C_NAVY,
      bg: C_BG_SOFT,
    },
    {
      label: "SETUP (PAGAMENTO ÚNICO)",
      value: formatBRL(proposta.setupFinal),
      sub: proposta.clinicaFundadora
        ? `Fundadora -50% (${proposta.formaPagamentoSetup})`
        : proposta.formaPagamentoSetup,
      accent: C_EMERALD,
      bg: C_EMERALD_BG,
    },
    {
      label: "MENSALIDADE (TUDO INCLUSO)",
      value: `${formatBRL(proposta.mensalidadeFinal)}/mês`,
      sub: `Recorrente · Venc. dia ${String(proposta.diaVencimento).padStart(2, "0")}`,
      accent: C_CYAN,
      bg: C_CYAN_BG,
    },
    {
      label: "MÉDIA POR MÉDICO",
      value: `${formatBRL(calc.valorMedioPorMedicoCents)}/mês`,
      sub: "Recepção & diretoria inclusas",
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
      size: 6.8,
      font: fontBold,
      color: C_SLATE_500,
    });
    page.drawText(sanitizeWinAnsi(card.value), {
      x: cx + 8,
      y: y - 31,
      size: 11,
      font: fontBold,
      color: C_NAVY,
    });
    const subTrunc = sanitizeWinAnsi(card.sub).slice(0, 30);
    page.drawText(subTrunc, {
      x: cx + 8,
      y: y - 45,
      size: 6.8,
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
    "A maioria das clínicas opera com sistemas genéricos em servidores compartilhados, onde o prontuário funciona apenas como arquivo estático e o paciente desaparece entre uma consulta e outra. O FRdoc 2.0 foi desenhado para inverter essa lógica: entregamos um ecossistema 100% Web em infraestrutura dedicada exclusivamente à sua clínica, conectado em tempo real ao Aplicativo Web Instalável (PWA) do paciente compatível com Android e iPhone — com acesso direto pelo link da clínica usando CPF e data de nascimento, transformando acompanhamento contínuo em fidelização, previsibilidade de agenda e renovação de pacotes."
  );

  // Os 4 Pilares em Grade 2x2
  const pilares: Array<{ title: string; desc: string; accent: RGB }> = [
    {
      title: "1. Soberania de Dados & Sigilo Médico (LGPD / CFM)",
      desc: "Banco de dados e instância dedicados por clínica (Single-Tenant), trilha de auditoria imutável de acessos e exportação integral garantida sem aprisionamento.",
      accent: C_NAVY,
    },
    {
      title: "2. Experiência Premium para o Paciente",
      desc: "Aplicativo Web Instalável (PWA) compatível com Android e iPhone: acesso direto com CPF e data de nascimento e ícone da clínica fixado na tela inicial.",
      accent: C_EMERALD,
    },
    {
      title: "3. Aumento Direto de Retenção e Renovações",
      desc: "Gestão de programas e pacotes com semáforo visual, telemetria de adesão em tempo real e laudos comparativos que comprovam a evolução clínica a cada retorno.",
      accent: C_CYAN,
    },
    {
      title: "4. Implantação Turnkey (Chave na Mão)",
      desc: "Nossa equipe cuida do provisionamento, identidade visual, importação guiada padrão iClinic, treinamento prático por perfil e material de ativação para pacientes.",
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
        size: 8.6,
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
  // SEÇÃO 2 — O QUE ESTÁ INCLUSO NO ECOSSISTEMA FRdoc 2.0
  // =========================================================================
  addPage();
  drawSectionHeading(
    "02",
    "O Que Está Incluso no Ecossistema FRdoc 2.0",
    "Plataforma completa pronta para uso clínico diário, engajamento de pacientes e governança técnica em mensalidade unificada (tudo incluso)."
  );

  // Sub-bloco A: Painel Web da Clínica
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
    "Painel Web da Clínica (Ambiente Exclusivo)",
    C_NAVY
  );

  const webFeatures: Array<{ title: string; desc: string; highlight?: boolean }> = [
    {
      title: "Prontuário Clínico com Telemetria em Tempo Real",
      desc: "Evolução estruturada, prescrições digitais, anamnese e visualização instantânea da adesão, peso, medidas e rotina registradas pelo paciente no aplicativo.",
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
      title: "Agenda Inteligente Multi-Especialidade",
      desc: "Grades individuais por médico, confirmações, histórico de comparecimento, encaixes e visão consolidada para recepção e coordenação.",
    },
    {
      title: "Gestão de Equipe e Perfis de Acesso (RBAC)",
      desc: "Permissões granulares por perfil (Médico, Recepção/Secretária, Equipe Multidisciplinar e Diretoria), protegendo o sigilo clínico em cada tela.",
    },
    {
      title: "Exames Laboratoriais Inteligentes & Laudos Comparativos",
      desc: "+125 exames catalogados e 7 laudos estruturados com cálculo automático de HOMA-IR, HOMA-Beta, Não-HDL e razão TG/HDL; digitação ultrarrápida sem mouse, placar evolutivo, gráfico histórico em 1 clique e geração de PDF comparativo profissional.",
      highlight: true,
    },
    {
      title: "Exportação Completa de Dados & Portabilidade (LGPD)",
      desc: "Exportação estruturada e sob demanda da base de pacientes, prontuários e históricos, assegurando 100% de autonomia e conformidade legal.",
    },
    {
      title: "Importador Oficial Padrão iClinic (3 passos guiados)",
      desc: "Assistente nativo para migrar pacientes e cadastros do padrão iClinic em 3 etapas guiadas com pré-validação, acelerando a virada de chave.",
    },
    {
      title: "Auditoria de Acessos Imutável (LGPD & CFM)",
      desc: "Registro cronológico inalterável de quem acessou, alterou ou exportou cada prontuário (usuário, data/hora e ação), elevando a blindagem jurídica da clínica.",
    },
  ];

  for (const feat of webFeatures) {
    const descLines = wrapLines(feat.desc, fontRegular, 8.2, CONTENT_WIDTH - 24);
    const boxH = descLines.length * 11 + 22;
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
      size: 8.8,
      font: fontBold,
      color: feat.highlight ? C_EMERALD_DARK : C_NAVY,
    });

    if (feat.highlight) {
      const tagTxt = "DIFERENCIAL FRdoc 2.0";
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
        y: y - 24 - idx * 11,
        size: 8.2,
        font: fontRegular,
        color: C_SLATE_700,
      });
    });

    y -= boxH + (feat.highlight ? 6 : 2);
  }

  y -= 6;

  // Sub-bloco B: Aplicativo Web Instalável (PWA) para Pacientes
  drawSubBlockHeader(
    "B",
    "Aplicativo Web Instalável (PWA) para Pacientes (Android e iPhone)",
    C_EMERALD
  );

  const appItems: Array<[string, string]> = [
    [
      "Acesso direto: CPF e data de nascimento",
      "Entrada direta pelo link exclusivo da clínica usando apenas CPF e data de nascimento — sem senhas complexas, facilitando a adesão desde o primeiro acesso.",
    ],
    [
      "Instalável na tela inicial com sua marca",
      "Instalação imediata na tela inicial do celular no primeiro acesso (Android e iPhone), com o ícone e a identidade da clínica, abrindo em tela cheia, leve e sempre atualizado.",
    ],
    [
      "Rotina clínica e canal direto no bolso",
      "Acesso imediato a prescrições, dietas, registros de glicemia, metas, laudos comparativos e contato ágil com a recepção para retornos e continuidade do tratamento.",
    ],
    [
      "100% Web, sem depender de lojas",
      "Compatível com Android e iPhone sem depender de lojas ou contas de desenvolvedor: atualizações automáticas para todos os pacientes e zero burocracia técnica.",
    ],
  ];

  const appColW = (CONTENT_WIDTH - 10) / 2;
  for (let r = 0; r < 2; r++) {
    const rowItems = [appItems[r * 2], appItems[r * 2 + 1]];
    const wrappedDescs = rowItems.map(([, d]) =>
      wrapLines(d, fontRegular, 7.9, appColW - 18)
    );
    const maxDescLines = Math.max(...wrappedDescs.map((l) => l.length));
    const appCardH = Math.max(54, 28 + maxDescLines * 10 + 6);

    ensureSpace(appCardH + 8);
    for (let c = 0; c < 2; c++) {
      const [t] = rowItems[c];
      const lines = wrappedDescs[c];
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
        size: 8.5,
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
    }
    y -= appCardH + 8;
  }

  y -= 4;

  // Sub-bloco C: Infraestrutura Dedicada Gerenciada
  drawSubBlockHeader(
    "C",
    "Infraestrutura Dedicada Gerenciada (Cobrança Mensal Unificada)",
    C_CYAN
  );

  const infraItems: Array<[string, string]> = [
    [
      "Banco de dados e instância isolados (Single-Tenant)",
      "Cada clínica opera em ambiente próprio com subdomínio exclusivo (suaclinica.frdoc.com.br), sem mistura de bancos de dados com terceiros.",
    ],
    [
      "Gestão técnica completa (tudo incluso)",
      "Hospedagem dedicada, SSL, backups diários, monitoramento, atualizações e suporte em mensalidade unificada (um único boleto mensal).",
    ],
  ];

  ensureSpace(68);
  infraItems.forEach(([t, d], idx) => {
    const ix = MARGIN_X + idx * (appColW + 10);
    page.drawRectangle({
      x: ix,
      y: y - 60,
      width: appColW,
      height: 60,
      color: C_CYAN_BG,
      borderColor: C_BORDER,
      borderWidth: 0.7,
    });
    page.drawText(sanitizeWinAnsi(t), {
      x: ix + 10,
      y: y - 14,
      size: 8.4,
      font: fontBold,
      color: C_NAVY,
    });
    const lines = wrapLines(d, fontRegular, 7.9, appColW - 18);
    lines.slice(0, 4).forEach((ln, lIdx) => {
      page.drawText(ln, {
        x: ix + 10,
        y: y - 26 - lIdx * 10,
        size: 7.9,
        font: fontRegular,
        color: C_SLATE_700,
      });
    });
  });
  y -= 72;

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
      title: "Provisionamento de Infraestrutura Dedicada",
      desc: "Criação do ambiente isolado, banco de dados exclusivo, subdomínio oficial com SSL, política de backups automáticos e contas iniciais de acesso.",
    },
    {
      step: "02",
      title: "Personalização da Clínica",
      desc: "Aplicação da marca (painel web, ícone e identidade do aplicativo PWA e cabeçalhos de receitas/laudos/PDFs), cadastro de perfis (RBAC), especialidades, agendas e pacotes de acompanhamento.",
    },
    {
      step: "03",
      title: "Treinamento Prático por Perfil",
      desc: "Sessões ao vivo direcionadas: (a) Recepção & Administração (agenda, pacotes, ativação de pacientes) e (b) Equipe Médica (prontuário, telemetria, dietas e módulo de Exames Laboratoriais Inteligentes & Laudos Comparativos).",
    },
    {
      step: "04",
      title: "Material de Ativação para Pacientes",
      desc: "Roteiro pronto de WhatsApp e guia rápido para orientar o paciente a acessar pelo link da clínica com CPF + data de nascimento e fixar o ícone do aplicativo na tela inicial do celular (Android e iPhone).",
    },
  ];

  for (const st of turnkeySteps) {
    const lines = wrapLines(st.desc, fontRegular, 8.3, CONTENT_WIDTH - 46);
    const stepH = Math.max(38, lines.length * 11 + 18);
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
      size: 9,
      font: fontBold,
      color: C_NAVY,
    });
    lines.forEach((ln, idx) => {
      page.drawText(ln, {
        x: MARGIN_X + 40,
        y: y - 25 - idx * 11,
        size: 8.3,
        font: fontRegular,
        color: C_SLATE_700,
      });
    });

    y -= stepH + 6;
  }

  // =========================================================================
  // SEÇÃO 4 — INVESTIMENTO — TABELA COMERCIAL (COBRANÇA MENSAL UNIFICADA)
  // =========================================================================
  addPage();
  drawSectionHeading(
    "04",
    "Investimento — Tabela Comercial (Cobrança Mensal Unificada)",
    "Assinatura mensal recorrente com tudo incluso (painel web, aplicativo web instalável PWA, servidor dedicado, backups e suporte) em um único boleto mensal, sem cobranças avulsas."
  );

  // Banner Regra Transparente de Cobrança
  const ruleText =
    "Regra de Cobrança Transparente: a mensalidade considera exclusivamente a quantidade de médicos com agenda ativa no sistema. Secretárias, recepção, equipe de apoio administrativo e diretoria são sempre inclusas sem custo adicional.";
  const ruleLines = wrapLines(ruleText, fontRegular, 8.4, CONTENT_WIDTH - 24);
  const ruleH = ruleLines.length * 11.5 + 14;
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
      y: y - 13 - idx * 11.5,
      size: 8.4,
      font: idx === 0 ? fontBold : fontRegular,
      color: C_NAVY,
    });
  });
  y -= ruleH + 12;

  // TABELA PRINCIPAL DE PLANOS (mantida íntegra na página)
  const planosTableH = 22 + TABELA_PLANOS_OFICIAL.length * 28 + 18;
  ensureSpace(planosTableH);

  page.drawText("Tabela Principal de Planos FRdoc 2.0", {
    x: MARGIN_X,
    y,
    size: 9.5,
    font: fontBold,
    color: C_NAVY,
  });
  y -= 13;

  const pCols = [100, 86, 98, 124, CONTENT_WIDTH - 408];
  const pHeaders = [
    "Faixa / Porte",
    "Médicos",
    "Setup (Pag. Único)",
    "Mensalidade Base (Recorrente)",
    "Médico Adicional",
  ];

  // Header da Tabela Principal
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
    const isSelected = row.faixa === proposta.faixa;
    const rowH = 28;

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

    const cells = [
      isSelected ? `${row.nome} (SELECIONADO)` : row.nome,
      row.medicos,
      row.setupLabel,
      row.mensalidadeBaseLabel,
      row.adicionalMedicoLabel,
    ];

    let cx = MARGIN_X;
    cells.forEach((val, cIdx) => {
      const f = isSelected || cIdx === 0 ? fontBold : fontRegular;
      const col = isSelected && cIdx === 0 ? C_EMERALD_DARK : C_NAVY;
      page.drawText(sanitizeWinAnsi(val), {
        x: cx + 6,
        y: y - 17,
        size: cIdx === 0 && isSelected ? 7.4 : 7.8,
        font: f,
        color: col,
      });
      cx += pCols[cIdx];
    });

    y -= rowH;
  });

  y -= 14;

  // TABELA REFERÊNCIA RÁPIDA POR QUANTIDADE DE MÉDICOS (1 a 15 médicos — 2 colunas lado a lado, sem cortes!)
  const refRows = getReferenciaMedicosTable();
  const leftRef = refRows.slice(0, 8); // 1..8
  const rightRef = refRows.slice(8, 15); // 9..15
  const refBlockH = 16 + 18 + 8 * 17 + 12;
  ensureSpace(refBlockH);

  page.drawText("Referência Rápida por Quantidade de Médicos Ativos (1 a 15 médicos)", {
    x: MARGIN_X,
    y,
    size: 9.5,
    font: fontBold,
    color: C_NAVY,
  });
  y -= 13;

  const halfGap = 12;
  const halfW = (CONTENT_WIDTH - halfGap) / 2;
  const drawHalfRefTable = (
    startX: number,
    startY: number,
    rowsData: typeof refRows
  ) => {
    let curY = startY;
    const hH = 18;
    const rCols = [52, 54, 72, halfW - 178];

    page.drawRectangle({
      x: startX,
      y: curY - hH,
      width: halfW,
      height: hH,
      color: C_NAVY_LIGHT,
    });

    const headers = ["Médicos", "Faixa", "Mensalidade", "Média/Méd."];
    let hx = startX;
    headers.forEach((h, i) => {
      page.drawText(sanitizeWinAnsi(h), {
        x: hx + 6,
        y: curY - 12.5,
        size: 7.4,
        font: fontBold,
        color: C_WHITE,
      });
      hx += rCols[i];
    });
    curY -= hH;

    rowsData.forEach((item, idx) => {
      const rH = 16.5;
      const isExact = item.medicos === proposta.quantidadeMedicos;
      page.drawRectangle({
        x: startX,
        y: curY - rH,
        width: halfW,
        height: rH,
        color: isExact ? C_EMERALD_BG : idx % 2 === 1 ? C_BG_SOFT : C_WHITE,
        borderColor: isExact ? C_EMERALD : C_BORDER,
        borderWidth: isExact ? 0.9 : 0.5,
      });

      const vals = [
        `${item.medicos} ${item.medicos === 1 ? "méd." : "méds."}`,
        item.faixaLabel,
        formatBRL(item.mensalidadeCents),
        formatBRL(item.mediaPorMedicoCents),
      ];

      let rx = startX;
      vals.forEach((v, cIdx) => {
        page.drawText(sanitizeWinAnsi(v), {
          x: rx + 6,
          y: curY - 11.5,
          size: 7.6,
          font: isExact || cIdx === 2 ? fontBold : fontRegular,
          color: isExact ? C_EMERALD_DARK : C_NAVY,
        });
        rx += rCols[cIdx];
      });
      curY -= rH;
    });
  };

  drawHalfRefTable(MARGIN_X, y, leftRef);
  drawHalfRefTable(MARGIN_X + halfW + halfGap, y, rightRef);

  y -= 18 + 8 * 16.5 + 10;

  if (proposta.quantidadeMedicos > 15) {
    ensureSpace(24);
    page.drawText(
      sanitizeWinAnsi(
        `* Faixa Enterprise (${proposta.quantidadeMedicos} médicos): Base R$ 3.970,00 (15 médicos) + ${proposta.quantidadeMedicos - 15} × R$ 140,00 = ${formatBRL(proposta.mensalidadeBase)}/mês.`
      ),
      {
        x: MARGIN_X,
        y,
        size: 8,
        font: fontBold,
        color: C_EMERALD_DARK,
      }
    );
    y -= 14;
  }

  // BLOCO CONDIÇÃO ESPECIAL — CLÍNICA FUNDADORA (em destaque quando ativada)
  if (proposta.clinicaFundadora) {
    const founderH = 92;
    ensureSpace(founderH + 10);

    page.drawRectangle({
      x: MARGIN_X,
      y: y - founderH,
      width: CONTENT_WIDTH,
      height: founderH,
      color: C_EMERALD_BG,
      borderColor: C_EMERALD,
      borderWidth: 1.2,
    });
    page.drawRectangle({
      x: MARGIN_X,
      y: y - founderH,
      width: 5,
      height: founderH,
      color: C_EMERALD,
    });

    page.drawText(
      "CONDIÇÃO ESPECIAL — CLÍNICA FUNDADORA (50% OFF NA IMPLANTAÇÃO)",
      {
        x: MARGIN_X + 15,
        y: y - 16,
        size: 9.5,
        font: fontBold,
        color: C_EMERALD_DARK,
      }
    );

    const fDesc =
      "Benefício exclusivo para clínicas parceiras da etapa fundadora do FRdoc 2.0: 50% de desconto na Taxa de Implantação (Setup Turnkey), com possibilidade de parcelamento em até 3x mediante fidelidade contratual de 12 meses.";
    const fLines = wrapLines(fDesc, fontRegular, 8.2, CONTENT_WIDTH - 28);
    fLines.forEach((fl, idx) => {
      page.drawText(fl, {
        x: MARGIN_X + 15,
        y: y - 30 - idx * 11,
        size: 8.2,
        font: fontRegular,
        color: C_SLATE_700,
      });
    });

    // Comparativo 3 colunas dentro do box Fundadora
    const boxY = y - 62;
    const compW = (CONTENT_WIDTH - 36) / 3;
    const compItems = [
      { label: "Setup Tabela Oficial", val: formatBRL(proposta.setupTabela), color: C_SLATE_500 },
      {
        label: "Benefício Clínica Fundadora",
        val: `-${calc.descontoSetupPercent}% (${formatBRL(calc.descontoSetupCents)})`,
        color: C_EMERALD,
      },
      {
        label: "Setup Final Negociado",
        val: `${formatBRL(proposta.setupFinal)} (${proposta.formaPagamentoSetup})`,
        color: C_NAVY,
      },
    ];

    compItems.forEach((ci, idx) => {
      const bx = MARGIN_X + 15 + idx * (compW + 4);
      page.drawText(sanitizeWinAnsi(ci.label), {
        x: bx,
        y: boxY,
        size: 7.3,
        font: fontBold,
        color: C_SLATE_500,
      });
      page.drawText(sanitizeWinAnsi(ci.val), {
        x: bx,
        y: boxY - 13,
        size: 8.6,
        font: fontBold,
        color: ci.color,
      });
    });

    y -= founderH + 12;
  } else if (
    proposta.setupFinal !== proposta.setupTabela ||
    proposta.mensalidadeFinal !== proposta.mensalidadeBase
  ) {
    // Bloco discreto se houver negociação comercial personalizada sem flag Fundadora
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
        `Setup: de ${formatBRL(proposta.setupTabela)} por ${formatBRL(proposta.setupFinal)} (${proposta.formaPagamentoSetup})  •  Mensalidade: de ${formatBRL(proposta.mensalidadeBase)} por ${formatBRL(proposta.mensalidadeFinal)}/mês`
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

  // BLOCO SERVIÇOS OPCIONAIS SOB DEMANDA (mantido íntegro)
  const optBlockEstimatedH = 20 + SERVICOS_OPCIONAIS_CATALOGO.length * 28 + 16;
  ensureSpace(optBlockEstimatedH);

  page.drawText("Serviços Opcionais Sob Demanda (Contratação Avulsa)", {
    x: MARGIN_X,
    y,
    size: 9.5,
    font: fontBold,
    color: C_NAVY,
  });
  y -= 13;

  SERVICOS_OPCIONAIS_CATALOGO.forEach((cat, idx) => {
    const selected = opcionaisMap.get(cat.id);
    const isIncluded = Boolean(selected);
    const rowH = 26;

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
      y: y - 15.5,
      size: 8.1,
      font: isIncluded ? fontBold : fontRegular,
      color: isIncluded ? C_EMERALD_DARK : C_NAVY,
    });

    const pW = fontBold.widthOfTextAtSize(sanitizeWinAnsi(priceLabel), 8);
    page.drawText(sanitizeWinAnsi(priceLabel), {
      x: A4_WIDTH - MARGIN_X - pW - 10,
      y: y - 15.5,
      size: 8,
      font: isIncluded ? fontBold : fontRegular,
      color: isIncluded ? C_EMERALD_DARK : C_SLATE_500,
    });

    y -= rowH;
  });

  // Opcionais extras customizados fora do catálogo padrão, se existirem
  for (const extra of opcionaisSelecionados) {
    if (SERVICOS_OPCIONAIS_CATALOGO.some((c) => c.id === extra.id)) continue;
    const rowH = 26;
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
      y: y - 15.5,
      size: 8.1,
      font: fontBold,
      color: C_EMERALD_DARK,
    });
    const pW = fontBold.widthOfTextAtSize(sanitizeWinAnsi(priceLabel), 8);
    page.drawText(sanitizeWinAnsi(priceLabel), {
      x: A4_WIDTH - MARGIN_X - pW - 10,
      y: y - 15.5,
      size: 8,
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
    "• Retenção imediata: basta evitar a evasão de apenas 1 a 2 pacientes em acompanhamento mensal ou renovar 1 único pacote de consultas para cobrir integralmente a mensalidade do ecossistema.",
    "• Valor percebido elevado: pacientes que acompanham evolução laboratorial, dieta e glicemia no aplicativo web instalável (PWA) com a identidade da clínica têm aderência superior e maior taxa de indicação espontânea.",
    "• Eficiência médica e de recepção: digitação de exames sem mouse, cálculos automáticos (HOMA-IR, Não-HDL, TG/HDL) e semáforo de pacotes economizam horas semanais de trabalho operacional.",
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

  const roiTitle = `Investimento médio nesta proposta: ${formatBRL(calc.valorMedioPorMedicoCents)}/mês por médico ativo`;
  page.drawText(sanitizeWinAnsi(roiTitle), {
    x: MARGIN_X + 14,
    y: y - 17,
    size: 9.5,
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
    "Transparência jurídica e técnica construída para a realidade de clínicas médicas."
  );

  const condicoes: Array<[string, string]> = [
    [
      "Modelo Single-Tenant SaaS",
      "Infraestrutura dedicada e isolada exclusivamente para a clínica contratante, sem compartilhamento de base de dados com outras clínicas.",
    ],
    [
      "Propriedade dos Dados 100% da Clínica",
      "Todos os dados cadastrais, prontuários, exames e históricos pertencem integralmente à clínica contratante (Controladora nos termos da LGPD).",
    ],
    [
      "Portabilidade Contínua & Trilha de Auditoria (LGPD / CFM)",
      "Exportação completa sob demanda a qualquer momento e registro imutável de acessos para conformidade com LGPD (Lei 13.709/2018) e resoluções do CFM.",
    ],
    [
      "Upgrade de Faixa sem Novo Setup Integral",
      "Ao expandir o corpo clínico, a migração de faixa é realizada de forma fluida com ajuste apenas da mensalidade conforme a tabela oficial vigente, sem cobrança de novo Setup integral.",
    ],
    [
      "Reajuste Anual (IPCA) & Encerramento sem Aprisionamento",
      "Reajuste anual simples pela variação do IPCA. Em caso de encerramento, a clínica mantém garantia contratual de exportação completa de sua base em formato estruturado.",
    ],
    [
      "Prazo de Entrega & Go-Live",
      "De 5 a 10 dias úteis após o aceite desta proposta, assinatura eletrônica do contrato e confirmação do pagamento inicial do Setup.",
    ],
  ];

  for (const [titulo, desc] of condicoes) {
    const dLines = wrapLines(desc, fontRegular, 8.2, CONTENT_WIDTH - 18);
    const itemH = dLines.length * 11 + 16;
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
      size: 8.6,
      font: fontBold,
      color: C_NAVY,
    });
    dLines.forEach((dl, idx) => {
      page.drawText(dl, {
        x: MARGIN_X + 12,
        y: y - 21.5 - idx * 11,
        size: 8.2,
        font: fontRegular,
        color: C_SLATE_700,
      });
    });

    y -= itemH + 3;
  }

  // =========================================================================
  // SEÇÃO 7 — ACEITE DA PROPOSTA E PRÓXIMOS PASSOS
  // =========================================================================
  // Garantir que o Quadro de Aceite + Assinaturas não fiquem órfãos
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

  const setupResumoAceite = proposta.clinicaFundadora
    ? `${formatBRL(proposta.setupFinal)} — Condição Clínica Fundadora (50% OFF sobre ${formatBRL(proposta.setupTabela)}) · Pagamento: ${proposta.formaPagamentoSetup} · Fidelidade 12 meses`
    : `${formatBRL(proposta.setupFinal)} · Forma de pagamento: ${proposta.formaPagamentoSetup}`;

  const mensalidadeResumoAceite = `${formatBRL(proposta.mensalidadeFinal)}/mês · Vencimento todo dia ${String(proposta.diaVencimento).padStart(2, "0")} · Média ${formatBRL(calc.valorMedioPorMedicoCents)}/médico`;

  const aceiteRows: Array<[string, string]> = [
    ["Clínica Contratante", clinicaLinha],
    ["Plano / Faixa Escolhida", `Faixa ${faixaMeta.label} (${faixaMeta.range})`],
    ["Quantidade Inicial de Médicos", `${medicosTexto} (recepção e diretoria inclusas)`],
    ["Implantação / Setup (Pagamento Único)", setupResumoAceite],
    ["Mensalidade (Tudo Incluso)", mensalidadeResumoAceite],
    ["Serviços Opcionais Inclusos", opcionaisResumo],
  ];

  if (proposta.observacoesComerciais?.trim()) {
    aceiteRows.push(["Observações Comerciais", proposta.observacoesComerciais.trim()]);
  }

  // Estima altura total da Seção 7 para evitar cortes feios
  const aceiteCol1 = 178;
  const aceiteCol2 = CONTENT_WIDTH - aceiteCol1;
  const computedAceiteHeights = aceiteRows.map(([, v]) => {
    const lines = wrapLines(v, fontRegular, 8.6, aceiteCol2 - 18);
    return Math.max(22, lines.length * 11.5 + 10);
  });
  const totalAceiteH =
    66 +
    22 +
    computedAceiteHeights.reduce((a, b) => a + b, 0) +
    115;

  ensureSpace(Math.min(totalAceiteH, 360));
  drawSectionHeading(
    "07",
    "Aceite da Proposta e Próximos Passos",
    "Após o aceite, enviamos o contrato eletrônico para assinatura em 1 clique e iniciamos imediatamente o provisionamento."
  );

  // 3 Próximos Passos rápidos
  const nextStepsText =
    "1. Confirmação deste quadro comercial   •   2. Assinatura eletrônica do Contrato SaaS FRdoc 2.0   •   3. Provisionamento, personalização e Go-Live (5 a 10 dias úteis)";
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

  // Cabeçalho do Quadro de Aceite
  const aceiteHeaderH = 22;
  const tableTotalH =
    aceiteHeaderH + computedAceiteHeights.reduce((a, b) => a + b, 0);
  ensureSpace(tableTotalH + 10);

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
    const valLines = wrapLines(val, fontRegular, 8.6, aceiteCol2 - 18);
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
      y: y - 14,
      size: 8.2,
      font: fontBold,
      color: C_SLATE_700,
    });

    valLines.forEach((vl, lIdx) => {
      page.drawText(vl, {
        x: MARGIN_X + aceiteCol1 + 10,
        y: y - 14 - lIdx * 11.5,
        size: 8.6,
        font: idx === 3 || idx === 4 ? fontBold : fontRegular,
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

  // Esquerda: Responsável pela Clínica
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

  // Direita: FRdoc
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
    "FRdoc — Ecossistema Clínico em Infraestrutura Dedicada | frdoc.com.br | contato@frdoc.com.br"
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
      size: 7.4,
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
