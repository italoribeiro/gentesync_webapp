"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/components/plans/plan-card.tsx
 * CAMADA:  Presentation / UI Widget (Compartilhado: Vitrine de Planos)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cartão de um plano: selo de destaque, nome, limite de vidas, preço (ou "sob consulta"), oferta
 * de campanha ("de R$ 199 por R$ 149 até 31/12, por 3 meses"), descrição e benefícios. Dois modos:
 * - `select`: cartão selecionável (tela de cobrança); o clique volta por `onSelect`;
 * - `cta`: botão que leva a `ctaHref` (home do site, vitrine pública).
 * Somente apresentação: recebe o `PlanCardView` pronto (`modules/billing/plan-catalog.ts`).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `components/plans/plan-grid.tsx`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação (substitui o `PlanOptionCard` da tela de cobrança).
 * =========================================================================================
 */

import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import type { PlanCardView } from "@/modules/billing/plan-catalog";

export interface PlanCardBadge {
  label: string;
  tone: "success" | "info" | "neutral";
}

interface PlanCardProps {
  plan: PlanCardView;
  mode: "select" | "cta";
  selected?: boolean;
  onSelect?: () => void;
  ctaHref?: string;
  ctaLabel?: string;
  badges?: PlanCardBadge[];
  /** Esconde descrição e benefícios (cartão compacto). */
  compact?: boolean;
}

const BADGE_TONE: Record<PlanCardBadge["tone"], string> = {
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  info: "bg-blue-50 text-blue-700 border-blue-200",
  neutral: "bg-slate-50 text-slate-600 border-slate-200",
};

function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function brDate(date: string): string {
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year}`;
}

export function PlanCard({
  plan,
  mode,
  selected = false,
  onSelect,
  ctaHref,
  ctaLabel = "Começar agora",
  badges = [],
  compact = false,
}: PlanCardProps) {
  const highlighted = Boolean(plan.highlightLabel);
  const frame = `relative flex flex-col h-full text-left rounded-2xl border p-5 transition ${
    selected
      ? "border-blue-600 ring-2 ring-blue-200 bg-blue-50/40"
      : highlighted
        ? "border-blue-300 bg-white shadow-sm"
        : "border-slate-200 bg-white hover:border-slate-300"
  }`;

  const body = (
    <>
      {plan.highlightLabel && (
        <span className="absolute -top-2.5 left-5 rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
          {plan.highlightLabel}
        </span>
      )}

      {badges.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {badges.map((badge) => (
            <span key={badge.label} className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${BADGE_TONE[badge.tone]}`}>
              {badge.label}
            </span>
          ))}
        </div>
      )}

      <p className="text-base font-semibold text-slate-900">{plan.name}</p>
      <p className="text-xs text-slate-500">{plan.livesLabel}</p>

      <div className="mt-3 min-h-14">
        {!plan.checkoutEnabled ? (
          <p className="text-lg font-semibold text-slate-700">Sob consulta</p>
        ) : plan.promo ? (
          <>
            <p className="text-xs text-slate-400 line-through">{money(plan.priceCents)}</p>
            <p className="flex items-baseline gap-1">
              <span className="text-2xl font-bold text-emerald-700">{money(plan.promo.priceCents)}</span>
              <span className="text-xs text-slate-500">/ mês</span>
            </p>
            <p className="text-[11px] text-emerald-700">
              {plan.promo.campaignName}: até {brDate(plan.promo.until)}, por {plan.promo.durationMonths}{" "}
              {plan.promo.durationMonths === 1 ? "mês" : "meses"}
            </p>
          </>
        ) : (
          <p className="flex items-baseline gap-1">
            <span className="text-2xl font-bold text-slate-900">{money(plan.priceCents)}</span>
            <span className="text-xs text-slate-500">/ mês</span>
          </p>
        )}
      </div>

      {!compact && plan.description && <p className="mt-2 text-sm text-slate-600">{plan.description}</p>}

      {!compact && plan.features.length > 0 && (
        <ul className="mt-3 space-y-1.5 text-sm text-slate-700">
          {plan.features.map((feature) => (
            <li key={feature} className="flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
      )}

      {mode === "cta" && ctaHref && (
        <div className="mt-auto pt-4">
          <Link
            href={ctaHref}
            className={`block text-center rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              highlighted ? "bg-blue-600 hover:bg-blue-700 text-white" : "bg-slate-900 hover:bg-slate-800 text-white"
            }`}
          >
            {plan.checkoutEnabled ? ctaLabel : "Falar com o comercial"}
          </Link>
        </div>
      )}
    </>
  );

  if (mode === "select") {
    return (
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        disabled={!plan.checkoutEnabled}
        onClick={onSelect}
        className={`${frame} disabled:opacity-60 disabled:cursor-not-allowed`}
      >
        {body}
      </button>
    );
  }

  return <div className={frame}>{body}</div>;
}
