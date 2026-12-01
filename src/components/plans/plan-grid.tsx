"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/components/plans/plan-grid.tsx
 * CAMADA:  Presentation / UI Widget (Compartilhado: Vitrine de Planos)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Grade de cartões de plano (`PlanCard`). Modo `select` (tela de cobrança: escolha com
 * `selectedCode`/`onSelect`) ou `cta` (vitrine pública: cada cartão leva a `ctaHrefTemplate`, em
 * que `{plan}` é trocado pelo código do plano, ex.: "/login?plano={plan}"). Recebe só dados
 * serializáveis no modo `cta`, então pode ser usada direto em Server Components.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `components/plans/plan-card.tsx`
 * - Consumido por: `components/plans/plans-showcase.tsx`, `billing/components/PlanSelector.tsx`,
 *   prévia do painel (`admin/(painel)/plans`)
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import type { PlanCardView } from "@/modules/billing/plan-catalog";
import { PlanCard, type PlanCardBadge } from "./plan-card";

interface PlanGridProps {
  plans: readonly PlanCardView[];
  mode: "select" | "cta";
  selectedCode?: string | null;
  onSelect?: (code: string) => void;
  /** Modo `cta`: destino de cada cartão; `{plan}` vira o código do plano. */
  ctaHrefTemplate?: string;
  ctaLabel?: string;
  /** Selos por plano (ex.: "Plano atual", "Sugerido"). */
  badges?: Record<string, PlanCardBadge[]>;
  compact?: boolean;
  emptyText?: string;
}

export function PlanGrid({
  plans,
  mode,
  selectedCode = null,
  onSelect,
  ctaHrefTemplate = "/login?plano={plan}",
  ctaLabel,
  badges = {},
  compact = false,
  emptyText = "Nenhum plano disponível no momento.",
}: PlanGridProps) {
  if (plans.length === 0) {
    return <p className="text-sm text-slate-500">{emptyText}</p>;
  }

  return (
    <div
      role={mode === "select" ? "radiogroup" : undefined}
      aria-label="Planos"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3"
    >
      {plans.map((plan) => (
        <PlanCard
          key={plan.code}
          plan={plan}
          mode={mode}
          selected={plan.code === selectedCode}
          onSelect={onSelect ? () => onSelect(plan.code) : undefined}
          ctaHref={ctaHrefTemplate.replace("{plan}", encodeURIComponent(plan.code))}
          ctaLabel={ctaLabel}
          badges={badges[plan.code]}
          compact={compact}
        />
      ))}
    </div>
  );
}
