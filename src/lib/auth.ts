import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE_NAME = "frdoc_hq_session";
export const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7; // 7 dias

const JWT_ISSUER = "frdoc-hq";
const JWT_AUDIENCE = "frdoc-hq-owner";

export type AppUserRole = "ADMIN" | "PARCEIRO" | "INVESTOR";

export interface SessionPayload {
  sub: string;
  uid: string | null;
  name: string;
  role: AppUserRole;
  isEnvOwner: boolean;
}

export interface SignSessionInput {
  sub: string;
  uid?: string | null;
  name?: string;
  role: AppUserRole;
  isEnvOwner?: boolean;
}

function getJwtSecretBytes(): Uint8Array | null {
  const secret = process.env.HQ_JWT_SECRET?.trim();
  if (!secret || secret.length < 16) {
    return null;
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(
  input: string | SignSessionInput
): Promise<string> {
  const secretBytes = getJwtSecretBytes();
  if (!secretBytes) {
    throw new Error(
      "HQ_JWT_SECRET não configurada ou muito curta (mínimo 16 caracteres)."
    );
  }

  const normalized: SignSessionInput =
    typeof input === "string"
      ? { sub: input, uid: null, name: input, role: "ADMIN", isEnvOwner: true }
      : input;

  return new SignJWT({
    role: normalized.role,
    uid: normalized.uid ?? null,
    name: normalized.name ?? normalized.sub,
    isEnvOwner: Boolean(normalized.isEnvOwner),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setSubject(normalized.sub)
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(secretBytes);
}

export async function verifySessionToken(
  token: string | undefined
): Promise<SessionPayload | null> {
  if (!token) return null;
  const secretBytes = getJwtSecretBytes();
  if (!secretBytes) return null;

  try {
    const { payload } = await jwtVerify(token, secretBytes, {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithms: ["HS256"],
    });

    if (typeof payload.sub !== "string" || !payload.sub) {
      return null;
    }

    const rawRole = typeof payload.role === "string" ? payload.role : "";
    const uid =
      typeof payload.uid === "string" && payload.uid.trim()
        ? payload.uid.trim()
        : null;

    let role: AppUserRole;
    let isEnvOwner: boolean;

    if (rawRole === "INVESTOR") {
      if (!uid) return null;
      role = "INVESTOR";
      isEnvOwner = false;
    } else if (rawRole === "PARCEIRO") {
      if (!uid) return null;
      role = "PARCEIRO";
      isEnvOwner = false;
    } else {
      role = "ADMIN";
      // Sessões antigas emitidas com role="owner" ou sem uid continuam válidas como owner ADMIN
      isEnvOwner =
        Boolean(payload.isEnvOwner) || rawRole === "owner" || uid === null;
    }

    const name =
      typeof payload.name === "string" && payload.name.trim()
        ? payload.name.trim()
        : payload.sub;

    return {
      sub: payload.sub,
      uid,
      name,
      role,
      isEnvOwner,
    };
  } catch {
    return null;
  }
}

export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  };
}

export function getClearSessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
}
