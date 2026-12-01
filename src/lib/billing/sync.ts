/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/sync.ts
 * CAMADA:  Core / Billing (Sincronização de Assinatura com o Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  2.2.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Rede de segurança do webhook: consulta no Asaas a situação REAL da assinatura e de todas as
 * suas cobranças, atualiza o razão (`billing_expected_charges`) e recalcula o estado da
 * assinatura com as mesmas regras do webhook (`billing-state.ts`). É disparada automaticamente:
 * - pela rotina agendada (`reconcile.ts`), sobre as assinaturas que precisam de conferência;
 * - pela tela `/billing`, enquanto o pagamento está pendente (acompanhamento automático).
 * Não existe etapa manual obrigatória.
 *
 * Detalhes:
 * - `minIntervalMs`: ignora a chamada se a assinatura foi atualizada há menos que o intervalo
 *   (protege o provedor de consultas repetidas pela tela).
 * - Ao final a linha é "tocada" (`updated_at`), o que a leva para o fim da fila de conferência.
 * - Eventos de webhook com falha de processamento da organização são marcados como resolvidos
 *   (o estado agora vem do provedor).
 * - Toda chamada ao Asaas é auditada em `billing_provider_requests`.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `charges.ts`, `asaas/subscriptions.ts`, `src/modules/billing/billing-state.ts`
 * - Consumido por: `reconcile.ts` e `src/app/api/billing/sync/route.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação da sincronização manual.
 * - [28/11/2026] v2.1.0: Cobranças removidas no painel do Asaas passam a `canceled` no razão.
 * - [28/11/2026] v2.0.0: Núcleo reutilizável pela rotina automática, intervalo mínimo, toque na
 *   fila e resolução de eventos com falha.
 * - [01/12/2026] v2.2.0: Atualiza as diferenças de troca de plano (avulsas) sem afetar o período pago.
 * =========================================================================================
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AsaasCallContext } from "@/lib/billing/asaas/client";
import {
  getAsaasSubscription,
  listAsaasSubscriptionPayments,
} from "@/lib/billing/asaas/subscriptions";
import {
  applyPaymentToLedger,
  BILLING_PROVIDER,
  saveSubscriptionState,
  subscriptionStateOf,
  SUBSCRIPTION_COLUMNS,
  type SubscriptionRow,
} from "@/lib/billing/charges";
import {
  deriveSubscriptionFromCharges,
  type ChargeSnapshot,
} from "@/modules/billing/billing-state";
import { BillingError } from "@/lib/billing/errors";
import { getAsaasPayment } from "@/lib/billing/asaas/payments";

export interface SyncResult {
  skipped: boolean;
  chargesSynced: number;
  statusBefore: string;
  statusAfter: string;
  subscriptionChanged: boolean;
}

export interface SyncOptions {
  /** Ignora a sincronização se a assinatura foi atualizada há menos que isto (ms). */
  minIntervalMs?: number;
}

/**
 * Sincroniza uma assinatura (linha de `module_subscriptions`) com o Asaas.
 *
 * @param requestedBy Usuário que originou a chamada, ou `null` na rotina agendada
 */
export async function syncSubscriptionRow(
  admin: SupabaseClient,
  row: SubscriptionRow & { updated_at?: string },
  requestedBy: string | null,
  options: SyncOptions = {}
): Promise<SyncResult> {
  const before = subscriptionStateOf(row);

  if (!row.external_subscription_id) {
    throw new BillingError("Esta empresa ainda não possui uma assinatura criada no provedor.", 404);
  }

  if (
    options.minIntervalMs &&
    row.updated_at &&
    Date.now() - new Date(row.updated_at).getTime() < options.minIntervalMs
  ) {
    return {
      skipped: true,
      chargesSynced: 0,
      statusBefore: before.status,
      statusAfter: before.status,
      subscriptionChanged: false,
    };
  }

  const callCtx: AsaasCallContext = {
    organizationId: row.organization_id,
    moduleSlug: row.module_slug,
    requestedBy,
  };

  const [remoteSubscription, remotePayments] = await Promise.all([
    getAsaasSubscription(callCtx, row.external_subscription_id),
    listAsaasSubscriptionPayments(callCtx, row.external_subscription_id),
  ]);

  const snapshots: ChargeSnapshot[] = [];

  for (const payment of remotePayments.data.data ?? []) {
    const ledger = await applyPaymentToLedger(admin, row, payment);
    snapshots.push({ status: ledger.status, dueDate: ledger.dueDate });
  }

  // Cobranças que estão no razão mas não existem mais no provedor (removidas no painel do Asaas):
  // ficam `canceled`. Só vale quando a listagem veio completa.
  if (!remotePayments.data.hasMore) {
    const remoteIds = new Set((remotePayments.data.data ?? []).map((payment) => payment.id));

    const { data: local, error: localError } = await admin
      .from("billing_expected_charges")
      .select("id, external_charge_id")
      .eq("subscription_id", row.id)
      .eq("charge_kind", "subscription")
      .in("status", ["expected", "overdue"]);

    if (localError) throw localError;

    const removedIds = (local ?? [])
      .filter((charge) => charge.external_charge_id && !remoteIds.has(charge.external_charge_id))
      .map((charge) => charge.id);

    if (removedIds.length > 0) {
      const { error: cancelError } = await admin
        .from("billing_expected_charges")
        .update({ status: "canceled", notes: "REMOVIDA_NO_PROVEDOR: a cobrança não existe mais no Asaas." })
        .in("id", removedIds);

      if (cancelError) throw cancelError;
    }
  }

  // Diferenças de troca de plano (cobranças avulsas, fora da assinatura): atualiza o status no
  // razão. Não entram no estado da assinatura (não estendem o período pago).
  const { data: prorations, error: prorationError } = await admin
    .from("billing_expected_charges")
    .select("external_charge_id")
    .eq("subscription_id", row.id)
    .eq("charge_kind", "proration")
    .in("status", ["expected", "overdue"]);
  if (prorationError) throw prorationError;

  for (const proration of prorations ?? []) {
    if (!proration.external_charge_id) continue;
    const remote = await getAsaasPayment(callCtx, proration.external_charge_id as string);
    await applyPaymentToLedger(admin, row, remote.data);
  }

  const after = deriveSubscriptionFromCharges(
    before,
    snapshots,
    remoteSubscription.data.deleted ? "INACTIVE" : remoteSubscription.data.status,
    new Date().toISOString()
  );

  const subscriptionChanged = await saveSubscriptionState(admin, row, after);

  if (!subscriptionChanged) {
    // Toca a linha (dispara o trigger de updated_at): vai para o fim da fila de conferência.
    const { error } = await admin
      .from("module_subscriptions")
      .update({ status: after.status })
      .eq("id", row.id);

    if (error) throw error;
  }

  // O estado agora vem do provedor: eventos que falharam ao processar ficam resolvidos.
  const { error: eventsError } = await admin
    .from("billing_events")
    .update({ processed_at: new Date().toISOString() })
    .eq("organization_id", row.organization_id)
    .is("processed_at", null)
    .not("processing_error", "is", null);

  if (eventsError) {
    console.error("[GenteSync][Billing] Falha ao resolver eventos com erro:", eventsError);
  }

  return {
    skipped: false,
    chargesSynced: snapshots.length,
    statusBefore: before.status,
    statusAfter: after.status,
    subscriptionChanged,
  };
}

/**
 * Sincroniza a assinatura de um módulo da organização (acionada pela tela de cobrança).
 *
 * @throws {BillingError} quando a organização não tem assinatura criada no provedor
 */
export async function syncModuleSubscription(
  organizationId: string,
  moduleSlug: string,
  requestedBy: string | null,
  options: SyncOptions = {}
): Promise<SyncResult> {
  const admin = createAdminClient();

  const { data, error } = await admin
    .from("module_subscriptions")
    .select(`${SUBSCRIPTION_COLUMNS}, updated_at`)
    .eq("organization_id", organizationId)
    .eq("module_slug", moduleSlug)
    .eq("provider", BILLING_PROVIDER)
    .maybeSingle();

  if (error) throw error;

  if (!data) {
    throw new BillingError("Esta empresa ainda não possui uma assinatura criada no provedor.", 404);
  }

  return syncSubscriptionRow(admin, data as SubscriptionRow & { updated_at: string }, requestedBy, options);
}
