/**
 * =========================================================================================
 * ARQUIVO: src/modules/admin/price-change.ts
 * CAMADA:  Domain / Regra Pura (Mudança de Preço de Plano)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Novo preço de plano vale para as assinaturas novas e para as atuais A PARTIR DO PRÓXIMO CICLO
 * (decisão do usuário, 29/11/2026):
 * - O preço efetivo de cada empresa (com desconto) é calculado em `modules/billing/pricing.ts`.
 * - Cobranças já geradas pelo provedor: muda apenas as PENDENTES com vencimento DEPOIS do último
 *   pagamento confirmado (são do próximo ciclo). A cobrança do ciclo atual, vencida ou ainda em
 *   aberto sem nenhum pagamento anterior (primeira fatura), mantém o valor que o cliente já viu.
 * Funções puras (sem I/O).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/lib/admin/plans.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * - [30/11/2026] v1.1.0: Removido `followsListPrice` (o desconto agora é regra explícita).
 * =========================================================================================
 */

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
export function chargesForNextCycle(charges: readonly ProviderChargeLike[]): string[] {
  const lastConfirmedDue = charges
    .filter((charge) => !charge.deleted && charge.status && CONFIRMED.has(charge.status) && charge.dueDate)
    .map((charge) => charge.dueDate as string)
    .sort()
    .pop();

  if (!lastConfirmedDue) return [];

  return charges
    .filter(
      (charge) =>
        !charge.deleted &&
        charge.status === "PENDING" &&
        Boolean(charge.dueDate) &&
        (charge.dueDate as string) > lastConfirmedDue
    )
    .map((charge) => charge.id);
}
