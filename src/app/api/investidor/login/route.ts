import { NextResponse } from "next/server";
import { z } from "zod";
import {
  SESSION_COOKIE_NAME,
  getSessionCookieOptions,
  signSessionToken,
} from "@/lib/auth";
import { authenticateInvestorCredentials } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

const investorLoginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Informe um e-mail válido."),
  password: z.string().min(1, "Informe sua senha."),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = investorLoginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Credenciais inválidas." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const result = await authenticateInvestorCredentials(
      parsed.data.email,
      parsed.data.password
    );

    if (!result.ok) {
      if (result.reason === "inactive") {
        return NextResponse.json(
          {
            error:
              "Seu acesso ao Portal do Investidor está desativado. Contate a administração da FRdoc.",
            code: "USER_INACTIVE",
          },
          { status: 403, headers: { "Cache-Control": "no-store" } }
        );
      }

      // Pequeno atraso para mitigar brute force
      await new Promise((resolve) => setTimeout(resolve, 250));
      return NextResponse.json(
        { error: "E-mail ou senha incorretos." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const token = await signSessionToken(result.session);
    const response = NextResponse.json(
      {
        ok: true,
        name: result.session.name,
        role: "INVESTOR",
        defaultRedirect: "/investidor",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch (err) {
    console.error("[api/investidor/login POST] Erro inesperado:", err);
    return NextResponse.json(
      { error: "Não foi possível processar o login no momento." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
