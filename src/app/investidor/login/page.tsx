"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";

function InvestorLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isExpired = searchParams.get("expired") === "1";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/investidor/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Não foi possível autenticar.");
        setLoading(false);
        return;
      }

      router.replace("/investidor");
      router.refresh();
    } catch {
      setError("Falha de conexão com o servidor.");
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-12 text-[#0F172A]">
      <div className="w-full max-w-[400px]">
        <div className="mb-6 flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/frdoc-logo.png"
            alt="FRdoc"
            className="h-8 w-auto object-contain"
          />
          <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#059669]">
            PORTAL DO INVESTIDOR
          </span>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xs">
          <h1 className="text-base font-semibold tracking-tight text-[#0F172A]">
            Acesso Exclusivo do Investidor
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[#64748B]">
            Consulte seus aportes, prestação de contas, comprovantes, documentos
            contratuais e evolução operacional do FRdoc.
          </p>

          {isExpired && !error && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                Sua sessão expirou ou o acesso foi encerrado. Entre novamente com
                seu e-mail e senha.
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="investor-email"
                className="mb-1.5 block text-xs font-medium text-[#0F172A]"
              >
                E-mail cadastrado
              </label>
              <input
                id="investor-email"
                name="email"
                type="email"
                autoComplete="email"
                autoFocus
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@dominio.com.br"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] placeholder-slate-400 outline-none transition focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              />
            </div>

            <div>
              <label
                htmlFor="investor-password"
                className="mb-1.5 block text-xs font-medium text-[#0F172A]"
              >
                Senha
              </label>
              <div className="relative">
                <input
                  id="investor-password"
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
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#059669] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Verificando acesso...
                </>
              ) : (
                "Entrar no Portal"
              )}
            </button>
          </form>

          <div className="mt-5 flex items-center gap-2 border-t border-[#E2E8F0] pt-4 text-[11px] text-[#64748B]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#059669]" />
            <span>
              Ambiente confidencial de consulta somente leitura protegido por
              autenticação segura.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function InvestorLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] text-sm text-[#64748B]">
          Carregando portal...
        </div>
      }
    >
      <InvestorLoginForm />
    </Suspense>
  );
}
