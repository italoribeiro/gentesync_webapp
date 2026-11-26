"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/components/dashboard-sidebar.tsx
 * CAMADA:  Presentation / Navigation Shell (Collapsible Sidebar)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Renderiza o menu lateral retrátil multi-tenant com controle de visibilidade RBAC e
 * bloqueio por assinatura:
 * - Quando `isSubscriptionActive === false`, exibe cadeado nos módulos operacionais e
 *   administrativos, redirecionando o clique para `/billing`, além de destacar o botão
 *   "Ativar Assinatura".
 * - Apenas `owner` e `admin` visualizam Conexão TOTVS RM e Equipe & Usuários.
 * - Possui botão fixo no rodapé para recolher/expandir o menu (modo ícones vs completo).
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do menu lateral retrátil com destaque de rota ativa e logout.
 * - [25/11/2026] v1.1.0: Adicionado bloqueio visual com cadeados para contas com assinatura
 *   inativa e atalho para a tela `/billing`.
 * =========================================================================================
 */

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CreditCard,
  HeartPulse,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { signOutUser } from "@/services/auth.service";

interface DashboardSidebarProps {
  orgName: string;
  userEmail: string;
  roleLabel: string;
  canConfigureRm: boolean;
  canManageTeam: boolean;
  isSubscriptionActive: boolean;
}

