"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/components/sidebar-module-group.tsx
 * CAMADA:  Presentation / UI Widget (Menu Lateral)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Grupo recolhível de um módulo de negócio no menu lateral (ex.: "Coparticipação"): título
 * clicável e os itens do módulo. Os itens vêm do registro de módulos
 * (`modules/navigation/module-registry.ts`), então um módulo novo aparece sem alterar este
 * widget. Itens com `lockWhenBlocked` recebem cadeado quando o módulo está em `lockedModules`.
 * Com o menu recolhido, o título some e os itens ficam sempre visíveis (só ícones).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `sidebar-nav-link.tsx`, `modules/navigation/module-registry.ts`
 * - Consumido por: `dashboard-sidebar.tsx`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Extraído de `dashboard-sidebar.tsx`.
 * =========================================================================================
 */

import { usePathname } from "next/navigation";
import {
  ChevronDown,
  HeartPulse,
  History,
  LayoutDashboard,
  type LucideIcon,
} from "lucide-react";
import {
  isModuleActive,
  type ModuleIconKey,
  type ProductModule,
} from "@/modules/navigation/module-registry";
import { SidebarNavLink } from "@/components/sidebar-nav-link";

const MODULE_ICONS: Record<ModuleIconKey, LucideIcon> = {
  dashboard: LayoutDashboard,
  "heart-pulse": HeartPulse,
  history: History,
};

interface SidebarModuleGroupProps {
  module: ProductModule;
  collapsed: boolean;
  /** Grupo expandido (ignorado com o menu recolhido, que sempre mostra os ícones). */
  open: boolean;
  onToggle: (slug: string) => void;
  /** Slugs dos módulos com cadeado. */
  lockedModules: string[];
}

export function SidebarModuleGroup({
  module,
  collapsed,
  open,
  onToggle,
  lockedModules,
}: SidebarModuleGroupProps) {
  const pathname = usePathname();
  const isOpen = collapsed || open;
  const moduleActive = isModuleActive(module, pathname);

  return (
    <div className="space-y-1">
      {!collapsed && (
        <button
          type="button"
          onClick={() => onToggle(module.slug)}
          aria-expanded={isOpen}
          title={isOpen ? `Recolher ${module.label}` : `Expandir ${module.label}`}
          className={`w-full flex items-center justify-between px-3 mb-1 text-[11px] font-semibold uppercase tracking-wider transition ${
            moduleActive ? "text-blue-300" : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <span>{module.label}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${isOpen ? "" : "-rotate-90"}`}
          />
        </button>
      )}

      {isOpen &&
        module.items.map((item) => (
          <SidebarNavLink
            key={item.href}
            href={item.href}
            label={item.label}
            title={item.title}
            icon={MODULE_ICONS[item.icon]}
            iconClassName={item.iconClassName}
            collapsed={collapsed}
            locked={item.lockWhenBlocked && lockedModules.includes(module.slug)}
          />
        ))}
    </div>
  );
}
