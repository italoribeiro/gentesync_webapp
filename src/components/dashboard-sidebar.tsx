"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/components/dashboard-sidebar.tsx
 * CAMADA:  Presentation / Navigation Shell (Collapsible Sidebar)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.5.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Renderiza o menu lateral retrátil multi-tenant com controle de visibilidade RBAC e
 * bloqueio por assinatura:
 * - Módulos agrupados (registro em `module-registry.ts`). Itens operacionais de um módulo
 *   bloqueado (`lockedModules`) exibem cadeado e levam a `/billing`; Dashboard e Histórico
 *   permanecem em leitura. O botão "Ativar Assinatura" aparece quando há módulo bloqueado.
 * - Apenas `owner` e `admin` visualizam Conexão TOTVS RM e Equipe & Usuários.
 * - Possui botão fixo no rodapé para recolher/expandir o menu (modo ícones vs completo).
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do menu lateral retrátil com destaque de rota ativa e logout.
 * - [25/11/2026] v1.1.0: Adicionado bloqueio visual com cadeados para contas com assinatura
 *   inativa e atalho para a tela `/billing`.
 * - [28/11/2026] v1.2.0: Itens de módulo agrupados sob o grupo recolhível "Coparticipação",
 *   alimentados por src/modules/navigation/module-registry.ts.
 * - [28/11/2026] v1.3.0: Cadeado por módulo (lockedModules). Conexão RM e Equipe não têm mais
 *   cadeado (independem de assinatura).
 * - [28/11/2026] v1.4.0: Refatorado em widgets (`SidebarModuleGroup` e `SidebarNavLink`); este arquivo
 *   ficou só com a composição do menu, o rodapé e o logout.
 * - [02/12/2026] v1.5.0: Item "Plano & Assinatura" (`/billing`) para o proprietário.
 * =========================================================================================
 */

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CreditCard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { signOutUser } from "@/services/auth.service";
import { PRODUCT_MODULES } from "@/modules/navigation/module-registry";
import { SidebarModuleGroup } from "@/components/sidebar-module-group";
import { SidebarNavLink } from "@/components/sidebar-nav-link";

interface DashboardSidebarProps {
  orgName: string;
  userEmail: string;
  roleLabel: string;
  canConfigureRm: boolean;
  canManageTeam: boolean;
  /** Proprietário: vê "Plano & Assinatura" (troca de plano, pagamento e cancelamento). */
  canManageBilling: boolean;
  /** Slugs dos módulos com cadeado (carga grátis consumida, vencido ou cancelado). */
  lockedModules: string[];
}

export function DashboardSidebar({
  orgName,
  userEmail,
  roleLabel,
  canConfigureRm,
  canManageTeam,
  canManageBilling,
  lockedModules,
}: DashboardSidebarProps) {
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [closedModules, setClosedModules] = useState<string[]>([]);

  /**
   * Recolhe ou expande o grupo de um módulo no menu.
   */
  function toggleModule(slug: string) {
    setClosedModules((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  }

  /**
   * Encerra a sessão do usuário e redireciona para a tela de login.
   */
  async function handleLogout() {
    await signOutUser();
    router.push("/login");
    router.refresh();
  }

  const hasLockedModule = lockedModules.length > 0;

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

        {/* Botão destacado de Ativação quando há módulo bloqueado */}
        {hasLockedModule && (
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

        {/* Módulos de negócio (menu agrupado) */}
        <nav className="space-y-4 mb-6">
          {PRODUCT_MODULES.map((module) => (
            <SidebarModuleGroup
              key={module.slug}
              module={module}
              collapsed={collapsed}
              open={!closedModules.includes(module.slug)}
              onToggle={toggleModule}
              lockedModules={lockedModules}
            />
          ))}
        </nav>

        {/* Administração (RBAC): Conexão RM e Equipe nunca são bloqueadas por assinatura */}
        {(canConfigureRm || canManageTeam || canManageBilling) && (
          <>
            {!collapsed && (
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-3 mb-2">
                Administração
              </div>
            )}
            <nav className="space-y-1">
              {canConfigureRm && (
                <SidebarNavLink
                  href="/settings/rm"
                  label="Conexão TOTVS RM"
                  icon={Settings}
                  iconClassName="text-blue-400"
                  collapsed={collapsed}
                />
              )}

              {canManageTeam && (
                <SidebarNavLink
                  href="/settings/team"
                  label="Equipe & Usuários"
                  title="Equipe e Usuários"
                  icon={Users}
                  iconClassName="text-violet-400"
                  collapsed={collapsed}
                />
              )}

              {canManageBilling && (
                <SidebarNavLink
                  href="/billing"
                  label="Plano & Assinatura"
                  title="Plano e Assinatura (alterar plano, pagamentos)"
                  icon={CreditCard}
                  iconClassName="text-amber-400"
                  collapsed={collapsed}
                />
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