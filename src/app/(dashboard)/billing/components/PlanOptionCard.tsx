"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/components/PlanOptionCard.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Billing
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Opção selecionável de plano (limite de vidas e preço mensal). Somente apresentação: quem usa
 * decide qual opção está selecionada, sugerida ou atual; o clique volta por `onSelect`.
 * Plano "sob consulta" aparece desabilitado.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/components/status-pill.tsx`, `modules/billing/billing-labels.ts`
 * - Consumido por: `billing/components/PlanSelector.tsx`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { StatusPill } from "@/components/status-pill";
import { livesLimitLabel } from "@/modules/billing/billing-labels";
import { formatCurrencyFromCents } from "@/services/dashboard.service";

interface PlanOptionCardProps {
  name: string;
  maxLives: number | null;
  priceCents: number;
  /** false = plano "sob consulta" (sem checkout). */
  checkoutEnabled: boolean;
  selected: boolean;
  /** Plano sugerido pela faixa de funcionários declarada. */
  suggested: boolean;
  /** Plano da assinatura atual. */
  current: boolean;
  onSelect: () => void;
}

export function PlanOptionCard({
  name,
  maxLives,
  priceCents,
  checkoutEnabled,
  selected,
  suggested,
  current,
  onSelect,
}: PlanOptionCardProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={!checkoutEnabled}
      onClick={onSelect}
      className={`text-left rounded-xl border p-4 transition space-y-2 disabled:opacity-60 disabled:cursor-not-allowed ${
        selected
          ? "border-blue-600 ring-2 ring-blue-200 bg-blue-50/40"
          : "border-slate-200 hover:border-slate-300 bg-white"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 min-h-6">
        {current && <StatusPill tone="success">Plano atual</StatusPill>}
        {suggested && !current && <StatusPill tone="info">Sugerido</StatusPill>}
      </div>

      <p className="text-sm font-semibold text-slate-900">{livesLimitLabel(maxLives)}</p>
      <p className="text-xs text-slate-500">{name}</p>

      {checkoutEnabled ? (
        <p className="flex items-baseline gap-1">
          <span className="text-2xl font-bold text-slate-900">
            {formatCurrencyFromCents(priceCents)}
          </span>
          <span className="text-xs text-slate-500">/ mês</span>
        </p>
      ) : (
        <p className="text-sm font-semibold text-slate-700">Sob consulta</p>
      )}
    </button>
  );
}
