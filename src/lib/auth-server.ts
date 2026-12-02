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
 * Autentica tanto o proprietário configurado em .env (HQ_ADMIN_USER / HQ_ADMIN_PASSWORD_HASH)
 * quanto usuários cadastrados na tabela User (ADMIN ou PARCEIRO), bloqueando usuários com ativo = false.
 */
export async function authenticateUserCredentials(
  identifier: string,
  password: string
): Promise<LoginResult> {
  const cleanId = identifier.trim();

  // 1. Primeiro verifica credenciais do proprietário (.env) — garante 100% de compatibilidade com o login atual
  const ownerCheck = await verifyOwnerCredentials(cleanId, password);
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

  // 2. Consulta usuário cadastrado no banco de dados (por username normalizado ou e-mail opcional)
  const normalizedUser = normalizeUsername(cleanId);
  const normalizedEmail = cleanId.toLowerCase();
  const lookupFilters: Array<{ username?: string; email?: string }> = [];
  if (normalizedUser) {
    lookupFilters.push({ username: normalizedUser });
  }
  if (normalizedEmail.includes("@")) {
    lookupFilters.push({ email: normalizedEmail });
  }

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
      console.error("[auth-server] Erro ao consultar tabela User no login:", err);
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

  // Sessão do proprietário (.env) permanece sempre ativa como ADMIN
  if (payload.isEnvOwner || !payload.uid) {
    const expectedUser = process.env.HQ_ADMIN_USER?.trim();
    if (expectedUser && !timingSafeStringEqual(payload.sub, expectedUser)) {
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

export async function requireAdminPageSession(): Promise<VerifiedSession> {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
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
  return session;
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
