/**
 * =========================================================================================
 * ARQUIVO: src/modules/admin/price-change.ts
 * CAMADA:  Domain / Regra Pura (Mudança de Preço de Plano)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.2.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Novo preço de plano vale para as assinaturas novas e para as atuais A PARTIR DO PRÓXIMO CICLO
 * (decisão do usuário, 29/11/2026):
 * - O preço efetivo de cada empresa (com desconto) é calculado em `modules/billing/pricing.ts`.
 * - Cobranças já geradas pelo provedor: muda apenas as PENDENTES com vencimento DEPOIS do último
 *   pagamento confirmado (são do próximo ciclo). A cobrança do ciclo atual, vencida ou ainda em
 *   aberto sem nenhum pagamento anterior (primeira fatura), mantém o valor que o cliente já viu.
 * - Assinatura do provedor SEM pagamento confirmado mas com período já pago (reativação: o período
 *   veio da assinatura anterior): o próximo ciclo são as PENDENTES com vencimento a partir do fim do
 *   período pago (`paidThroughDate`).
 * Funções puras (sem I/O).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/lib/admin/plans.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * - [30/11/2026] v1.1.0: Removido `followsListPrice` (o desconto agora é regra explícita).
 * - [02/12/2026] v1.2.0: `paidThroughDate` (assinatura reativada não tinha a cobrança do próximo ciclo
 *   reconhecida: a troca de plano, o reajuste e os descontos não chegavam a ela).
 * =========================================================================================
 */

import { dateInSaoPaulo } from "@/modules/billing/asaas-mapping";

export interface ProviderChargeLike {
  id: string;
  status?: string | null;
  dueDate?: string | null;
  deleted?: boolean | null;
}

const CONFIRMED = new Set(["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"]);

/**
 * Ids das cobranças já geradas que pertencem ao próximo ciclo e devem receber o novo valor.
 */
/**
 * Último dia do período pago (`AAAA-MM-DD`, Brasília) a partir de `current_period_end`; nulo sem período.
 */
export function paidThroughDateOf(periodEnd: string | null | undefined): string | null {
  return periodEnd ? dateInSaoPaulo(new Date(periodEnd)) : null;
}

/**
 * @param paidThroughDate Último dia do período já pago (`AAAA-MM-DD`, horário de Brasília); usado só
 *   quando a assinatura do provedor ainda não tem pagamento confirmado.
 */
export function chargesForNextCycle(
  charges: readonly ProviderChargeLike[],
  paidThroughDate: string | null = null
): string[] {
  const lastConfirmedDue = charges
    .filter((charge) => !charge.deleted && charge.status && CONFIRMED.has(charge.status) && charge.dueDate)
    .map((charge) => charge.dueDate as string)
    .sort()
    .pop();

  if (!lastConfirmedDue && !paidThroughDate) return [];

  const isNextCycle = (due: string) =>
    lastConfirmedDue ? due > lastConfirmedDue : due >= (paidThroughDate as string);

  return charges
    .filter(
      (charge) =>
        !charge.deleted &&
        charge.status === "PENDING" &&
        Boolean(charge.dueDate) &&
        isNextCycle(charge.dueDate as string)
    )
    .map((charge) => charge.id);
}