export function DashboardSidebar({
  orgName,
  userEmail,
  roleLabel,
  canConfigureRm,
  canManageTeam,
  isSubscriptionActive,
}: DashboardSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);

  /**
   * Encerra a sessão do usuário e redireciona para a tela de login.
   */
  async function handleLogout() {
    await signOutUser();
    router.push("/login");
    router.refresh();
  }

  /**
   * Resolve a rota de destino: se o item exigir assinatura ativa e a conta estiver
   * inativa, direciona para a tela visual de assinatura (`/billing`).
   */
  function resolveHref(href: string, requiresActive = true) {
    if (requiresActive && !isSubscriptionActive) {
      return "/billing";
    }
    return href;
  }

  /**
   * Retorna classes dinâmicas para destacar o item de menu da rota atual.
   */
  function getLinkClasses(href: string, locked = false) {
    const isActive =
      !locked && (pathname === href || pathname.startsWith(`${href}/`));

    return `flex items-center ${
      collapsed ? "justify-center px-2" : "gap-3 px-3"
    } py-2.5 rounded-lg text-sm font-medium transition ${
      isActive
        ? "bg-blue-600 text-white shadow-xs"
        : locked
          ? "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
          : "text-slate-300 hover:bg-slate-800 hover:text-white"
    }`;
  }

  const isLocked = !isSubscriptionActive;

  return (
    <aside
      className={`${
        collapsed ? "w-20" : "w-64"
      } bg-slate-900 text-slate-100 flex flex-col justify-between p-3 shrink-0 transition-all duration-200 border-r border-slate-800`}
    >
      {/* Topo: Logo + Navegação */}
      <div>
        <div
          className={`flex items-center ${
            collapsed ? "justify-center" : "gap-2.5 px-2"
          } py-3 mb-4`}
        >
          <div className="h-9 w-9 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          {!collapsed && (
            <div className="overflow-hidden">
              <div className="font-bold text-sm tracking-tight">GenteSync</div>
              <div className="text-xs text-slate-400 truncate" title={orgName}>
                {orgName}
              </div>
            </div>
          )}
        </div>

        {/* Botão destacado de Ativação quando a assinatura está inativa */}
        {isLocked && (
          <Link
            href="/billing"
            title="Ativar Assinatura GenteSync"
            className={`mb-5 flex items-center ${
              collapsed ? "justify-center px-2" : "gap-2.5 px-3"
            } py-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/25 text-xs font-semibold transition`}
          >
            <CreditCard className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Ativar Assinatura</span>}
          </Link>
        )}

        {/* Principal */}
        {!collapsed && (
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-3 mb-2">
            Principal
          </div>
        )}
        <nav className="space-y-1 mb-6">
          <Link
            href="/dashboard"
            title="Visão Geral (Dashboard)"
            className={getLinkClasses("/dashboard", false)}
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Dashboard</span>}
          </Link>

          <Link
            href={resolveHref("/agents/unimed-copart")}
            title={
              isLocked
                ? "Coparticipação Unimed (Assinatura necessária)"
                : "Coparticipação Unimed"
            }
            className={getLinkClasses("/agents/unimed-copart", isLocked)}
          >
            <HeartPulse className="h-4 w-4 shrink-0 text-emerald-400" />
            {!collapsed && (
              <>
                <span className="truncate">Coparticipação Unimed</span>
                {isLocked && (
                  <Lock className="h-3.5 w-3.5 text-amber-400 ml-auto shrink-0" />
                )}
              </>
            )}
          </Link>

          <Link
            href={resolveHref("/history")}
            title={
              isLocked
                ? "Histórico de Cargas (Assinatura necessária)"
                : "Histórico de Cargas"
            }
            className={getLinkClasses("/history", isLocked)}
          >
            <History className="h-4 w-4 shrink-0 text-sky-400" />
            {!collapsed && (
              <>
                <span className="truncate">Histórico de Cargas</span>
                {isLocked && (
                  <Lock className="h-3.5 w-3.5 text-amber-400 ml-auto shrink-0" />
                )}
              </>
            )}
          </Link>
        </nav>

        {/* Administração (RBAC) */}
        {(canConfigureRm || canManageTeam) && (
          <>
            {!collapsed && (
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-3 mb-2">
                Administração
              </div>
            )}
            <nav className="space-y-1">
              {canConfigureRm && (
                <Link
                  href={resolveHref("/settings/rm")}
                  title={
                    isLocked
                      ? "Conexão TOTVS RM (Assinatura necessária)"
                      : "Conexão TOTVS RM"
                  }
                  className={getLinkClasses("/settings/rm", isLocked)}
                >
                  <Settings className="h-4 w-4 shrink-0 text-blue-400" />
                  {!collapsed && (
                    <>
                      <span className="truncate">Conexão TOTVS RM</span>
                      {isLocked && (
                        <Lock className="h-3.5 w-3.5 text-amber-400 ml-auto shrink-0" />
                      )}
                    </>
                  )}
                </Link>
              )}

              {canManageTeam && (
                <Link
                  href={resolveHref("/settings/team")}
                  title={
                    isLocked
                      ? "Equipe & Usuários (Assinatura necessária)"
                      : "Equipe e Usuários"
                  }
                  className={getLinkClasses("/settings/team", isLocked)}
                >
                  <Users className="h-4 w-4 shrink-0 text-violet-400" />
                  {!collapsed && (
                    <>
                      <span className="truncate">Equipe &amp; Usuários</span>
                      {isLocked && (
                        <Lock className="h-3.5 w-3.5 text-amber-400 ml-auto shrink-0" />
                      )}
                    </>
                  )}
                </Link>
              )}
            </nav>
          </>
        )}
      </div>

      {/* Rodapé: Perfil + Sair + Botão Retrátil */}
      <div className="border-t border-slate-800 pt-3 space-y-2">
        {!collapsed ? (
          <div className="px-2 py-1">
            <div className="flex items-center gap-2 text-xs text-slate-200">
              <ShieldCheck className="h-4 w-4 text-blue-400 shrink-0" />
              <span className="font-semibold">{roleLabel}</span>
            </div>
            <p
              className="text-[11px] text-slate-400 truncate mt-0.5"
              title={userEmail}
            >
              {userEmail}
            </p>
          </div>
        ) : (
          <div
            className="flex justify-center py-1"
            title={`${roleLabel} — ${userEmail}`}
          >
            <ShieldCheck className="h-4 w-4 text-blue-400" />
          </div>
        )}

        <button
          type="button"
          onClick={handleLogout}
          title="Sair do GenteSync"
          className={`w-full flex items-center ${
            collapsed ? "justify-center px-2" : "gap-2.5 px-3"
          } py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-red-950/60 hover:text-red-300 transition`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Sair</span>}
        </button>

        {/* Botão de Recolher / Expandir fixo no rodapé */}
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          title={collapsed ? "Expandir menu" : "Fechar menu"}
          className={`w-full flex items-center ${
            collapsed ? "justify-center px-2" : "justify-between px-3"
          } py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 text-xs font-semibold text-slate-200 transition border border-slate-700/60`}
        >
          {!collapsed && <span>Fechar menu</span>}
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4 shrink-0" />
          ) : (
            <PanelLeftClose className="h-4 w-4 shrink-0" />
          )}
        </button>
      </div>
    </aside>
  );
}