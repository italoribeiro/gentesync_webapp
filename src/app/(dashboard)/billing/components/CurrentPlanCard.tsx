/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/components/CurrentPlanCard.tsx
 * CAMADA:  Presentation / Assinatura (card "Seu plano")
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    02/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Topo da tela `/billing` com a assinatura em vigor: plano, valor, próximo vencimento e a barra de
 * vidas usadas no ciclo. Traz o botão "Alterar plano" (leva à grade de planos) e, quando há um plano
 * maior, o atalho de upgrade em destaque (vidas fora do plano ou uso a partir de 80%). Somente
 * apresentação: as regras ficam em `modules/billing/plan-usage-view.ts`.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `modules/billing/plan-usage-view.ts`, `components/view-card.tsx`
 * - Consumido por: `billing/page.tsx`
 *
 * CHANGELOG:
 * - [02/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { ArrowUpCircle, Repeat, Users } from "lucide-react";
import { ViewCard } from "@/components/view-card";
import { formatCurrencyFromCents } from "@/services/dashboard.service";
import { usageLevel, usagePercent, upgradeNudge } from "@/modules/billing/plan-usage-view";
import type { BillingSummary } from "@/services/billing.service";

interface CurrentPlanCardProps {
  plan: NonNullable<BillingSummary["currentPlan"]>;
  usage: BillingSummary["usage"];
  /** Próximo vencimento (`dd/mm/aaaa`) ou nulo. */
  nextDueLabel: string | null;
  /** Plano sugerido para o upgrade (nulo quando já está no maior). */
  upgradePlan: { code: string; name: string; livesLabel: string; priceCents: number } | null;
  /** A troca de plano está liberada agora (assinatura em dia, sem cancelamento). */
  canChange: boolean;
  busy: boolean;
  onChangePlan: () => void;
  onUpgrade: (code: string) => void;
}

const BAR_TONE = {
  ok: "bg-emerald-500",
  near: "bg-amber-500",
  full: "bg-red-500",
} as const;

export function CurrentPlanCard({
  plan,
  usage,
  nextDueLabel,
  upgradePlan,
  canChange,
  busy,
  onChangePlan,
  onUpgrade,
}: CurrentPlanCardProps) {
  const used = usage?.used ?? 0;
  // `null` = sem limite (não cai para o limite do plano).
  const limit = usage ? usage.limit : plan.maxLives;
  const level = usageLevel(used, limit);
  const percent = usagePercent(used, limit);
  const nudge = upgradePlan ? upgradeNudge(used, limit, usage?.outOfPlanLives ?? 0) : null;

  return (
    <ViewCard
      title={`Seu plano: ${plan.name}`}
      description={`${formatCurrencyFromCents(plan.priceCents)} por mês${nextDueLabel ? ` · próximo vencimento em ${nextDueLabel}` : ""}`}
      headerRight={
        canChange ? (
          <button
            type="button"
            onClick={onChangePlan}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <Repeat className="h-3.5 w-3.5" />
            Alterar plano
          </button>
        ) : undefined
      }
    >
      <div className="space-y-4">
        <div>
          <div className="flex items-center justify-between text-xs text-slate-600 mb-1.5">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Users className="h-3.5 w-3.5" />
              Vidas neste ciclo
            </span>
            <span className="font-semibold text-slate-800">
              {limit === null
                ? `${used.toLocaleString("pt-BR")} (sem limite)`
                : `${used.toLocaleString("pt-BR")} de ${limit.toLocaleString("pt-BR")}`}
            </span>
          </div>
          {limit !== null && (
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div className={`h-full ${BAR_TONE[level]} transition-all`} style={{ width: `${percent}%` }} />
            </div>
          )}
          {(usage?.outOfPlanLives ?? 0) > 0 && (
            <p className="mt-1.5 text-xs text-red-700">
              {usage?.outOfPlanLives.toLocaleString("pt-BR")} vida(s) aguardando fora do plano.
            </p>
          )}
        </div>

        {upgradePlan && canChange && (
          <div
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl p-4 ${
              nudge ? "bg-blue-50 border border-blue-200" : "bg-slate-50 border border-slate-200"
            }`}
          >
            <div className="text-sm">
              <p className="font-semibold text-slate-900">
                {nudge ? nudge.title : `Precisa de mais vidas? Conheça o ${upgradePlan.name}`}
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                {nudge ? `${nudge.text} ` : ""}
                {upgradePlan.name}: {upgradePlan.livesLabel.toLowerCase()} por{" "}
                {formatCurrencyFromCents(upgradePlan.priceCents)}/mês. A diferença é proporcional aos dias restantes.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => onUpgrade(upgradePlan.code)}
              className="shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition"
            >
              <ArrowUpCircle className="h-4 w-4" />
              Fazer upgrade para {upgradePlan.name}
            </button>
          </div>
        )}
      </div>
    </ViewCard>
  );
}
