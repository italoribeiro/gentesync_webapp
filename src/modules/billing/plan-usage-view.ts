/**
 * =========================================================================================
 * ARQUIVO: src/modules/billing/plan-usage-view.ts
 * CAMADA:  Domain / Billing (Uso do plano e incentivo ao upgrade)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    02/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Regras puras do card "Seu plano" da tela `/billing`:
 * - `usageLevel`: faixa de uso das vidas no ciclo (normal, perto do limite a partir de 80%, cheio).
 * - `nextPlanUp`: o menor plano contratável com mais vidas que o atual (sugestão de upgrade).
 * - `upgradeNudge`: texto do convite ao upgrade (vidas fora do plano ou uso perto do limite).
 * Sem I/O: os números vêm de `/api/billing/summary`.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `billing/page.tsx`, `billing/components/CurrentPlanCard.tsx`
 *
 * CHANGELOG:
 * - [02/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import type { PlanCardView } from "@/modules/billing/plan-catalog";

/** A partir desta fração do limite, o uso é "perto do limite". */
export const NEAR_LIMIT_RATIO = 0.8;

export type UsageLevel = "ok" | "near" | "full";

/**
 * Faixa de uso das vidas no ciclo. Sem limite (`null`) é sempre "ok".
 */
export function usageLevel(used: number, limit: number | null): UsageLevel {
  if (limit === null || limit <= 0) return "ok";
  if (used >= limit) return "full";
  return used / limit >= NEAR_LIMIT_RATIO ? "near" : "ok";
}

/**
 * Percentual de uso para a barra (0 a 100). Sem limite = 0.
 */
export function usagePercent(used: number, limit: number | null): number {
  if (limit === null || limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

/**
 * Menor plano contratável com mais vidas que o atual (o de menor limite; empate pelo preço).
 * Plano sem limite (`maxLives = null`) só é sugerido quando não há plano numérico maior.
 * Nulo quando o plano atual já não tem limite ou não há plano maior.
 */
export function nextPlanUp(
  plans: readonly PlanCardView[],
  currentCode: string | null,
  currentMaxLives: number | null
): PlanCardView | null {
  if (currentMaxLives === null) return null;
  const bigger = plans.filter(
    (plan) =>
      plan.checkoutEnabled &&
      plan.code !== currentCode &&
      (plan.maxLives === null || plan.maxLives > currentMaxLives)
  );
  if (bigger.length === 0) return null;
  return [...bigger].sort((a, b) => {
    const livesA = a.maxLives ?? Number.POSITIVE_INFINITY;
    const livesB = b.maxLives ?? Number.POSITIVE_INFINITY;
    return livesA === livesB ? a.priceCents - b.priceCents : livesA - livesB;
  })[0];
}

/**
 * Texto do convite ao upgrade, ou nulo quando não há motivo para convidar.
 *
 * @param outOfPlanLives Vidas aguardando com status "Fora do plano"
 */
export function upgradeNudge(
  used: number,
  limit: number | null,
  outOfPlanLives: number
): { title: string; text: string } | null {
  if (outOfPlanLives > 0) {
    const plural = outOfPlanLives === 1 ? "vida ficou" : "vidas ficaram";
    return {
      title: "Há vidas sem processamento",
      text: `${outOfPlanLives.toLocaleString("pt-BR")} ${plural} fora do plano neste ciclo. Com um plano maior, elas são processadas na hora.`,
    };
  }
  const level = usageLevel(used, limit);
  if (level === "full") {
    return {
      title: "Limite de vidas atingido",
      text: "Novas vidas deste ciclo ficarão sem processamento. Suba de plano para continuar sem interrupção.",
    };
  }
  if (level === "near") {
    return {
      title: "Perto do limite de vidas",
      text: `Você já usou ${usagePercent(used, limit)}% das vidas do plano neste ciclo. Suba de plano para não ter vidas sem processamento.`,
    };
  }
  return null;
}
