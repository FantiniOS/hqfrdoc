"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  Power,
  RefreshCw,
  Search,
  Shield,
  Users,
} from "lucide-react";
import { SlideOverDrawer } from "@/components/SlideOverDrawer";
import { formatBRL, formatDateBR } from "@/lib/format";

interface ManagedUserRow {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "PARCEIRO";
  ativo: boolean;
  createdAt: string;
  updatedAt: string;
  totalIndicacoes: number;
  totalPropostas: number;
  clinicasAtivasCount: number;
  preCadastroCount: number;
  monthlyCommissionCents: number;
}

function generateStrongPassword(length = 12): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
  let result = "";
  const array = new Uint32Array(length);
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(array);
    for (let i = 0; i < length; i++) {
      result += chars[array[i] % chars.length];
    }
    return result;
  }
  for (let i = 0; i < length; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

export function PartnersAdminClient() {
  const [users, setUsers] = useState<ManagedUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | "PARCEIRO" | "ADMIN">(
    "ALL"
  );

  // Drawer de Novo Parceiro / Usuário
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"PARCEIRO" | "ADMIN">("PARCEIRO");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Drawer de Redefinição de Senha
  const [resetTarget, setResetTarget] = useState<ManagedUserRow | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Toggle Ativo/Inativo
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/users", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error ?? "Erro ao listar usuários e parceiros.");
      }
      setUsers(data.users ?? []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Erro ao carregar usuários e parceiros."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter]);

  const metrics = useMemo(() => {
    const partners = users.filter((u) => u.role === "PARCEIRO");
    const activePartners = partners.filter((u) => u.ativo);
    const totalIndicacoes = partners.reduce(
      (sum, u) => sum + u.totalIndicacoes,
      0
    );
    const totalCommissionCents = partners.reduce(
      (sum, u) => sum + u.monthlyCommissionCents,
      0
    );
    return {
      totalPartners: partners.length,
      activePartners: activePartners.length,
      inactivePartners: partners.length - activePartners.length,
      totalIndicacoes,
      totalCommissionCents,
    };
  }, [users]);

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore
    }
  }

  function openCreateDrawer() {
    setNewName("");
    setNewEmail("");
    setNewPassword(generateStrongPassword(12));
    setNewRole("PARCEIRO");
    setCreateError(null);
    setCreateOpen(true);
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          email: newEmail.trim().toLowerCase(),
          password: newPassword,
          role: newRole,
          ativo: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCreateError(data.error ?? "Erro ao cadastrar usuário.");
        return;
      }
      setCreateOpen(false);
      setFeedback(
        `${newRole === "PARCEIRO" ? "Parceiro" : "Administrador"} "${newName.trim()}" cadastrado com sucesso.`
      );
      await loadUsers();
    } catch {
      setCreateError("Falha de comunicação com o servidor.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(user: ManagedUserRow) {
    setTogglingId(user.id);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ativo: !user.ativo }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao atualizar status do usuário.");
        return;
      }
      setFeedback(
        user.ativo
          ? `Acesso de "${user.name}" desativado imediatamente.`
          : `Acesso de "${user.name}" reativado.`
      );
      await loadUsers();
    } catch {
      setError("Falha de comunicação ao alterar status.");
    } finally {
      setTogglingId(null);
    }
  }

  function openResetDrawer(user: ManagedUserRow) {
    setResetTarget(user);
    setResetPassword(generateStrongPassword(12));
    setResetError(null);
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    setResetting(true);
    try {
      const res = await fetch(`/api/users/${resetTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: resetPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResetError(data.error ?? "Erro ao redefinir senha.");
        return;
      }
      setFeedback(`Senha de "${resetTarget.name}" redefinida com sucesso.`);
      setResetTarget(null);
    } catch {
      setResetError("Falha de comunicação ao redefinir senha.");
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#0F172A]">
            Usuários / Parceiros
          </h1>
          <p className="text-xs text-[#64748B]">
            Cadastre parceiros comerciais com acesso restrito (pré-cadastro, propostas na tabela oficial e extrato de comissões 15%).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadUsers()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#64748B] ${
                loading ? "animate-spin" : ""
              }`}
            />
            Atualizar
          </button>

          <button
            type="button"
            onClick={openCreateDrawer}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo Parceiro
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-xs text-[#64748B]">Parceiros Cadastrados</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-[#0F172A]">
            {metrics.totalPartners}
          </p>
          <p className="text-[11px] text-[#64748B]">
            {metrics.activePartners} ativo(s) · {metrics.inactivePartners}{" "}
            inativo(s)
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-xs text-[#64748B]">Parceiros Ativos</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-[#059669]">
            {metrics.activePartners}
          </p>
          <p className="text-[11px] text-[#64748B]">Com login habilitado</p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-xs text-[#64748B]">Indicações de Parceiros</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-[#0F172A]">
            {metrics.totalIndicacoes}
          </p>
          <p className="text-[11px] text-[#64748B]">Clínicas vinculadas</p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-xs text-[#64748B]">Comissões Mensais (15%)</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-[#0F172A]">
            {formatBRL(metrics.totalCommissionCents)}
          </p>
          <p className="text-[11px] text-[#64748B]">
            Sobre clínicas ativas indicadas
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {feedback}
        </div>
      )}

      {/* Tabela */}
      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome ou e-mail..."
              className="w-full rounded-lg border border-[#E2E8F0] bg-white py-1.5 pr-3 pl-8 text-xs text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669]"
            />
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                { value: "ALL", label: "Todos" },
                { value: "PARCEIRO", label: "Parceiros" },
                { value: "ADMIN", label: "Admins" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setRoleFilter(opt.value)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  roleFilter === opt.value
                    ? "bg-slate-100 text-[#0F172A]"
                    : "text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                <th className="px-4 py-2.5">Usuário / Parceiro</th>
                <th className="px-4 py-2.5">Perfil</th>
                <th className="px-4 py-2.5">Indicações</th>
                <th className="px-4 py-2.5">Comissão 15%/mês</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Cadastro</th>
                <th className="px-4 py-2.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-xs text-[#64748B]"
                  >
                    <Loader2 className="mr-2 inline h-4 w-4 animate-spin text-[#059669]" />
                    Carregando usuários e parceiros...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-14 text-center text-xs text-[#64748B]"
                  >
                    <Users className="mx-auto mb-2 h-7 w-7 text-slate-300" />
                    <p className="font-medium text-[#0F172A]">
                      Nenhum parceiro cadastrado ainda.
                    </p>
                    <p className="mt-1 text-[11px] text-[#64748B]">
                      Clique em &ldquo;Novo Parceiro&rdquo; para criar o primeiro acesso comercial com perfil PARCEIRO.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => (
                  <tr key={u.id} className="transition hover:bg-slate-50/70">
                    <td className="px-4 py-3 align-middle">
                      <p className="text-[13px] font-medium text-[#0F172A]">
                        {u.name}
                      </p>
                      <p className="font-mono-num text-[11px] text-[#64748B]">
                        {u.email}
                      </p>
                    </td>

                    <td className="px-4 py-3 align-middle">
                      {u.role === "ADMIN" ? (
                        <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-[#0F172A]">
                          <Shield className="h-3 w-3 text-[#0F172A]" />
                          ADMIN
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-[#059669]">
                          PARCEIRO
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3 align-middle">
                      <p className="font-mono-num text-xs font-semibold text-[#0F172A]">
                        {u.totalIndicacoes}{" "}
                        {u.totalIndicacoes === 1 ? "clínica" : "clínicas"}
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        {u.clinicasAtivasCount} ativa(s) · {u.preCadastroCount}{" "}
                        pré-cadastro · {u.totalPropostas} prop.
                      </p>
                    </td>

                    <td className="px-4 py-3 align-middle">
                      <p className="font-mono-num text-xs font-semibold text-[#059669]">
                        {formatBRL(u.monthlyCommissionCents)}
                      </p>
                    </td>

                    <td className="px-4 py-3 align-middle">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          u.ativo
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-rose-200 bg-rose-50 text-rose-700"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            u.ativo ? "bg-emerald-500" : "bg-rose-500"
                          }`}
                        />
                        {u.ativo ? "Ativo" : "Inativo"}
                      </span>
                    </td>

                    <td className="px-4 py-3 align-middle font-mono-num text-[11px] text-[#64748B]">
                      {formatDateBR(u.createdAt)}
                    </td>

                    <td className="px-4 py-3 text-right align-middle">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openResetDrawer(u)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
                        >
                          <KeyRound className="h-3 w-3 text-[#64748B]" />
                          Redefinir Senha
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleToggleActive(u)}
                          disabled={togglingId === u.id}
                          className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition disabled:opacity-50 ${
                            u.ativo
                              ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                              : "border-emerald-200 bg-emerald-50 text-[#059669] hover:bg-emerald-100"
                          }`}
                        >
                          {togglingId === u.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Power className="h-3 w-3" />
                          )}
                          {u.ativo ? "Desativar" : "Ativar"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Drawer: Cadastrar Novo Parceiro */}
      <SlideOverDrawer
        open={createOpen}
        title="Novo Parceiro Comercial"
        subtitle="Cria acesso individual com senha criptografada (scrypt) no FRdoc HQ."
        widthClass="max-w-md"
        onClose={() => setCreateOpen(false)}
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="create-partner-form"
              disabled={creating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Cadastrar Acesso
            </button>
          </div>
        }
      >
        <form
          id="create-partner-form"
          onSubmit={handleCreateUser}
          className="space-y-4"
        >
          {createError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {createError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">
              Nome Completo *
            </label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ex.: Mariana Silva"
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">
              E-mail de Acesso *
            </label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="parceiro@empresa.com.br"
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-[#0F172A]">
                Senha Inicial * (mín. 8 caracteres)
              </label>
              <button
                type="button"
                onClick={() => setNewPassword(generateStrongPassword(12))}
                className="text-[11px] font-medium text-[#059669] hover:underline"
              >
                Gerar nova
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    "new_creds",
                    `Acesso FRdoc HQ (Parceiro)\nE-mail: ${newEmail.trim().toLowerCase()}\nSenha inicial: ${newPassword}`
                  )
                }
                title="Copiar credenciais para enviar ao parceiro"
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-xs font-medium text-[#0F172A] hover:bg-slate-100"
              >
                {copiedKey === "new_creds" ? (
                  <Check className="h-3.5 w-3.5 text-[#059669]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[#64748B]" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">
              Perfil de Acesso
            </label>
            <select
              value={newRole}
              onChange={(e) =>
                setNewRole(e.target.value as "PARCEIRO" | "ADMIN")
              }
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
            >
              <option value="PARCEIRO">
                PARCEIRO (Painel restrito: Indicações, Propostas e Comissões 15%)
              </option>
              <option value="ADMIN">ADMIN (Acesso administrativo completo)</option>
            </select>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Drawer: Redefinir Senha */}
      <SlideOverDrawer
        open={Boolean(resetTarget)}
        title={`Redefinir Senha — ${resetTarget?.name ?? ""}`}
        subtitle={resetTarget?.email ?? ""}
        widthClass="max-w-md"
        onClose={() => setResetTarget(null)}
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="reset-password-form"
              disabled={resetting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {resetting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Salvar Nova Senha
            </button>
          </div>
        }
      >
        <form
          id="reset-password-form"
          onSubmit={handleResetPassword}
          className="space-y-4"
        >
          {resetError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {resetError}
            </div>
          )}

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-[#0F172A]">
                Nova Senha Inicial * (mín. 8 caracteres)
              </label>
              <button
                type="button"
                onClick={() => setResetPassword(generateStrongPassword(12))}
                className="text-[11px] font-medium text-[#059669] hover:underline"
              >
                Gerar nova
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                required
                minLength={8}
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                className="flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
              <button
                type="button"
                onClick={() =>
                  void copyText(
                    "reset_creds",
                    `Nova senha FRdoc HQ\nE-mail: ${resetTarget?.email ?? ""}\nSenha: ${resetPassword}`
                  )
                }
                title="Copiar nova senha"
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-xs font-medium text-[#0F172A] hover:bg-slate-100"
              >
                {copiedKey === "reset_creds" ? (
                  <Check className="h-3.5 w-3.5 text-[#059669]" />
                ) : (
                  <Copy className="h-3.5 w-3.5 text-[#64748B]" />
                )}
              </button>
            </div>
          </div>

          <p className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11px] text-[#64748B]">
            Ao salvar, a senha anterior deixa de funcionar imediatamente. Envie a nova senha ao parceiro para que ele possa acessar e alterá-la em &ldquo;Minha Senha&rdquo;.
          </p>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
