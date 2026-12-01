/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/webhook.ts
 * CAMADA:  Core / Billing (Processamento de Webhooks do Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.2.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Processa um evento do Asaas depois de autenticado pela rota:
 * 1. Identifica a assinatura local pelo id da assinatura do provedor. A conta Asaas pode ser
 *    compartilhada com outros produtos: eventos sem assinatura nossa são IGNORADOS (sem gravar
 *    nada) e respondidos com 200.
 * 2. Persiste o evento em `billing_events` (idempotência pelo `id` do evento; entrega "pelo
 *    menos uma vez"). Evento já processado é descartado.
 * 3. Atualiza o razão de cobranças e o estado da assinatura (`billing-state.ts`).
 * 4. Erro de processamento é gravado no evento, e NÃO é propagado: o Asaas deve receber 200 para
 *    não pausar a fila. A sincronização manual corrige o estado depois.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `charges.ts`, `src/modules/billing/billing-state.ts`
 * - Tabelas: `billing_events`, `billing_expected_charges`, `module_subscriptions`
 * - Consumido por: `src/app/api/webhooks/billing/route.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do processamento de webhooks do Asaas.
 * - [01/12/2026] v1.2.0: Diferenças de troca de plano (cobranças avulsas) atualizam só o razão.
 * - [30/11/2026] v1.1.0: Cobrança nova (`PAYMENT_CREATED`) passa por `syncSubscriptionPricingSafely` (desconto/cortesia).
 * =========================================================================================
 */

import { syncSubscriptionPricingSafely } from "@/lib/billing/pricing-sync";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  applyPaymentToLedger,
  BILLING_PROVIDER,
  saveSubscriptionState,
  subscriptionStateOf,
  SUBSCRIPTION_COLUMNS,
  type PaymentLike,
  type SubscriptionRow,
} from "@/lib/billing/charges";
import { subscriptionAfterCharge } from "@/modules/billing/billing-state";

export type WebhookOutcome = "ignored" | "duplicate" | "processed" | "failed";

export interface WebhookResult {
  outcome: WebhookOutcome;
  detail?: string;
}

interface AsaasWebhookPayload {
  id?: string;
  event?: string;
  payment?: (PaymentLike & { subscription?: string | null }) | null;
  subscription?: { id?: string } | null;
}

const CANCEL_EVENTS = new Set(["SUBSCRIPTION_INACTIVATED", "SUBSCRIPTION_DELETED"]);

/**
 * Processa um evento de webhook do Asaas.
 *
 * @throws {Error} somente quando a persistência do evento falha (a rota responde 500 e o
 *   Asaas reenvia)
 */
export async function processAsaasWebhook(payload: unknown): Promise<WebhookResult> {
  const body = (payload ?? {}) as AsaasWebhookPayload;

  if (typeof body.id !== "string" || typeof body.event !== "string") {
    return { outcome: "ignored", detail: "payload sem id/event" };
  }

  const providerSubscriptionId = body.payment?.subscription ?? body.subscription?.id ?? null;
  const admin = createAdminClient();
  let row: SubscriptionRow | null = null;
  let isProration = false;

  if (providerSubscriptionId) {
    const { data: sub, error: subError } = await admin
      .from("module_subscriptions")
      .select(SUBSCRIPTION_COLUMNS)
      .eq("provider", BILLING_PROVIDER)
      .eq("external_subscription_id", providerSubscriptionId)
      .maybeSingle();
    if (subError) throw subError;
    row = (sub as SubscriptionRow | null) ?? null;
  } else if (body.payment?.id) {
    // Cobrança avulsa: só tratamos as diferenças de troca de plano registradas no razão.
    const { data: ledger, error: ledgerError } = await admin
      .from("billing_expected_charges")
      .select("subscription_id")
      .eq("provider", BILLING_PROVIDER)
      .eq("external_charge_id", body.payment.id)
      .eq("charge_kind", "proration")
      .maybeSingle();
    if (ledgerError) throw ledgerError;
    if (ledger?.subscription_id) {
      const { data: sub, error: subError } = await admin
        .from("module_subscriptions")
        .select(SUBSCRIPTION_COLUMNS)
        .eq("id", ledger.subscription_id)
        .maybeSingle();
      if (subError) throw subError;
      row = (sub as SubscriptionRow | null) ?? null;
      isProration = Boolean(row);
    }
  }

  if (!row) {
    return { outcome: "ignored", detail: "evento não pertence ao GenteSync" };
  }

  // Persiste o evento (idempotência pelo id do evento).
  const { data: inserted, error: insertError } = await admin
    .from("billing_events")
    .insert({
      provider: BILLING_PROVIDER,
      external_event_id: body.id,
      event_type: body.event,
      organization_id: row.organization_id,
      payload,
    })
    .select("id")
    .single();

  let eventRowId: string;

  if (insertError) {
    if (insertError.code !== "23505") throw insertError;

    const { data: existing, error: readError } = await admin
      .from("billing_events")
      .select("id, processed_at")
      .eq("provider", BILLING_PROVIDER)
      .eq("external_event_id", body.id)
      .single();

    if (readError) throw readError;
    if (existing.processed_at) {
      return { outcome: "duplicate" };
    }
    eventRowId = existing.id;
  } else {
    eventRowId = inserted.id;
  }

  try {
    if (isProration && body.payment?.id) {
      // Diferença de troca de plano: só o razão (não estende o período pago nem muda a assinatura).
      await applyPaymentToLedger(admin, row, body.payment);
    } else {
      await applyEvent(admin, row, body);
    }

    // Cobrança nova gerada pelo Asaas: confere valor de desconto/cortesia (nunca derruba o evento).
    if (body.event === "PAYMENT_CREATED") {
      await syncSubscriptionPricingSafely(row.organization_id, row.module_slug);
    }

    await admin
      .from("billing_events")
      .update({ processed_at: new Date().toISOString(), processing_error: null })
      .eq("id", eventRowId);

    return { outcome: "processed" };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[GenteSync][Webhook] Falha ao processar o evento:", body.event, message);

    await admin
      .from("billing_events")
      .update({ processing_error: message.slice(0, 1000) })
      .eq("id", eventRowId);

    return { outcome: "failed", detail: message };
  }
}

/**
 * Aplica o efeito do evento no razão e na assinatura.
 */
async function applyEvent(
  admin: ReturnType<typeof createAdminClient>,
  row: SubscriptionRow,
  body: AsaasWebhookPayload
): Promise<void> {
  if (body.event && CANCEL_EVENTS.has(body.event)) {
    const state = subscriptionStateOf(row);
    await saveSubscriptionState(admin, row, {
      ...state,
      status: "canceled",
      canceledAt: state.canceledAt ?? new Date().toISOString(),
    });
    return;
  }

  if (body.payment?.id) {
    const ledger = await applyPaymentToLedger(admin, row, body.payment);
    const next = subscriptionAfterCharge(
      subscriptionStateOf(row),
      { status: ledger.status, dueDate: ledger.dueDate },
      ledger.changed
    );

    if (next) {
      await saveSubscriptionState(admin, row, next);
    }
  }
}
