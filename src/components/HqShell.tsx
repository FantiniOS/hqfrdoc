"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  Building2,
  FileText,
  KeyRound,
  Landmark,
  LayoutDashboard,
  Loader2,
  LogOut,
  Percent,
  Receipt,
  Server,
  Settings,
  Users,
} from "lucide-react";
import type { AppUserRole } from "@/lib/auth";

const ADMIN_NAV_ITEMS = [
  { href: "/", label: "Visão Geral", icon: LayoutDashboard },
  { href: "/clinicas", label: "Clínicas", icon: Building2 },
  { href: "/propostas", label: "Propostas", icon: FileText },
  { href: "/financeiro", label: "Financeiro", icon: Receipt },
  { href: "/investidores", label: "Investidores", icon: Landmark },
  { href: "/parceiros", label: "Usuários / Parceiros", icon: Users },
  { href: "/infraestrutura", label: "Infraestrutura", icon: Server },
  { href: "/configuracoes", label: "Configurações", icon: Settings },
] as const;

const PARTNER_NAV_ITEMS = [
  { href: "/parceiro/indicacoes", label: "Minhas Indicações", icon: Building2 },
  { href: "/propostas", label: "Gerador de Propostas", icon: FileText },
  { href: "/parceiro/comissoes", label: "Comissões (15%)", icon: Percent },
  { href: "/parceiro/senha", label: "Minha Senha", icon: KeyRound },
] as const;

export function HqShell({
  username,
  role,
  children,
}: {
  username: string;
  role: AppUserRole;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  const isPartner = role === "PARCEIRO";
  const navItems = isPartner ? PARTNER_NAV_ITEMS : ADMIN_NAV_ITEMS;
  const homeHref = isPartner ? "/parceiro/indicacoes" : "/";
  const passwordHref = isPartner ? "/parceiro/senha" : "/configuracoes#seguranca";

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  function isItemActive(href: string): boolean {
    if (href === "/") return pathname === "/";
    if (href === "/clinicas") {
      return pathname.startsWith("/clinicas") || pathname.startsWith("/clinics");
    }
    if (href === "/financeiro") {
      return (
        pathname.startsWith("/financeiro") || pathname.startsWith("/pagamentos")
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Navegação Lateral Enxuta (Desktop) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col border-r border-[#E2E8F0] bg-white md:flex">
        <div className="flex h-14 items-center border-b border-[#E2E8F0] px-5">
          <Link href={homeHref} className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/frdoc-logo.png"
              alt="FRdoc"
              className="h-6 w-auto object-contain"
            />
            <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#059669]">
              {isPartner ? "PARCEIRO" : "HQ"}
            </span>
          </Link>
        </div>

        <nav aria-label="Menu principal" className="flex-1 space-y-0.5 px-3 py-4">
          {navItems.map((item) => {
            const active = isItemActive(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition ${
                  active
                    ? "bg-slate-100/90 text-[#0F172A]"
                    : "text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? "text-[#059669]" : "text-slate-400"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#E2E8F0] p-3">
          <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5">
            <Link
              href={passwordHref}
              title="Alterar minha senha"
              aria-label={`Alterar minha senha (${username})`}
              className="group flex min-w-0 items-center gap-2 rounded-md px-1.5 py-1 text-xs transition hover:bg-slate-100"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#059669]" />
              <span className="truncate font-medium text-[#0F172A] transition group-hover:text-[#059669]">
                {username}
              </span>
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              title="Encerrar sessão"
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-[#64748B] transition hover:bg-slate-100 hover:text-[#0F172A] disabled:opacity-50"
            >
              {loggingOut ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
              <span>Sair</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Coluna Principal */}
      <div className="flex min-w-0 flex-1 flex-col md:pl-56">
        {/* Barra Mobile Compacta */}
        <header className="sticky top-0 z-20 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm md:hidden">
          <div className="flex h-13 items-center justify-between px-4">
            <Link href={homeHref} className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/frdoc-logo.png"
                alt="FRdoc"
                className="h-6 w-auto object-contain"
              />
              <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-[#059669]">
                {isPartner ? "PARCEIRO" : "HQ"}
              </span>
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="text-xs font-medium text-[#64748B] hover:text-[#0F172A]"
            >
              Sair
            </button>
          </div>
          <nav
            className={`border-t border-[#E2E8F0] px-2 py-1.5 ${
              isPartner
                ? "grid grid-cols-4"
                : "flex items-center gap-1 overflow-x-auto"
            }`}
          >
            {navItems.map((item) => {
              const active = isItemActive(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex flex-col items-center gap-0.5 rounded-md py-1 text-[10px] font-medium ${
                    isPartner ? "" : "min-w-[68px] shrink-0 px-1.5"
                  } ${active ? "text-[#059669]" : "text-[#64748B]"}`}
                >
                  <Icon className="h-4 w-4" />
                  <span className="max-w-full truncate px-0.5">
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </nav>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
