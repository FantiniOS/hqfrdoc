import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  verifySessionToken,
  type AppUserRole,
  type SessionPayload,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeUsername } from "@/lib/username";

const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };

export interface VerifiedSession extends SessionPayload {
  ativo: boolean;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Gera hash seguro no mesmo padrão de scripts/hash-password.mjs: scrypt:<salt>:<hex>
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = crypto
    .scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS)
    .toString("hex");
  return `scrypt:${salt}:${derivedKey}`;
}

export async function verifyPasswordHash(
  password: string,
  storedHash: string
): Promise<boolean> {
  const trimmed = storedHash.trim();

  // Formato padrão gerado por scripts/hash-password.mjs: scrypt:<salt>:<hex>
  // Também aceita scrypt$<salt>$<hex>
  if (trimmed.startsWith("scrypt:") || trimmed.startsWith("scrypt$")) {
    const separator = trimmed.startsWith("scrypt:") ? ":" : "$";
    const parts = trimmed.split(separator);
    if (parts.length !== 3) return false;
    const [, salt, storedKeyHex] = parts;
    if (!salt || !storedKeyHex) return false;

    const storedBuf = Buffer.from(storedKeyHex, "hex");
    if (storedBuf.length === 0) return false;

    const derived = crypto.scryptSync(
      password,
      salt,
      storedBuf.length || SCRYPT_KEYLEN,
      SCRYPT_PARAMS
    );
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  }

  // Suporte opcional a hashes bcrypt ($2a$, $2b$, $2y$)
  if (/^\$2[aby]\$\d{2}\$/.test(trimmed)) {
    return bcrypt.compare(password, trimmed);
  }

  return false;
}

export async function verifyOwnerCredentials(
  username: string,
  password: string
): Promise<
  | { ok: true; username: string }
  | { ok: false; reason: "misconfigured" | "invalid" }
> {
  const expectedUser = process.env.HQ_ADMIN_USER?.trim();
  const expectedHash = process.env.HQ_ADMIN_PASSWORD_HASH?.trim();

  if (!expectedUser || !expectedHash) {
    return { ok: false, reason: "misconfigured" };
  }

  const userMatches = timingSafeStringEqual(username.trim(), expectedUser);
  const passwordMatches = await verifyPasswordHash(password, expectedHash);

  if (!userMatches || !passwordMatches) {
    return { ok: false, reason: "invalid" };
  }

  return { ok: true, username: expectedUser };
}

export type LoginResult =
  | {
      ok: true;
      session: {
        sub: string;
        uid: string | null;
        name: string;
        role: AppUserRole;
        isEnvOwner: boolean;
      };
    }
  | { ok: false; reason: "misconfigured" | "invalid" | "inactive" };

/**
 * Gera senha aleatória forte no servidor usando CSPRNG.
 */
export function generateStrongPasswordServer(length = 12): string {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*";
  let result = "";
  for (let i = 0; i < length; i++) {
    result += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return result;
}

/**
 * Autentica exclusivamente um Investidor cadastrado na tabela Investor (por e-mail e senha).
 */
export async function authenticateInvestorCredentials(
  emailInput: string,
  password: string
): Promise<LoginResult> {
  const normalizedEmail = emailInput.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes("@")) {
    return { ok: false, reason: "invalid" };
  }

  try {
    const investor = await prisma.investor.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        nome: true,
        email: true,
        passwordHash: true,
        ativo: true,
      },
    });

    if (!investor) {
      return { ok: false, reason: "invalid" };
    }

    const passwordMatches = await verifyPasswordHash(
      password,
      investor.passwordHash
    );
    if (!passwordMatches) {
      return { ok: false, reason: "invalid" };
    }

    if (!investor.ativo) {
      return { ok: false, reason: "inactive" };
    }

    try {
      await prisma.investor.update({
        where: { id: investor.id },
        data: { ultimoAcessoEm: new Date() },
      });
    } catch (updateErr) {
      console.error(
        "[auth-server] Falha ao atualizar ultimoAcessoEm do investidor:",
        updateErr
      );
    }

    return {
      ok: true,
      session: {
        sub: investor.email,
        uid: investor.id,
        name: investor.nome,
        role: "INVESTOR",
        isEnvOwner: false,
      },
    };
  } catch (err) {
    console.error("[auth-server] Erro ao consultar tabela Investor no login:", err);
    return { ok: false, reason: "invalid" };
  }
}

/**
 * Autentica tanto o proprietário configurado em .env (HQ_ADMIN_USER / HQ_ADMIN_PASSWORD_HASH)
 * quanto usuários cadastrados na tabela User (ADMIN ou PARCEIRO) ou Investidores (INVESTOR),
 * bloqueando registros com ativo = false.
 */
