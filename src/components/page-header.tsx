/**
 * =========================================================================================
 * ARQUIVO: src/components/page-header.tsx
 * CAMADA:  Presentation / UI Widget (Compartilhado)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cabeçalho padrão das telas: título, descrição, um elemento opcional acima do título (selo ou
 * link "Voltar") e ações à direita. Somente apresentação.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `billing/page.tsx` e `history/page.tsx`.
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do widget PageHeader.
 * =========================================================================================
 */

import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  description?: string;
  /** Elemento exibido acima do título (selo de situação, link "Voltar"...). */
  eyebrow?: ReactNode;
  /** Elementos exibidos à direita (botões de ação). */
  actions?: ReactNode;
}

export function PageHeader({ title, description, eyebrow, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div>
        {eyebrow && <div className="mb-2">{eyebrow}</div>}
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        {description && <p className="text-sm text-slate-500 mt-1">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
