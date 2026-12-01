/**
 * =========================================================================================
 * ARQUIVO: src/modules/billing/plan-change.ts
 * CAMADA:  Domain / Regra Pura (Troca de Plano)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO (decisões do usuário, 01/12/2026):
 * - UPGRADE = plano de preço de tabela maior: vale na hora e o cliente paga a diferença
 *   proporcional aos dias que faltam no período pago:
 *   (preço efetivo novo − preço efetivo atual) × dias restantes ÷ dias do período,
 *   com os descontos de cada um. Diferença abaixo de R$ 5,00 (mínimo do Asaas) não é cobrada.
 * - DOWNGRADE = preço de tabela menor: agendado para o fim do período pago.
 * - LATERAL = mesmo preço de tabela: vale na hora, sem cobrança.
 * Datas `AAAA-MM-DD`. Funções puras.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `lib/billing/plan-change.ts`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { MIN_CHARGE_CENTS } from "@/modules/billing/pricing";

export type PlanChangeKind = "upgrade" | "downgrade" | "lateral";

export function classifyPlanChange(currentListCents: number, newListCents: number): PlanChangeKind {
  if (newListCents > currentListCents) return "upgrade";
  if (newListCents < currentListCents) return "downgrade";
  return "lateral";
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / MS_PER_DAY);
}

export interface ProrationInput {
  oldEffectiveCents: number;
  newEffectiveCents: number;
  /** Início do período pago (`AAAA-MM-DD`). */
  periodStart: string;
  /** Fim do período pago (exclusivo, `AAAA-MM-DD`): dia do próximo vencimento. */
  periodEnd: string;
  today: string;
}

export interface ProrationResult {
  cents: number;
  remainingDays: number;
  cycleDays: number;
  /** true quando a diferença atinge o mínimo cobrável. */
  chargeable: boolean;
}

/**
 * Diferença proporcional do upgrade.
 */
export function prorateUpgrade(input: ProrationInput): ProrationResult {
  const cycleDays = Math.max(1, daysBetween(input.periodStart, input.periodEnd));
  const remainingDays = Math.min(cycleDays, Math.max(0, daysBetween(input.today, input.periodEnd)));
  const diff = Math.max(0, input.newEffectiveCents - input.oldEffectiveCents);
  const cents = Math.round((diff * remainingDays) / cycleDays);
  return { cents, remainingDays, cycleDays, chargeable: cents >= MIN_CHARGE_CENTS };
}
