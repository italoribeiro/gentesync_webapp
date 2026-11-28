"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/components/sidebar-nav-link.tsx
 * CAMADA:  Presentation / UI Widget (Menu Lateral)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Item de navegação do menu lateral: ícone, rótulo, destaque da rota atual e cadeado.
 * - Item bloqueado (`locked`): exibe cadeado e leva para `/billing` em vez da rota original.
 * - Menu recolhido (`collapsed`): mostra só o ícone.
 * Somente apresentação: quem decide se o item está bloqueado é o módulo de domínio
 * (`modules/navigation/module-registry.ts` + acesso por módulo).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `sidebar-module-group.tsx` e `dashboard-sidebar.tsx` (itens de Administração).
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Extraído de `dashboard-sidebar.tsx`.
 * =========================================================================================
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock, type LucideIcon } from "lucide-react";

interface SidebarNavLinkProps {
  href: string;
  label: string;
  /** Texto do tooltip. Padrão: o próprio rótulo. */
  title?: string;
  icon: LucideIcon;
  iconClassName?: string;
  collapsed: boolean;
  locked?: boolean;
}

export function SidebarNavLink({
  href,
  label,
  title,
  icon: Icon,
  iconClassName = "",
  collapsed,
  locked = false,
}: SidebarNavLinkProps) {
  const pathname = usePathname();
  const isActive = !locked && (pathname === href || pathname.startsWith(`${href}/`));

  const stateClasses = isActive
    ? "bg-blue-600 text-white shadow-xs"
    : locked
      ? "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"
      : "text-slate-300 hover:bg-slate-800 hover:text-white";

  return (
    <Link
      href={locked ? "/billing" : href}
      title={locked ? `${label} (Assinatura necessária)` : (title ?? label)}
      className={`flex items-center ${
        collapsed ? "justify-center px-2" : "gap-3 px-3"
      } py-2.5 rounded-lg text-sm font-medium transition ${stateClasses}`}
    >
      <Icon className={`h-4 w-4 shrink-0 ${iconClassName}`} />
      {!collapsed && (
        <>
          <span className="truncate">{label}</span>
          {locked && <Lock className="h-3.5 w-3.5 text-amber-400 ml-auto shrink-0" />}
        </>
      )}
    </Link>
  );
}
