"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
} from "lucide-react";

const HAS_LETTER_REGEX = /\p{L}/u;
const HAS_NUMBER_REGEX = /\d/;

export function SecurityPasswordCard() {
  const router = useRouter();
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [saving, setSaving] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving || redirecting) return;

    setError(null);
    setSuccess(null);

    if (!currentPassword) {
      setError("Informe sua senha atual.");
      return;
    }

    if (newPassword.length < 8) {
      setError("A nova senha deve ter no mínimo 8 caracteres.");
      return;
    }

    if (!HAS_LETTER_REGEX.test(newPassword) || !HAS_NUMBER_REGEX.test(newPassword)) {
      setError("A nova senha deve conter letras e números.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("A confirmação da nova senha não confere.");
      return;
    }

    if (newPassword === currentPassword) {
      setError("A nova senha deve ser diferente da senha atual.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/auth/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Não foi possível atualizar a senha.");
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setShowCurrent(false);
      setShowNew(false);
      setShowConfirm(false);
      setRedirecting(true);
      setSuccess(
        data.message ??
          "Senha atualizada com sucesso. Redirecionando para a tela de login..."
      );

      redirectTimerRef.current = setTimeout(() => {
        router.replace("/login?passwordChanged=1");
        router.refresh();
      }, 1200);
    } catch {
      setError("Falha de comunicação com o servidor. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  const busy = saving || redirecting;

  return (
    <section
      id="seguranca"
      className="scroll-mt-6 rounded-xl border border-slate-200 bg-white p-5"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Segurança &amp; Alteração de Senha
            </h2>
            <p className="text-xs text-[#64748B]">
              Atualize a senha de acesso da sua conta autenticada no back-office FRdoc HQ.
            </p>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            {saving
              ? "Atualizando..."
              : redirecting
                ? "Redirecionando..."
                : "Atualizar Senha"}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label
              htmlFor="hq-current-password"
              className="mb-1 block text-xs font-medium text-[#0F172A]"
            >
              Senha Atual
            </label>
            <div className="relative">
              <input
                id="hq-current-password"
                name="currentPassword"
                type={showCurrent ? "text" : "password"}
                autoComplete="current-password"
                required
                disabled={busy}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Digite sua senha atual"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 pr-9 text-xs text-[#0F172A] placeholder-slate-400 outline-none transition focus:border-[#059669] disabled:bg-slate-50 disabled:opacity-70"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((prev) => !prev)}
                disabled={busy}
                aria-label={showCurrent ? "Ocultar senha atual" : "Mostrar senha atual"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] transition hover:text-[#0F172A] disabled:opacity-50"
              >
                {showCurrent ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="hq-new-password"
              className="mb-1 block text-xs font-medium text-[#0F172A]"
            >
              Nova Senha
            </label>
            <div className="relative">
              <input
                id="hq-new-password"
                name="newPassword"
                type={showNew ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
                disabled={busy}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mínimo 8 caracteres"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 pr-9 text-xs text-[#0F172A] placeholder-slate-400 outline-none transition focus:border-[#059669] disabled:bg-slate-50 disabled:opacity-70"
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                disabled={busy}
                aria-label={showNew ? "Ocultar nova senha" : "Mostrar nova senha"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] transition hover:text-[#0F172A] disabled:opacity-50"
              >
                {showNew ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="hq-confirm-password"
              className="mb-1 block text-xs font-medium text-[#0F172A]"
            >
              Confirmar Nova Senha
            </label>
            <div className="relative">
              <input
                id="hq-confirm-password"
                name="confirmPassword"
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
                disabled={busy}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repita a nova senha"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 pr-9 text-xs text-[#0F172A] placeholder-slate-400 outline-none transition focus:border-[#059669] disabled:bg-slate-50 disabled:opacity-70"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                disabled={busy}
                aria-label={
                  showConfirm
                    ? "Ocultar confirmação de senha"
                    : "Mostrar confirmação de senha"
                }
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] transition hover:text-[#0F172A] disabled:opacity-50"
              >
                {showConfirm ? (
                  <EyeOff className="h-3.5 w-3.5" />
                ) : (
                  <Eye className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>

        <p className="text-[11px] text-[#64748B]">
          Requisitos mínimos: pelo menos 8 caracteres, combinando letras e números, diferente da senha atual. Por segurança, sua sessão será encerrada após a atualização para um novo login.
        </p>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-medium text-[#059669]"
          >
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#059669]" />
            <span>{success}</span>
          </div>
        )}
      </form>
    </section>
  );
}
