/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/reconcile.ts
 * CAMADA:  Core / Billing (Reconciliação Automática de Assinaturas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Rotina agendada que confere com o Asaas somente as assinaturas que precisam (ver
 * `reconcile-policy.ts`), em lotes e dentro de um orçamento de tempo, para escalar com o número
 * de clientes: assinaturas saudáveis não geram chamadas ao provedor.
 * - Pré-filtro no banco (status e datas) limita o que é lido; a política refina e ordena.
 * - Eventos de webhook com falha de processamento têm prioridade máxima.
 * - Falha em uma assinatura não interrompe as demais.
 * - A fila é justa: cada conferência atualiza `updated_at`, e as mais antigas vêm primeiro.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `sync.ts`, `src/modules/billing/reconcile-policy.ts`
 * - Consumido por: `src/app/api/cron/billing-sync/route.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação da reconciliação automática.
 * =========================================================================================
 */

import { createAdminClient } from "@/lib/supabase/admin";
import {
  BILLING_PROVIDER,
  SUBSCRIPTION_COLUMNS,
  type SubscriptionRow,
} from "@/lib/billing/charges";
import { syncSubscriptionRow } from "@/lib/billing/sync";
import {
  ACTIVE_HEALTH_CHECK_MS,
  ACTIVE_RENEWAL_WINDOW_MS,
  selectForReconciliation,
  type ReconcileCandidate,
} from "@/modules/billing/reconcile-policy";

export interface ReconcileOptions {
  /** Máximo de assinaturas conferidas por execução. */
  limit?: number;
  /** Tempo máximo da execução (ms); ao estourar, o restante fica para a próxima. */
  budgetMs?: number;
}

export interface ReconcileReport {
  considered: number;
  selected: number;
  synced: number;
  changed: number;
  failed: number;
  stoppedByBudget: boolean;
  reasons: Record<string, number>;
}

type CandidateRow = SubscriptionRow & {
  created_at: string;
  updated_at: string;
};

const PREFILTER_LIMIT = 500;

/**
 * Executa uma rodada de reconciliação.
 */
export async function reconcileDueSubscriptions(
  options: ReconcileOptions = {}
): Promise<ReconcileReport> {
  const limit = options.limit ?? 25;
  const budgetMs = options.budgetMs ?? 45_000;
  const startedAt = Date.now();
  const nowIso = new Date(startedAt).toISOString();
  const admin = createAdminClient();

  const renewalLimit = new Date(startedAt + ACTIVE_RENEWAL_WINDOW_MS).toISOString();
  const healthLimit = new Date(startedAt - ACTIVE_HEALTH_CHECK_MS).toISOString();

  // 1. Pré-filtro no banco: só o que pode precisar de conferência.
  const { data, error } = await admin
    .from("module_subscriptions")
    .select(`${SUBSCRIPTION_COLUMNS}, created_at, updated_at`)
    .eq("provider", BILLING_PROVIDER)
    .not("external_subscription_id", "is", null)
    .or(
      [
        "status.in.(pending,past_due)",
        `and(status.eq.active,current_period_end.lte.${renewalLimit})`,
        `and(status.eq.active,updated_at.lte.${healthLimit})`,
      ].join(",")
    )
    .order("updated_at", { ascending: true })
    .limit(PREFILTER_LIMIT);

  if (error) throw error;

  const rows = (data ?? []) as CandidateRow[];

  // 2. Organizações com evento de webhook que falhou ao processar (prioridade máxima).
  const { data: failed, error: failedError } = await admin
    .from("billing_events")
    .select("organization_id")
    .is("processed_at", null)
    .not("processing_error", "is", null)
    .limit(PREFILTER_LIMIT);

  if (failedError) throw failedError;

  const orgsWithFailure = new Set((failed ?? []).map((e) => e.organization_id as string));

  // Assinaturas de organizações com falha entram mesmo fora do pré-filtro.
  const knownIds = new Set(rows.map((r) => r.id));
  if (orgsWithFailure.size > 0) {
    const { data: extra, error: extraError } = await admin
      .from("module_subscriptions")
      .select(`${SUBSCRIPTION_COLUMNS}, created_at, updated_at`)
      .eq("provider", BILLING_PROVIDER)
      .not("external_subscription_id", "is", null)
      .in("organization_id", Array.from(orgsWithFailure));

    if (extraError) throw extraError;
    for (const row of (extra ?? []) as CandidateRow[]) {
      if (!knownIds.has(row.id)) rows.push(row);
    }
  }

  // 3. Política: quem precisa, em ordem de prioridade.
  const candidates = rows.map((row) => ({
    ...row,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    currentPeriodEnd: row.current_period_end,
    hasFailedEvent: orgsWithFailure.has(row.organization_id),
  })) satisfies Array<ReconcileCandidate & CandidateRow>;

  const selected = selectForReconciliation(candidates, startedAt, limit);

  const report: ReconcileReport = {
    considered: rows.length,
    selected: selected.length,
    synced: 0,
    changed: 0,
    failed: 0,
    stoppedByBudget: false,
    reasons: {},
  };

  // 4. Confere em sequência, respeitando o orçamento de tempo.
  for (const item of selected) {
    if (Date.now() - startedAt >= budgetMs) {
      report.stoppedByBudget = true;
      break;
    }

    report.reasons[item.decision.reason] = (report.reasons[item.decision.reason] ?? 0) + 1;

    try {
      const result = await syncSubscriptionRow(admin, item, null);
      report.synced += 1;
      if (result.subscriptionChanged) report.changed += 1;
    } catch (err) {
      report.failed += 1;
      console.error(
        "[GenteSync][Reconcile] Falha ao conferir a assinatura",
        item.id,
        err instanceof Error ? err.message : err
      );
    }
  }

  console.log(
    `[GenteSync][Reconcile] ${nowIso} considered=${report.considered} selected=${report.selected} synced=${report.synced} changed=${report.changed} failed=${report.failed}`
  );

  return report;
}