export async function authenticateUserCredentials(
  identifier: string,
  password: string
): Promise<LoginResult> {
  const cleanId = identifier.trim();
  const normalizedUser = normalizeUsername(cleanId);
  const lowerId = cleanId.toLowerCase();

  const lookupFilters: Array<{ username?: string; email?: string }> = [];
  if (normalizedUser) {
    lookupFilters.push({ username: normalizedUser });
  }
  if (lowerId && lowerId !== normalizedUser && !lowerId.includes("@")) {
    lookupFilters.push({ username: lowerId });
  }
  if (lowerId.includes("@")) {
    lookupFilters.push({ email: lowerId });
  }

  // 1. Consulta usuário cadastrado no banco de dados (por username ou e-mail).
  // Quando existe registro em User (incluindo o proprietário após alterar a senha pelo painel),
  // o hash salvo no banco tem precedência exclusiva, invalidando a senha antiga do .env.
  let dbLookupFailed = false;
  if (lookupFilters.length > 0) {
    try {
      const dbUser = await prisma.user.findFirst({
        where: { OR: lookupFilters },
        select: {
          id: true,
          name: true,
          username: true,
          email: true,
          passwordHash: true,
          role: true,
          ativo: true,
        },
      });

      if (dbUser) {
        const passwordMatches = await verifyPasswordHash(
          password,
          dbUser.passwordHash
        );
        if (!passwordMatches) {
          return { ok: false, reason: "invalid" };
        }

        if (!dbUser.ativo) {
          return { ok: false, reason: "inactive" };
        }

        return {
          ok: true,
          session: {
            sub: dbUser.username,
            uid: dbUser.id,
            name: dbUser.name,
            role: dbUser.role,
            isEnvOwner: false,
          },
        };
      }
    } catch (err) {
      dbLookupFailed = true;
      console.error("[auth-server] Erro ao consultar tabela User no login:", err);
    }
  }

  // 2. Fallback para credenciais do proprietário configuradas em .env
  // (somente quando não existe registro equivalente em User e a consulta ao banco foi bem-sucedida)
  let ownerCheck:
    | { ok: true; username: string }
    | { ok: false; reason: "misconfigured" | "invalid" } = {
    ok: false,
    reason: "invalid",
  };
  if (!dbLookupFailed) {
    ownerCheck = await verifyOwnerCredentials(cleanId, password);
    if (ownerCheck.ok) {
      return {
        ok: true,
        session: {
          sub: ownerCheck.username,
          uid: null,
          name: ownerCheck.username,
          role: "ADMIN",
          isEnvOwner: true,
        },
      };
    }
  }

  // 3. Fallback unificado: se informar e-mail de investidor no login geral, autentica como INVESTOR
  if (lowerId.includes("@")) {
    const investorCheck = await authenticateInvestorCredentials(
      lowerId,
      password
    );
    if (investorCheck.ok || investorCheck.reason === "inactive") {
      return investorCheck;
    }
  }

  if (ownerCheck.reason === "misconfigured") {
    return { ok: false, reason: "misconfigured" };
  }

  return { ok: false, reason: "invalid" };
}

type SessionResolution =
  | { status: "ok"; session: VerifiedSession }
  | { status: "unauthenticated" }
  | { status: "inactive" };

async function resolveVerifiedSession(): Promise<SessionResolution> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const payload = await verifySessionToken(token);

  if (!payload) {
    return { status: "unauthenticated" };
  }

  // Validação LIVE no banco para sessões de INVESTOR
  if (payload.role === "INVESTOR") {
    if (!payload.uid) {
      return { status: "unauthenticated" };
    }
    try {
      const investor = await prisma.investor.findUnique({
        where: { id: payload.uid },
        select: {
          id: true,
          nome: true,
          email: true,
          ativo: true,
        },
      });

      if (!investor) {
        return { status: "unauthenticated" };
      }

      if (!investor.ativo) {
        return { status: "inactive" };
      }

      return {
        status: "ok",
        session: {
          sub: investor.email,
          uid: investor.id,
          name: investor.nome,
          role: "INVESTOR",
          isEnvOwner: false,
          ativo: investor.ativo,
        },
      };
    } catch (err) {
      console.error("[auth-server] Falha ao validar sessão INVESTOR:", err);
      return { status: "unauthenticated" };
    }
  }

  // Sessão do proprietário (.env) permanece ativa como ADMIN enquanto não existir registro migrado em User
  if (payload.isEnvOwner || !payload.uid) {
    const expectedUser = process.env.HQ_ADMIN_USER?.trim();
    if (expectedUser && !timingSafeStringEqual(payload.sub, expectedUser)) {
      return { status: "unauthenticated" };
    }
    const ownerUsername =
      normalizeUsername(payload.sub) || payload.sub.trim().toLowerCase();
    try {
      const migratedOwner = await prisma.user.findUnique({
        where: { username: ownerUsername },
        select: { id: true },
      });
      if (migratedOwner) {
        return { status: "unauthenticated" };
      }
    } catch (err) {
      console.error(
        "[auth-server] Falha ao verificar sessão do proprietário:",
        err
      );
      return { status: "unauthenticated" };
    }
    return {
      status: "ok",
      session: {
        sub: payload.sub,
        uid: null,
        name: payload.name || payload.sub,
        role: "ADMIN",
        isEnvOwner: true,
        ativo: true,
      },
    };
  }

  // Validação LIVE no banco de dados de `role` e `ativo` para usuários DB (ADMIN / PARCEIRO)
  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: payload.uid },
      select: {
        id: true,
        name: true,
        username: true,
        role: true,
        ativo: true,
      },
    });

    if (!dbUser) {
      return { status: "unauthenticated" };
    }

    if (!dbUser.ativo) {
      return { status: "inactive" };
    }

    return {
      status: "ok",
      session: {
        sub: dbUser.username,
        uid: dbUser.id,
        name: dbUser.name,
        role: dbUser.role,
        isEnvOwner: false,
        ativo: dbUser.ativo,
      },
    };
  } catch (err) {
    console.error("[auth-server] Falha ao validar sessão DB:", err);
    return { status: "unauthenticated" };
  }
}

