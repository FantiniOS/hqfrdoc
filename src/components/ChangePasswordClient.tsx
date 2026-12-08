"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";

const HAS_LETTER_REGEX = /\p{L}/u;
const HAS_NUMBER_REGEX = /\d/;

export function ChangePasswordClient({
  userName,
  userEmail,
}: {
  userName: string;
  userEmail: string;
  isEnvOwner?: boolean;
}) {
  const router = useRouter();
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || redirecting) return;
    setError(null);
    setSuccess(null);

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
        setError(data.error ?? "Não foi possível alterar a senha.");
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setRedirecting(true);
      setSuccess(
        data.message ??
          "Senha alterada com sucesso! Redirecionando para a tela de login..."
      );
      redirectTimerRef.current = setTimeout(() => {
        router.replace("/login?passwordChanged=1");
        router.refresh();
      }, 1200);
    } catch {
      setError("Falha de comunicação com o servidor.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-[#0F172A]">
          Minha Senha
        </h1>
        <p className="text-xs text-[#64748B]">
          Atualize sua senha de acesso ao painel do parceiro FRdoc.
        </p>
      </div>

      <div className="max-w-lg rounded-xl border border-[#E2E8F0] bg-white p-6">
        <div className="mb-5 flex items-center justify-between border-b border-[#E2E8F0] pb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-[#059669]">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#0F172A]">{userName}</p>
              <p className="font-mono-num text-xs text-[#64748B]">{userEmail}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowPasswords((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-[#64748B] hover:text-[#0F172A]"
          >
            {showPasswords ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                Ocultar
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                Mostrar
              </>
            )}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">
              Senha Atual *
            </label>
            <input
              type={showPasswords ? "text" : "password"}
              required
              autoComplete="current-password"
              disabled={saving || redirecting}
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Digite sua senha atual"
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">
              Nova Senha * (mínimo 8 caracteres, letras e números)
            </label>
            <input
              type={showPasswords ? "text" : "password"}
              required
              minLength={8}
              autoComplete="new-password"
              disabled={saving || redirecting}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Digite a nova senha"
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] disabled:bg-slate-50"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">
              Confirmar Nova Senha *
            </label>
            <input
              type={showPasswords ? "text" : "password"}
              required
              minLength={8}
              autoComplete="new-password"
              disabled={saving || redirecting}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repita a nova senha"
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] disabled:bg-slate-50"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-[#059669]" />
              <span>{success}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving || redirecting}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {(saving || redirecting) && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            )}
            {redirecting ? "Redirecionando..." : "Atualizar Senha"}
          </button>
        </form>
      </div>
    </div>
  );
}
