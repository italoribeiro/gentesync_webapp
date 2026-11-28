"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/components/dashboard-sidebar.tsx
 * CAMADA:  Presentation / Navigation Shell (Collapsible Sidebar)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.3.0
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
 * =========================================================================================
 */

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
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
  type LucideIcon,
} from "lucide-react";
import { signOutUser } from "@/services/auth.service";
import {
  isModuleActive,
  ModuleIconKey,
  PRODUCT_MODULES,
} from "@/modules/navigation/module-registry";

const MODULE_ICONS: Record<ModuleIconKey, LucideIcon> = {
  dashboard: LayoutDashboard,
  "heart-pulse": HeartPulse,
  history: History,
};

interface DashboardSidebarProps {
  orgName: string;
  userEmail: string;
  roleLabel: string;
  canConfigureRm: boolean;
  canManageTeam: boolean;
  /** Slugs dos módulos com cadeado (carga grátis consumida, vencido ou cancelado). */
  lockedModules: string[];
}

export function DashboardSidebar({
  orgName,
  userEmail,
  roleLabel,
  canConfigureRm,
  canManageTeam,
  lockedModules,
}: DashboardSidebarProps) {
  const pathname = usePathname();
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

  /**
   * Resolve a rota de destino: se o item exigir assinatura ativa e a conta estiver
   * inativa, direciona para a tela visual de assinatura (`/billing`).
   */
  function resolveHref(href: string, locked = false) {
    if (locked) {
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

        {/* Botão destacado de Ativação quando a assinatura está inativa */}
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
          {PRODUCT_MODULES.map((module) => {
            const isOpen = collapsed || !closedModules.includes(module.slug);
            const moduleActive = isModuleActive(module, pathname);

            return (
              <div key={module.slug} className="space-y-1">
                {!collapsed && (
                  <button
                    type="button"
                    onClick={() => toggleModule(module.slug)}
                    aria-expanded={isOpen}
                    title={isOpen ? `Recolher ${module.label}` : `Expandir ${module.label}`}
                    className={`w-full flex items-center justify-between px-3 mb-1 text-[11px] font-semibold uppercase tracking-wider transition ${
                      moduleActive ? "text-blue-300" : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <span>{module.label}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        isOpen ? "" : "-rotate-90"
                      }`}
                    />
                  </button>
                )}

                {isOpen &&
                  module.items.map((item) => {
                    const Icon = MODULE_ICONS[item.icon];
                    const locked =
                      item.lockWhenBlocked && lockedModules.includes(module.slug);

                    return (
                      <Link
                        key={item.href}
                        href={resolveHref(item.href, locked)}
                        title={
                          locked
                            ? `${item.label} (Assinatura necessária)`
                            : item.title
                        }
                        className={getLinkClasses(item.href, locked)}
                      >
                        <Icon className={`h-4 w-4 shrink-0 ${item.iconClassName}`} />
                        {!collapsed && (
                          <>
                            <span className="truncate">{item.label}</span>
                            {locked && (
                              <Lock className="h-3.5 w-3.5 text-amber-400 ml-auto shrink-0" />
                            )}
                          </>
                        )}
                      </Link>
                    );
                  })}
              </div>
            );
          })}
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
                  href="/settings/rm"
                  title="Conexão TOTVS RM"
                  className={getLinkClasses("/settings/rm")}
                >
                  <Settings className="h-4 w-4 shrink-0 text-blue-400" />
                  {!collapsed && <span className="truncate">Conexão TOTVS RM</span>}
                </Link>
              )}

              {canManageTeam && (
                <Link
                  href="/settings/team"
                  title="Equipe e Usuários"
                  className={getLinkClasses("/settings/team")}
                >
                  <Users className="h-4 w-4 shrink-0 text-violet-400" />
                  {!collapsed && <span className="truncate">Equipe &amp; Usuários</span>}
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