export async function getServerSession(): Promise<VerifiedSession | null> {
  const res = await resolveVerifiedSession();
  return res.status === "ok" ? res.session : null;
}

export function forbiddenResponse(
  message = "Acesso negado. Permissão exclusiva de Administrador."
): NextResponse {
  return NextResponse.json(
    { error: message, code: "FORBIDDEN" },
    { status: 403, headers: { "Cache-Control": "no-store" } }
  );
}

export async function requireApiSession(): Promise<
  | { session: VerifiedSession; errorResponse: null }
  | { session: null; errorResponse: NextResponse }
> {
  const res = await resolveVerifiedSession();

  if (res.status === "inactive") {
    return {
      session: null,
      errorResponse: NextResponse.json(
        {
          error: "Seu acesso está desativado. Contate o administrador.",
          code: "USER_INACTIVE",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  if (res.status !== "ok") {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: "Sessão expirada ou não autenticada." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  // Isolamento estrito: rotas administrativas/parceiro do HQ nunca aceitam INVESTOR
  if (res.session.role === "INVESTOR") {
    return {
      session: null,
      errorResponse: forbiddenResponse(
        "Acesso negado. Investidores possuem acesso exclusivo ao Portal do Investidor."
      ),
    };
  }

  return { session: res.session, errorResponse: null };
}

export async function requireAdminApiSession(): Promise<
  | { session: VerifiedSession; errorResponse: null }
  | { session: null; errorResponse: NextResponse }
> {
  const auth = await requireApiSession();
  if (auth.errorResponse) return auth;

  if (auth.session.role !== "ADMIN") {
    return {
      session: null,
      errorResponse: forbiddenResponse(
        "Acesso negado. Esta operação é exclusiva para Administradores."
      ),
    };
  }

  return { session: auth.session, errorResponse: null };
}

export async function requireInvestorApiSession(): Promise<
  | { session: VerifiedSession; investorId: string; errorResponse: null }
  | { session: null; investorId: null; errorResponse: NextResponse }
> {
  const res = await resolveVerifiedSession();

  if (res.status === "inactive") {
    return {
      session: null,
      investorId: null,
      errorResponse: NextResponse.json(
        {
          error:
            "Seu acesso ao Portal do Investidor está desativado. Contate o administrador.",
          code: "USER_INACTIVE",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  if (res.status !== "ok") {
    return {
      session: null,
      investorId: null,
      errorResponse: NextResponse.json(
        { error: "Sessão expirada ou não autenticada." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  if (res.session.role !== "INVESTOR" || !res.session.uid) {
    return {
      session: null,
      investorId: null,
      errorResponse: forbiddenResponse(
        "Acesso exclusivo para Investidores autenticados."
      ),
    };
  }

  return {
    session: res.session,
    investorId: res.session.uid,
    errorResponse: null,
  };
}

export async function requireAdminPageSession(): Promise<VerifiedSession> {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }
  if (session.role === "INVESTOR") {
    redirect("/investidor");
  }
  if (session.role !== "ADMIN") {
    redirect("/parceiro/indicacoes");
  }
  return session;
}

export async function requireAuthenticatedPageSession(): Promise<VerifiedSession> {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }
  if (session.role === "INVESTOR") {
    redirect("/investidor");
  }
  return session;
}

export async function requireInvestorPageSession(): Promise<
  VerifiedSession & { uid: string }
> {
  const session = await getServerSession();
  if (!session) {
    redirect("/investidor/login?expired=1");
  }
  if (session.role !== "INVESTOR" || !session.uid) {
    if (session.role === "PARCEIRO") {
      redirect("/parceiro/indicacoes");
    }
    redirect("/investidores");
  }
  return { ...session, uid: session.uid };
}

export function verifyCronAuthorization(request: Request): {
  ok: boolean;
  status: number;
  message: string;
} {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  if (!expectedSecret) {
    return {
      ok: false,
      status: 500,
      message: "CRON_SECRET não configurada no ambiente.",
    };
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const prefix = "Bearer ";
  if (!authHeader.startsWith(prefix)) {
    return {
      ok: false,
      status: 401,
      message: "Header Authorization Bearer ausente ou inválido.",
    };
  }

  const token = authHeader.slice(prefix.length).trim();
  if (!token || !timingSafeStringEqual(token, expectedSecret)) {
    return {
      ok: false,
      status: 401,
      message: "Token de cron inválido.",
    };
  }

  return { ok: true, status: 200, message: "OK" };
}
