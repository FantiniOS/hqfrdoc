import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";

const PUBLIC_EXACT_PAGES = new Set(["/login"]);
const PUBLIC_EXACT_APIS = new Set(["/api/auth/login", "/api/cron/keep-alive"]);

function isAllowedPublicTokenRoute(pathname: string): boolean {
  // Páginas públicas exclusivas por token criptográfico
  if (/^\/assinar\/[a-zA-Z0-9_-]{16,128}$/.test(pathname)) return true;
  if (/^\/fatura\/[a-zA-Z0-9_-]{16,128}$/.test(pathname)) return true;

  // APIs públicas exclusivas por token criptográfico
  if (/^\/api\/public\/contracts\/[a-zA-Z0-9_-]{16,128}$/.test(pathname)) {
    return true;
  }
  if (/^\/api\/public\/invoices\/[a-zA-Z0-9_-]{16,128}$/.test(pathname)) {
    return true;
  }

  return false;
}

function isPartnerForbiddenApi(pathname: string, method: string): boolean {
  // Provisionamento e gestão multi-tenant na VPS — bloqueio total
  if (pathname.startsWith("/api/plataforma")) return true;

  // Gestão de usuários/parceiros e configurações globais
  if (pathname.startsWith("/api/users")) return true;
  if (pathname.startsWith("/api/settings")) return true;

  // Faturamento global, dashboard, faturas, custos fixos e contratos
  if (pathname.startsWith("/api/dashboard")) return true;
  if (pathname.startsWith("/api/invoices")) return true;
  if (pathname.startsWith("/api/fixed-costs")) return true;
  if (pathname.startsWith("/api/contracts")) return true;
  if (/^\/api\/clinics\/[^/]+\/contract(?:\/|$)/.test(pathname)) return true;
  if (/^\/api\/propostas\/[^/]+\/converter-contrato(?:\/|$)/.test(pathname)) {
    return true;
  }

  // Exclusão de registros bloqueada para parceiros
  if (
    method.toUpperCase() === "DELETE" &&
    (pathname.startsWith("/api/clinics") ||
      pathname.startsWith("/api/propostas"))
  ) {
    return true;
  }

  return false;
}

function isPartnerAllowedPage(pathname: string): boolean {
  if (pathname === "/parceiro" || pathname.startsWith("/parceiro/")) return true;
  if (pathname === "/propostas" || pathname.startsWith("/propostas/")) {
    return true;
  }
  return false;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (
    pathname === "/robots.txt" ||
    pathname === "/icon" ||
    pathname === "/apple-icon"
  ) {
    return NextResponse.next();
  }

  if (PUBLIC_EXACT_APIS.has(pathname) || isAllowedPublicTokenRoute(pathname)) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (PUBLIC_EXACT_PAGES.has(pathname)) {
    if (request.nextUrl.searchParams.get("expired") === "1") {
      const res = NextResponse.next();
      res.cookies.set(SESSION_COOKIE_NAME, "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/",
        maxAge: 0,
      });
      return res;
    }
    if (session) {
      const target =
        session.role === "PARCEIRO" ? "/parceiro/indicacoes" : "/";
      return NextResponse.redirect(new URL(target, request.url));
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    if (!session) {
      return NextResponse.json(
        { error: "Não autenticado." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (
      session.role === "PARCEIRO" &&
      isPartnerForbiddenApi(pathname, request.method)
    ) {
      return NextResponse.json(
        {
          error: "Acesso negado. Permissão exclusiva de Administrador.",
          code: "FORBIDDEN",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.next();
  }

  if (!session) {
    const loginUrl = new URL("/login", request.url);
    const nextPath = `${pathname}${search}`;
    if (
      nextPath !== "/" &&
      nextPath.startsWith("/") &&
      !nextPath.startsWith("//")
    ) {
      loginUrl.searchParams.set("next", nextPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  // Isolamento de páginas no proxy: PARCEIRO só pode acessar suas páginas permitidas
  if (session.role === "PARCEIRO" && !isPartnerAllowedPage(pathname)) {
    return NextResponse.redirect(new URL("/parceiro/indicacoes", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
