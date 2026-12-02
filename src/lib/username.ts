/**
 * Normalização, sugestão e validação de nome de usuário (username)
 * + gerador automático da mensagem de convite via WhatsApp para Parceiros FRdoc HQ.
 */

export const USERNAME_REGEX = /^[a-z0-9][a-z0-9._-]{2,39}$/;

/**
 * Remove acentos, converte para minúsculas e remove espaços/caracteres inválidos.
 */
export function normalizeUsername(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ".")
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/[._-]{2,}/g, ".")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 40);
}

/**
 * Sugere um username limpo a partir do nome completo do parceiro.
 * Ex.: "Mariana da Silva" -> "mariana.silva", "João Paulo" -> "joao.paulo"
 */
export function suggestUsernameFromName(fullName: string): string {
  const cleaned = fullName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ");

  if (!cleaned) return "";

  const stopWords = new Set(["da", "de", "do", "das", "dos", "e"]);
  const rawParts = cleaned.split(" ").filter(Boolean);
  const meaningful = rawParts.filter(
    (part, index) => index === 0 || !stopWords.has(part)
  );
  const parts = meaningful.length > 0 ? meaningful : rawParts;

  let candidate = "";
  if (parts.length === 1) {
    candidate = parts[0];
  } else {
    candidate = `${parts[0]}.${parts[parts.length - 1]}`;
  }

  return normalizeUsername(candidate);
}

export function isValidUsername(username: string): boolean {
  return USERNAME_REGEX.test(username);
}

export function buildPartnerWhatsAppInvite(params: {
  name: string;
  username: string;
  password?: string | null;
}): string {
  const nome = params.name.trim();
  const username = params.username.trim();
  const senhaLine = params.password
    ? `🔑 *Senha inicial:* ${params.password}`
    : "🔑 *Senha:* (utilize a senha informada anteriormente ou solicite uma nova)";

  return [
    `Olá, ${nome}! Tudo bem?`,
    "",
    "Seu acesso exclusivo de Parceiro Comercial ao painel do *FRdoc HQ* já está liberado:",
    "",
    "🔗 *Acesso:* https://hq.frdoc.com.br",
    `👤 *Usuário:* ${username}`,
    senhaLine,
    "",
    "Por lá você acompanha tudo de forma simples e transparente:",
    "• *Minhas Indicações:* clique em 'Nova Indicação' para cadastrar os dados da clínica e deixar o contato oficialmente vinculado ao seu nome.",
    "• *Gerador de Propostas:* gere propostas prontas já com a tabela oficial do FRdoc.",
    "• *Comissões:* acompanhe em tempo real suas clínicas ativas e sua *comissão recorrente de 15%* mês a mês.",
    "• *Minha Senha:* você pode trocar a senha inicial assim que fizer o primeiro acesso.",
    "",
    "Qualquer apoio para entrar ou registrar a primeira indicação, é só me chamar por aqui. Um abraço!",
  ].join("\n");
}
