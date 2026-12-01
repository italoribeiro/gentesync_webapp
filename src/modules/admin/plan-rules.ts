/**
 * =========================================================================================
 * ARQUIVO: src/modules/admin/plan-rules.ts
 * CAMADA:  Domain / Regra Pura (Cadastro de Planos)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Regras puras do cadastro de planos no painel: código a partir do nome ("Coparticipação ·
 * até 300 vidas" → `coparticipacao_ate_300_vidas`), situação do plano para a lista
 * (à venda, inativo, arquivado) e benefícios a partir de texto (uma linha por benefício).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `lib/admin/plans.ts`, `admin/(painel)/plans/**`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

/**
 * Código técnico do plano: minúsculas, sem acentos, `_` no lugar de espaços e símbolos.
 */
export function planCodeFromName(name: string): string {
  const code = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return code || "plano";
}

export type PlanSituation = "on_sale" | "inactive" | "archived";

/** Situação do plano na lista do painel. */
export function planSituation(plan: { isActive: boolean; archivedAt: string | null }): PlanSituation {
  if (plan.archivedAt) return "archived";
  return plan.isActive ? "on_sale" : "inactive";
}

/** Benefícios a partir de um texto com um benefício por linha. */
export function featuresFromText(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-•*]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 12);
}
