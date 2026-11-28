/**
 * =========================================================================================
 * ARQUIVO: src/modules/navigation/module-registry.ts
 * CAMADA:  Domain / Navigation (Registro de Módulos do Produto)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Descreve, como dados, os módulos de negócio exibidos no menu lateral. Cada módulo agrupa
 * seus próprios itens (dashboard, agentes, histórico). Para adicionar um módulo novo basta
 * incluir uma entrada em `PRODUCT_MODULES`, sem alterar o componente de menu.
 * - `lockWhenBlocked`: item com cadeado quando o módulo está bloqueado (carga grátis consumida,
 *   assinatura vencida ou cancelada). Itens somente leitura (Dashboard e Histórico) não bloqueiam.
 *   A regra de acesso vem de `src/modules/billing/module-access.ts`.
 * - O bloco "Administração" (Conexão RM e Equipe) não pertence a módulos neste momento.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por:
 *     - `src/components/dashboard-sidebar.tsx` (renderização do menu agrupado)
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do registro com o módulo Coparticipação.
 * - [28/11/2026] v1.1.0: `locksWithoutSubscription` renomeado para `lockWhenBlocked`; o
 *   Histórico deixa de ter cadeado (somente leitura).
 * =========================================================================================
 */

/**
 * Identificadores dos ícones aceitos; o mapeamento para componentes fica na camada de UI.
 */
export type ModuleIconKey = "dashboard" | "heart-pulse" | "history";

/**
 * Item de navegação pertencente a um módulo.
 */
export interface ModuleNavItem {
  href: string;
  label: string;
  /** Texto do tooltip quando o item está liberado. */
  title: string;
  icon: ModuleIconKey;
  /** Classe Tailwind de cor do ícone. */
  iconClassName: string;
  lockWhenBlocked: boolean;
}

/**
 * Módulo de negócio com seus itens de menu.
 */
export interface ProductModule {
  slug: string;
  label: string;
  items: readonly ModuleNavItem[];
}

/**
 * Módulos disponíveis no produto, na ordem de exibição.
 */
export const PRODUCT_MODULES: readonly ProductModule[] = [
  {
    slug: "coparticipacao",
    label: "Coparticipação",
    items: [
      {
        href: "/dashboard",
        label: "Dashboard",
        title: "Visão Geral (Dashboard)",
        icon: "dashboard",
        iconClassName: "",
        lockWhenBlocked: false,
      },
      {
        href: "/agents/unimed-copart",
        label: "Coparticipação Unimed",
        title: "Coparticipação Unimed",
        icon: "heart-pulse",
        iconClassName: "text-emerald-400",
        lockWhenBlocked: true,
      },
      {
        href: "/history",
        label: "Histórico de Cargas",
        title: "Histórico de Cargas",
        icon: "history",
        iconClassName: "text-sky-400",
        lockWhenBlocked: false,
      },
    ],
  },
];

/**
 * Indica se o pathname atual pertence a algum item do módulo informado.
 *
 * @param module Módulo a avaliar
 * @param pathname Rota atual (ex.: `/history`)
 */
export function isModuleActive(module: ProductModule, pathname: string): boolean {
  return module.items.some(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`)
  );
}
