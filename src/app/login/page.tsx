"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isExpired = searchParams.get("expired") === "1";
  const isPasswordChanged = searchParams.get("passwordChanged") === "1";
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Não foi possível autenticar.");
        setLoading(false);
        return;
      }

      const rawNext = searchParams.get("next");
      const defaultDest =
        typeof data.defaultRedirect === "string" && data.defaultRedirect
          ? data.defaultRedirect
          : "/";
      const safeNext =
        data.role === "INVESTOR"
          ? "/investidor"
          : data.role === "PARCEIRO"
            ? rawNext &&
              (rawNext.startsWith("/parceiro") ||
                rawNext.startsWith("/propostas")) &&
              !rawNext.startsWith("//")
              ? rawNext
              : defaultDest
            : rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")
              ? rawNext
              : defaultDest;

      router.replace(safeNext);
      router.refresh();
    } catch {
      setError("Falha de conexão com o servidor.");
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-12 text-[#0F172A]">
      <div className="w-full max-w-[380px]">
        <div className="mb-6 flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/frdoc-logo.png"
            alt="FRdoc"
            className="h-8 w-auto object-contain"
          />
          <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#059669]">
            HQ
          </span>
          <span className="text-xs text-[#64748B]">· Administração</span>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6">
          <h1 className="text-sm font-semibold text-[#0F172A]">
            Acessar painel FRdoc HQ
          </h1>
          <p className="mt-1 text-xs text-[#64748B]">
            Acesso restrito para administração e parceiros autorizados.
          </p>

          {isPasswordChanged && !error && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-[#059669]">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#059669]" />
              <span>
                Senha atualizada com sucesso. Entre novamente usando sua nova
                senha.
              </span>
            </div>
          )}

          {isExpired && !isPasswordChanged && !error && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                Sua sessão expirou ou o acesso foi desativado. Faça login
                novamente.
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="username"
                className="mb-1.5 block text-xs font-medium text-[#0F172A]"
              >
                Nome de usuário
              </label>
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                autoFocus
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ex.: fantini ou joao.silva"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder-slate-400 outline-none transition focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-xs font-medium text-[#0F172A]"
              >
                Senha
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 pr-9 text-sm text-[#0F172A] placeholder-slate-400 outline-none transition focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] transition hover:text-[#0F172A]"
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Entrando...
                </>
              ) : (
                "Entrar"
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm text-[#64748B]">
          Carregando...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
