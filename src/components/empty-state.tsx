/**
 * =========================================================================================
 * ARQUIVO: src/components/empty-state.tsx
 * CAMADA:  Presentation / UI Widget (Compartilhado)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Estado vazio de listas e tabelas: ícone, título, descrição e uma ação opcional. Somente
 * apresentação.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `history/page.tsx`.
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do widget EmptyState.
 * =========================================================================================
 */

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  /** Elemento exibido abaixo do texto (ex.: botão ou link). */
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
      <Icon className="h-10 w-10 text-slate-300 mx-auto mb-3" />
      <h2 className="text-base font-bold text-slate-800">{title}</h2>
      {description && (
        <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
