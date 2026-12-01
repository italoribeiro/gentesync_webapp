/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/charges.ts
 * CAMADA:  Core / Billing (Razão de Cobranças Esperadas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.2.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Grava no razão `billing_expected_charges` (o que esperamos receber) cada cobrança vista no
 * Asaas, seja via webhook ou via sincronização:
 * - Cobrança nova: o valor ESPERADO vem do plano (`plans.price_cents`), não do provedor. Assim,
 *   qualquer valor diferente cobrado pelo Asaas fica visível no batimento de contas.
 * - Cobrança existente: o status só avança (sem regressão por eventos fora de ordem).
 * - Pago: `received_amount_cents` e `received_at`. Se o valor da cobrança no provedor difere do
 *   esperado, registra o alerta em `notes` (o status continua `confirmed`; `divergent` fica
 *   reservado para chargebacks).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/modules/billing/billing-state.ts`, `src/modules/billing/asaas-mapping.ts`
 * - Consumido por: `src/lib/billing/webhook.ts` e `src/lib/billing/sync.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação da gravação de cobranças no razão e do estado da assinatura.
 * - [29/11/2026] v1.1.0: Mudança de assinatura readmite linhas "Fora do plano" (`releaseOutOfPlanRowsSafely`);
 *   valor esperado de cobrança nova = preço do plano com o desconto vigente no vencimento.
 * - [01/12/2026] v1.2.0: Downgrade agendado (plano novo a partir da data de efeito).
 * =========================================================================================
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { releaseOutOfPlanRowsSafely } from "@/lib/plan-usage";
import { loadDiscountRules } from "@/lib/billing/pricing-sync";
import { priceOnDate } from "@/modules/billing/pricing";
import { reaisToCents, referencePeriodOf } from "@/modules/billing/asaas-mapping";
import {
  chargeStatusFromAsaas,
  mergeChargeStatus,
  type ChargeStatus,
  type SubscriptionState,
  type SubscriptionStatus,
} from "@/modules/billing/billing-state";

export const BILLING_PROVIDER = "asaas";

/** Linha de `module_subscriptions` necessária para registrar cobranças. */
export interface SubscriptionRow {
  id: string;
  organization_id: string;
  module_slug: string;
  plan_id: string | null;
  status: string;
  past_due_since: string | null;
  current_period_end: string | null;
  canceled_at: string | null;
  external_subscription_id: string | null;
  /** Valor contratado (centavos). Nulo em assinaturas antigas: vale o preço do plano. */
  contracted_price_cents: number | null;
  /** Downgrade agendado (plano e data de efeito). */
  pending_plan_id?: string | null;
  pending_plan_effective_on?: string | null;
}

export const SUBSCRIPTION_COLUMNS =
  "id, organization_id, module_slug, plan_id, status, past_due_since, current_period_end, canceled_at, external_subscription_id, contracted_price_cents, pending_plan_id, pending_plan_effective_on";

/** Campos da cobrança do Asaas usados no razão. */
export interface PaymentLike {
  id: string;
  status?: string | null;
  value?: number | null;
  dueDate?: string | null;
  deleted?: boolean | null;
  paymentDate?: string | null;
  confirmedDate?: string | null;
}

export interface LedgerResult {
  status: ChargeStatus;
  /** true se o status da cobrança mudou (ou se a cobrança é nova). */
  changed: boolean;
  dueDate: string | null;
}

/**
 * Grava (ou atualiza) a cobrança no razão e devolve o status final.
 */
export async function applyPaymentToLedger(
  admin: SupabaseClient,
  sub: SubscriptionRow,
  payment: PaymentLike
): Promise<LedgerResult> {
  const incoming = chargeStatusFromAsaas(payment.status, payment.deleted);
  const providerValueCents =
    typeof payment.value === "number" ? reaisToCents(payment.value) : null;

  const { data: existing, error: readError } = await admin
    .from("billing_expected_charges")
    .select("id, status, due_date, expected_amount_cents")
    .eq("provider", BILLING_PROVIDER)
    .eq("external_charge_id", payment.id)
    .maybeSingle();

  if (readError) throw readError;

  const receivedAt =
    incoming === "confirmed"
      ? payment.paymentDate ?? payment.confirmedDate ?? null
      : null;

  if (existing) {
    const merged = mergeChargeStatus(existing.status as ChargeStatus, incoming);
    const dueDate = payment.dueDate ?? existing.due_date ?? null;
    const patch: Record<string, unknown> = { status: merged };

    if (payment.dueDate) {
      patch.due_date = payment.dueDate;
      patch.reference_period = referencePeriodOf(payment.dueDate);
    }

    if (merged === "confirmed" && providerValueCents !== null) {
      patch.received_amount_cents = providerValueCents;
      patch.received_at = receivedAt ? new Date(`${receivedAt}T12:00:00-03:00`).toISOString() : new Date().toISOString();

      if (providerValueCents !== existing.expected_amount_cents) {
        patch.notes = `VALOR_DIVERGENTE: esperado ${existing.expected_amount_cents} centavos, cobrado ${providerValueCents}.`;
      }
    }

    const { error } = await admin
      .from("billing_expected_charges")
      .update(patch)
      .eq("id", existing.id);

    if (error) throw error;

    return { status: merged, changed: merged !== existing.status, dueDate };
  }

  // Cobrança nova: o valor esperado é o preço do plano com o desconto vigente no vencimento
  // (`modules/billing/pricing.ts`); sem plano, o valor contratado.
  let expectedCents = providerValueCents ?? 0;
  // Downgrade agendado: cobrança com vencimento a partir da data de efeito usa o plano novo.
  const chargePlanId =
    sub.pending_plan_id && sub.pending_plan_effective_on && payment.dueDate && payment.dueDate >= sub.pending_plan_effective_on
      ? sub.pending_plan_id
      : sub.plan_id;

  if (chargePlanId) {
    const { data: plan, error: planError } = await admin
      .from("plans")
      .select("price_cents")
      .eq("id", chargePlanId)
      .maybeSingle();

    if (planError) throw planError;
    if (plan) {
      const rules = await loadDiscountRules(admin, sub.organization_id, sub.module_slug);
      expectedCents = payment.dueDate
        ? priceOnDate(plan.price_cents, rules, payment.dueDate)
        : plan.price_cents;
    }
  } else if (sub.contracted_price_cents !== null && sub.contracted_price_cents !== undefined) {
    expectedCents = sub.contracted_price_cents;
  }

  const dueDate = payment.dueDate ?? null;
  const diverges = providerValueCents !== null && providerValueCents !== expectedCents;

  const { error: insertError } = await admin.from("billing_expected_charges").insert({
    organization_id: sub.organization_id,
    module_slug: sub.module_slug,
    subscription_id: sub.id,
    plan_id: chargePlanId,
    provider: BILLING_PROVIDER,
    external_subscription_id: sub.external_subscription_id,
    external_charge_id: payment.id,
    reference_period: dueDate ? referencePeriodOf(dueDate) : new Date().toISOString().slice(0, 7),
    due_date: dueDate,
    expected_amount_cents: expectedCents,
    status: incoming,
    received_amount_cents: incoming === "confirmed" ? providerValueCents : null,
    received_at: receivedAt ? new Date(`${receivedAt}T12:00:00-03:00`).toISOString() : null,
    notes: diverges
      ? `VALOR_DIVERGENTE: esperado ${expectedCents} centavos, cobrado ${providerValueCents}.`
      : null,
  });

  if (insertError) throw insertError;

  return { status: incoming, changed: true, dueDate };
}

/**
 * Retrato do estado da assinatura (colunas de `module_subscriptions`).
 */
export function subscriptionStateOf(row: SubscriptionRow): SubscriptionState {
  return {
    status: row.status as SubscriptionStatus,
    pastDueSince: row.past_due_since,
    currentPeriodEnd: row.current_period_end,
    canceledAt: row.canceled_at,
  };
}

/**
 * Grava o novo estado da assinatura, somente se algo mudou. Devolve true quando gravou.
 */
export async function saveSubscriptionState(
  admin: SupabaseClient,
  row: SubscriptionRow,
  next: SubscriptionState
): Promise<boolean> {
  const current = subscriptionStateOf(row);

  const same =
    current.status === next.status &&
    current.pastDueSince === next.pastDueSince &&
    current.currentPeriodEnd === next.currentPeriodEnd &&
    current.canceledAt === next.canceledAt;

  if (same) return false;

  const { error } = await admin
    .from("module_subscriptions")
    .update({
      status: next.status,
      past_due_since: next.pastDueSince,
      current_period_end: next.currentPeriodEnd,
      canceled_at: next.canceledAt,
    })
    .eq("id", row.id);

  if (error) throw error;

  // Pagamento, renovação ou troca de plano podem abrir espaço no limite de vidas: readmite as
  // linhas "Fora do plano" (nunca derruba o processamento da cobrança).
  await releaseOutOfPlanRowsSafely(row.organization_id, row.module_slug);
  return true;
}