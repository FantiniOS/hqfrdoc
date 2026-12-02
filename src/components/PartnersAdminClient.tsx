"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  MessageCircle,
  Plus,
  Power,
  RefreshCw,
  Search,
  Shield,
  Users,
} from "lucide-react";
import { SlideOverDrawer } from "@/components/SlideOverDrawer";
import { formatBRL, formatDateBR } from "@/lib/format";
import {
  buildPartnerWhatsAppInvite,
  isValidUsername,
  normalizeUsername,
  suggestUsernameFromName,
} from "@/lib/username";

interface ManagedUserRow {
  id: string;
  name: string;
  username: string;
  email?: string | null;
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

interface InviteModalState {
  mode: "created" | "reset" | "resend";
  name: string;
  username: string;
  password: string | null;
}

function generateStrongPassword(length = 10): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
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

  // Drawer de Novo Parceiro (apenas 3 campos: Nome completo, Nome de usuário e Senha inicial)
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Drawer de Redefinição de Senha
  const [resetTarget, setResetTarget] = useState<ManagedUserRow | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Modal pós-cadastro / pós-redefinição com convite automático de WhatsApp
  const [inviteModal, setInviteModal] = useState<InviteModalState | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Toggle Ativo/Inativo
  const [togglingId, setTogglingId] = useState<string | null>(null);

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
        u.name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q)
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

  const normalizedPreview = useMemo(
    () => normalizeUsername(newUsername),
    [newUsername]
  );

  const inviteMessage = useMemo(() => {
    if (!inviteModal) return "";
    return buildPartnerWhatsAppInvite({
      name: inviteModal.name,
      username: inviteModal.username,
      password: inviteModal.password,
    });
  }, [inviteModal]);

  const whatsappUrl = useMemo(() => {
    if (!inviteMessage) return "https://wa.me/";
    return `https://wa.me/?text=${encodeURIComponent(inviteMessage)}`;
  }, [inviteMessage]);

  async function handleCopyInviteMessage() {
    if (!inviteMessage) return;
    try {
      await navigator.clipboard.writeText(inviteMessage);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2500);
    } catch {
      // Fallback silencioso
    }
  }

  function openCreateDrawer() {
    setNewName("");
    setNewUsername("");
    setUsernameEdited(false);
    setNewPassword(generateStrongPassword(10));
    setCreateError(null);
    setCreateOpen(true);
  }

  function handleNameChange(value: string) {
    setNewName(value);
    if (!usernameEdited) {
      setNewUsername(suggestUsernameFromName(value));
    }
  }

  function handleUsernameChange(value: string) {
    setUsernameEdited(true);
    setNewUsername(value);
  }

  async function handleCreatePartner(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);

    const finalUsername = normalizeUsername(newUsername);
    if (!isValidUsername(finalUsername)) {
      setCreateError(
        "Nome de usuário inválido. Use 3 a 40 caracteres (letras minúsculas, números, ponto, hífen ou underline), sem espaços ou acentos."
      );
      return;
    }

    setCreating(true);
    try {
      const passwordToSave = newPassword;
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newName.trim(),
          username: finalUsername,
          password: passwordToSave,
          role: "PARCEIRO",
          ativo: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCreateError(data.error ?? "Erro ao cadastrar parceiro.");
        return;
      }

      const savedName = data.user?.name ?? newName.trim();
      const savedUsername = data.user?.username ?? finalUsername;

      setCreateOpen(false);
      setCopiedInvite(false);
      setInviteModal({
        mode: "created",
        name: savedName,
        username: savedUsername,
        password: passwordToSave,
      });
      setFeedback(
        `Parceiro "${savedName}" (@${savedUsername}) cadastrado com sucesso.`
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
          ? `Acesso de "${user.name}" (@${user.username}) desativado imediatamente.`
          : `Acesso de "${user.name}" (@${user.username}) reativado.`
      );
      await loadUsers();
    } catch {
      setError("Falha de comunicação ao alterar status.");
    } finally {
      setTogglingId(null);
    }
  }

  function openResendInviteModal(user: ManagedUserRow) {
    setCopiedInvite(false);
    setInviteModal({
      mode: "resend",
      name: user.name,
      username: user.username,
      password: null,
    });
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
      const nextPassword = resetPassword;
      const res = await fetch(`/api/users/${resetTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: nextPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResetError(data.error ?? "Erro ao redefinir senha.");
        return;
      }

      const targetName = data.user?.name ?? resetTarget.name;
      const targetUsername = data.user?.username ?? resetTarget.username;

      setResetTarget(null);
      setCopiedInvite(false);
      setInviteModal({
        mode: "reset",
        name: targetName,
        username: targetUsername,
        password: nextPassword,
      });
      setFeedback(
        `Senha de "${targetName}" (@${targetUsername}) redefinida com sucesso.`
      );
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
            Cadastre parceiros comerciais por nome de usuário com convite pronto para WhatsApp e painel restrito (indicações, tabela oficial e comissões 15%).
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
              placeholder="Buscar por nome ou usuário..."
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
          <table className="w-full min-w-[1060px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                <th className="px-4 py-2.5">Nome / Usuário</th>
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
                      Clique em &ldquo;Novo Parceiro&rdquo; para criar o primeiro acesso comercial por nome de usuário.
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
                      <p className="font-mono text-[11px] text-[#64748B]">
                        @{u.username}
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
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {u.role === "PARCEIRO" && (
                          <button
                            type="button"
                            onClick={() => openResendInviteModal(u)}
                            title="Abrir mensagem de convite para WhatsApp sem alterar a senha"
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-[#059669] transition hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3 w-3" />
                            Convite WhatsApp
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openResetDrawer(u)}
                          title={
                            u.role === "PARCEIRO"
                              ? "Gerar ou definir nova senha com hash seguro e abrir mensagem completa no WhatsApp"
                              : "Redefinir senha do usuário"
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
                        >
                          <KeyRound className="h-3 w-3 text-[#64748B]" />
                          {u.role === "PARCEIRO"
                            ? "Redefinir senha e WhatsApp"
                            : "Redefinir Senha"}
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

      {/* Drawer: Cadastrar Novo Parceiro (apenas 3 campos, sem e-mail) */}
      <SlideOverDrawer
        open={createOpen}
        title="Novo Parceiro Comercial"
        subtitle="Preencha os 3 campos abaixo para liberar o acesso e gerar o convite pronto para WhatsApp."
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
              Cadastrar e Gerar Convite
            </button>
          </div>
        }
      >
        <form
          id="create-partner-form"
          onSubmit={handleCreatePartner}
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
              autoFocus
              value={newName}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="Ex.: Mariana Silva"
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-[#0F172A]">
                Nome de usuário (username) *
              </label>
              {usernameEdited && newName.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setUsernameEdited(false);
                    setNewUsername(suggestUsernameFromName(newName));
                  }}
                  className="text-[11px] font-medium text-[#059669] hover:underline"
                >
                  Sugerir do nome
                </button>
              )}
            </div>
            <input
              type="text"
              required
              value={newUsername}
              onChange={(e) => handleUsernameChange(e.target.value)}
              onBlur={() => setNewUsername((prev) => normalizeUsername(prev))}
              placeholder="Ex.: mariana.silva"
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
            />
            <p className="mt-1 text-[11px] text-[#64748B]">
              Preenchido automaticamente em minúsculas e sem acentos.
              {normalizedPreview && (
                <>
                  {" "}
                  Login:{" "}
                  <span className="font-mono font-medium text-[#0F172A]">
                    {normalizedPreview}
                  </span>
                </>
              )}
            </p>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-[#0F172A]">
                Senha Inicial * (mín. 8 caracteres)
              </label>
              <button
                type="button"
                onClick={() => setNewPassword(generateStrongPassword(10))}
                className="text-[11px] font-medium text-[#059669] hover:underline"
              >
                Gerar nova
              </button>
            </div>
            <input
              type="text"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
            />
            <p className="mt-1 text-[11px] text-[#64748B]">
              Ao salvar, a mensagem pronta de WhatsApp já aparecerá preenchida
              com o nome, usuário e senha para envio em 1 clique.
            </p>
          </div>
        </form>
      </SlideOverDrawer>

      {/* Drawer: Redefinir Senha e Enviar WhatsApp */}
      <SlideOverDrawer
        open={Boolean(resetTarget)}
        title={`Redefinir senha e WhatsApp — ${resetTarget?.name ?? ""}`}
        subtitle={
          resetTarget
            ? `@${resetTarget.username} · Salva apenas com hash seguro (scrypt)`
            : ""
        }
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
              Salvar senha e abrir WhatsApp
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
                Gerar senha forte
              </button>
            </div>
            <input
              type="text"
              required
              minLength={8}
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              placeholder="Digite ou gere uma senha forte"
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-sm text-[#0F172A] outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
            />
            <p className="mt-1 text-[11px] text-[#64748B]">
              Você pode manter a senha forte gerada automaticamente ou digitar
              uma senha manual.
            </p>
          </div>

          <p className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-[11px] text-[#64748B]">
            A senha é armazenada no banco apenas como hash criptografado
            (nunca em texto puro). Ao salvar, a senha anterior deixa de
            funcionar e o modal com a mensagem completa de WhatsApp abre
            automaticamente.
          </p>
        </form>
      </SlideOverDrawer>

      {/* Modal de Convite WhatsApp (só fecha ao clicar explicitamente em "Fechar") */}
      {inviteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="whatsapp-invite-modal-title"
        >
          <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xl">
            {/* Cabeçalho do Modal */}
            <div className="flex items-start gap-2.5 border-b border-[#E2E8F0] px-5 py-4">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-[#059669]">
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <div>
                <h2
                  id="whatsapp-invite-modal-title"
                  className="text-sm font-semibold text-[#0F172A]"
                >
                  {inviteModal.mode === "created"
                    ? "Parceiro cadastrado — mensagem pronta para WhatsApp"
                    : inviteModal.mode === "reset"
                      ? "Nova senha salva — mensagem pronta para WhatsApp"
                      : "Convite WhatsApp — sem alteração de senha"}
                </h2>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  Copie ou abra diretamente no WhatsApp para enviar a{" "}
                  <strong className="text-[#0F172A]">
                    {inviteModal.name}
                  </strong>
                  .
                </p>
              </div>
            </div>

            {/* Corpo do Modal */}
            <div className="space-y-4 overflow-y-auto px-5 py-4">
              <div className="grid grid-cols-1 gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 sm:grid-cols-3">
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-wide text-[#64748B]">
                    Parceiro
                  </p>
                  <p className="mt-0.5 truncate text-xs font-semibold text-[#0F172A]">
                    {inviteModal.name}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-wide text-[#64748B]">
                    Usuário
                  </p>
                  <p className="mt-0.5 truncate font-mono text-xs font-semibold text-[#0F172A]">
                    {inviteModal.username}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-wide text-[#64748B]">
                    {inviteModal.password ? "Senha inicial" : "Senha"}
                  </p>
                  {inviteModal.password ? (
                    <p className="mt-0.5 truncate font-mono text-xs font-semibold text-[#059669]">
                      {inviteModal.password}
                    </p>
                  ) : (
                    <p className="mt-0.5 truncate text-xs font-medium text-[#64748B]">
                      Mantida (não alterada)
                    </p>
                  )}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-medium text-[#0F172A]">
                    Mensagem automática para WhatsApp
                  </span>
                  {copiedInvite && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#059669]">
                      <Check className="h-3 w-3" />
                      Copiado!
                    </span>
                  )}
                </div>
                <pre className="max-h-72 overflow-y-auto rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 font-sans text-xs leading-relaxed whitespace-pre-wrap text-[#0F172A] select-all">
                  {inviteMessage}
                </pre>
              </div>
            </div>

            {/* Rodapé do Modal */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setInviteModal(null)}
                className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
              >
                Fechar
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-[#059669] transition hover:bg-emerald-100"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Abrir no WhatsApp
                  <ExternalLink className="h-3 w-3" />
                </a>

                <button
                  type="button"
                  onClick={() => void handleCopyInviteMessage()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                >
                  {copiedInvite ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Copiado!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar mensagem
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
