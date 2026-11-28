/**
 * =========================================================================================
 * ARQUIVO: src/modules/billing/reconcile-policy.ts
 * CAMADA:  Domain / Business Rules (Política de Reconciliação Automática de Assinaturas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Decide, sem I/O, QUAIS assinaturas precisam ser conferidas com o provedor na rotina
 * automática, para que o custo não cresça com o número de clientes (o webhook é o caminho
 * principal; a rotina é a rede de segurança). Assinaturas saudáveis NÃO são consultadas.
 *
 * Prioridade (menor número = mais urgente):
 *  0. Evento de webhook recebido mas com falha de processamento.
 *  1. `pending`: aguardando o primeiro pagamento (se criada há menos de 45 dias; mais
 *     antigas são tratadas como checkout abandonado).
 *  2. `past_due`: em atraso (pode ter pago sem o aviso chegar).
 *  3. `active` com o período pago terminando em até 3 dias ou já vencido, sem renovação
 *     confirmada.
 *  4. `active` sem nenhuma conferência há 7 dias ou mais (detecta cancelamentos feitos
 *     direto no provedor).
 * `canceled` e `inactive` nunca são consultadas. Dentro da mesma prioridade, as mais
 * antigas sem atualização (`updated_at`) vêm primeiro: filas justas.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/lib/billing/reconcile.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação da política de reconciliação automática.
 * =========================================================================================
 */

export const MS_HOUR = 60 * 60 * 1000;
export const MS_DAY = 24 * MS_HOUR;

export const PENDING_MIN_AGE_MS = 1 * MS_HOUR;
export const PENDING_MAX_AGE_MS = 45 * MS_DAY;
export const ACTIVE_RENEWAL_WINDOW_MS = 3 * MS_DAY;
export const ACTIVE_HEALTH_CHECK_MS = 7 * MS_DAY;

/** Dados de uma assinatura relevantes para decidir se deve ser conferida. */
export interface ReconcileCandidate {
  id: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  currentPeriodEnd: string | null;
  hasFailedEvent: boolean;
}

export interface ReconcileDecision {
  needed: boolean;
  /** 0 = mais urgente. Só significativo quando `needed` é true. */
  priority: number;
  reason: string;
}

const NO: ReconcileDecision = { needed: false, priority: 99, reason: "saudavel" };

/**
 * Decide se a assinatura precisa ser conferida com o provedor.
 */
export function decideReconciliation(
  candidate: ReconcileCandidate,
  nowMs: number
): ReconcileDecision {
  if (candidate.status === "canceled" || candidate.status === "inactive") {
    return NO;
  }

  if (candidate.hasFailedEvent) {
    return { needed: true, priority: 0, reason: "evento_com_falha" };
  }

  const sinceUpdate = nowMs - new Date(candidate.updatedAt).getTime();

  if (candidate.status === "pending") {
    const age = nowMs - new Date(candidate.createdAt).getTime();
    if (age > PENDING_MAX_AGE_MS) return { ...NO, reason: "checkout_abandonado" };
    return sinceUpdate >= PENDING_MIN_AGE_MS
      ? { needed: true, priority: 1, reason: "aguardando_pagamento" }
      : { ...NO, reason: "conferida_recentemente" };
  }

  if (candidate.status === "past_due") {
    return sinceUpdate >= PENDING_MIN_AGE_MS
      ? { needed: true, priority: 2, reason: "em_atraso" }
      : { ...NO, reason: "conferida_recentemente" };
  }

  if (candidate.status === "active") {
    const periodEnd = candidate.currentPeriodEnd
      ? new Date(candidate.currentPeriodEnd).getTime()
      : null;

    if (
      periodEnd !== null &&
      periodEnd - nowMs <= ACTIVE_RENEWAL_WINDOW_MS &&
      sinceUpdate >= PENDING_MIN_AGE_MS
    ) {
      return { needed: true, priority: 3, reason: "renovacao_proxima_ou_vencida" };
    }

    if (sinceUpdate >= ACTIVE_HEALTH_CHECK_MS) {
      return { needed: true, priority: 4, reason: "conferencia_periodica" };
    }
  }

  return NO;
}

/**
 * Ordena os candidatos que precisam de conferência: prioridade e, em seguida, o mais antigo
 * sem atualização.
 */
export function selectForReconciliation<T extends ReconcileCandidate>(
  candidates: T[],
  nowMs: number,
  limit: number
): Array<T & { decision: ReconcileDecision }> {
  return candidates
    .map((candidate) => ({ ...candidate, decision: decideReconciliation(candidate, nowMs) }))
    .filter((candidate) => candidate.decision.needed)
    .sort(
      (a, b) =>
        a.decision.priority - b.decision.priority ||
        new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()
    )
    .slice(0, limit);
}
