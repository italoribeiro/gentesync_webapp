/**
 * =========================================================================================
 * ARQUIVO: src/components/view-card.tsx
 * CAMADA:  Presentation / UI Widget (Compartilhado)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cartão padrão do sistema (fundo branco, borda e cantos arredondados) com cabeçalho opcional
 * (ícone, título, descrição e ações à direita). Substitui o bloco `bg-white rounded-2xl border`
 * que se repetia nas telas. Somente apresentação: não conhece regras de negócio.
 * - `padding="none"` é indicado para tabelas (o conteúdo ocupa toda a largura do cartão e o título fica
   discreto).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `billing/components/*`, `history/components/*` e telas do Dashboard.
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do widget ViewCard.
 * =========================================================================================
 */

import type { ReactNode } from "react";

type ViewCardPadding = "none" | "md" | "lg";

interface ViewCardProps {
  title?: string;
  description?: string;
  /** Ícone ou elemento exibido antes do título. */
  icon?: ReactNode;
  /** Conteúdo exibido à direita do cabeçalho (selo, botão...). */
  headerRight?: ReactNode;
  padding?: ViewCardPadding;
  className?: string;
  children?: ReactNode;
}

const PADDING_CLASSES: Record<ViewCardPadding, string> = {
  none: "overflow-hidden",
  md: "p-5",
  lg: "p-8",
};

export function ViewCard({
  title,
  description,
  icon,
  headerRight,
  padding = "md",
  className = "",
  children,
}: ViewCardProps) {
  const hasHeader = Boolean(title || description || icon || headerRight);
  const headerSpacing =
    padding === "none" ? "px-5 py-3.5 border-b border-slate-200" : "pb-6 mb-6 border-b border-slate-100";

  return (
    <section
      className={`bg-white rounded-2xl border border-slate-200 shadow-xs ${PADDING_CLASSES[padding]} ${className}`.trim()}
    >
      {hasHeader && (
        <header
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${headerSpacing}`}
        >
          <div className="flex items-center gap-3">
            {icon}
            {(title || description) && (
              <div>
                {title && (
                  <h2
                    className={
                      padding === "none"
                        ? "text-sm font-semibold text-slate-800"
                        : "text-lg font-bold text-slate-900 leading-tight"
                    }
                  >
                    {title}
                  </h2>
                )}
                {description && <p className="text-xs text-slate-500">{description}</p>}
              </div>
            )}
          </div>
          {headerRight}
        </header>
      )}
      {children}
    </section>
  );
}
