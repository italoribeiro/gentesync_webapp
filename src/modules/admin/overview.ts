/**
 * =========================================================================================
 * ARQUIVO: src/modules/admin/overview.ts
 * CAMADA:  Domain / Regra Pura (Visão Geral do Painel)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Indicadores da visão geral do painel de administração:
 * - Receita recorrente mensal (MRR): soma do valor contratado das assinaturas cobradas pelo
 *   provedor que estão `active` ou `past_due`. Ativações manuais (cortesia, piloto) ficam fora e
 *   são contadas à parte.
 * - Recebido no mês: cobranças confirmadas com `received_at` no mês corrente (fuso de São Paulo).
 * - Em atraso: cobranças `overdue` (quantidade e valor esperado).
 * - Divergentes: cobranças `divergent` ou com nota de valor divergente.
 * Funções puras (sem I/O); a data de referência é parâmetro.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/lib/admin/overview.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

export interface OverviewSubscription {
  status: string;
  provider: string | null;
  contractedCents: number | null;
  planPriceCents: number | null;
}

export interface OverviewCharge {
  status: string;
  expectedCents: number;
  receivedCents: number | null;
  receivedAt: string | null;
  notes: string | null;
}

export interface PlatformOverview {
  totalClients: number;
  subscriptionsByStatus: Record<string, number>;
  mrrCents: number;
  payingSubscriptions: number;
  manualSubscriptions: number;
  receivedThisMonthCents: number;
  overdueCount: number;
  overdueCents: number;
  divergentCount: number;
  failedEvents: number;
}

/** Mês corrente (`aaaa-mm`) no fuso de São Paulo (UTC-3, sem horário de verão). */
export function currentMonthInSaoPaulo(now: Date): string {
  return new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

/**
 * Calcula os indicadores.
 */
export function buildPlatformOverview(input: {
  totalClients: number;
  subscriptions: readonly OverviewSubscription[];
  charges: readonly OverviewCharge[];
  failedEvents: number;
  now: Date;
}): PlatformOverview {
  const byStatus: Record<string, number> = {};
  let mrr = 0;
  let paying = 0;
  let manual = 0;

  for (const sub of input.subscriptions) {
    byStatus[sub.status] = (byStatus[sub.status] ?? 0) + 1;
    const live = sub.status === "active" || sub.status === "past_due";
    if (!live) continue;

    if (sub.provider === "asaas") {
      paying += 1;
      mrr += sub.contractedCents ?? sub.planPriceCents ?? 0;
    } else {
      manual += 1;
    }
  }

  const month = currentMonthInSaoPaulo(input.now);
  let received = 0;
  let overdueCount = 0;
  let overdueCents = 0;
  let divergent = 0;

  for (const charge of input.charges) {
    if (charge.status === "confirmed" && charge.receivedAt) {
      const receivedMonth = currentMonthInSaoPaulo(new Date(charge.receivedAt));
      if (receivedMonth === month) received += charge.receivedCents ?? charge.expectedCents;
    }
    if (charge.status === "overdue") {
      overdueCount += 1;
      overdueCents += charge.expectedCents;
    }
    if (charge.status === "divergent" || (charge.notes ?? "").startsWith("VALOR_DIVERGENTE")) {
      divergent += 1;
    }
  }

  return {
    totalClients: input.totalClients,
    subscriptionsByStatus: byStatus,
    mrrCents: mrr,
    payingSubscriptions: paying,
    manualSubscriptions: manual,
    receivedThisMonthCents: received,
    overdueCount,
    overdueCents,
    divergentCount: divergent,
    failedEvents: input.failedEvents,
  };
}
