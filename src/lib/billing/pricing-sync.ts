/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/pricing-sync.ts
 * CAMADA:  Core / Billing (Aplicação do Preço Efetivo no Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    30/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Deixa a assinatura do Asaas de acordo com o preço efetivo (`modules/billing/pricing.ts`):
 * preço do plano, desconto pela data de vencimento e cortesia. É idempotente e se corrige
 * sozinha; é chamada ao criar/encerrar desconto ou cortesia, ao mudar o preço de um plano, quando
 * o Asaas gera uma cobrança nova (webhook) e na rotina diária.
 * 1. CORTESIA em vigor: remove as cobranças em aberto com vencimento antes do fim da cortesia
 *    (razão: `canceled`, nota `CORTESIA`) e adia o próximo vencimento da assinatura para o fim
 *    da cortesia. No fim, o Asaas volta a cobrar sozinho.
 * 2. COBRANÇAS JÁ GERADAS: ajusta o valor das cobranças do próximo ciclo (pendentes, com vencimento
 *    depois do último pagamento confirmado) e, quando pedido (`includeOpenCharges`, desconto "já
 *    na fatura em aberto"), também das cobranças em aberto do ciclo atual. Atualiza o valor esperado
 *    no razão (nota `PRECO_AJUSTADO`).
 * 3. ASSINATURA: valor = preço efetivo no próximo vencimento; grava `contracted_price_cents`.
 * Assinaturas manuais (sem Asaas) só têm o valor contratado atualizado.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `modules/billing/pricing.ts`, `modules/admin/price-change.ts`, `lib/billing/asaas/*`
 * - Consumido por: `lib/admin/commercial.ts`, `lib/admin/plans.ts`, `lib/billing/webhook.ts`,
 *   `app/api/cron/billing-sync`
 *
 * CHANGELOG:
 * - [30/11/2026] v1.0.0: Criação.
 * - [01/12/2026] v1.1.0: Downgrade agendado: cobranças a partir da data de efeito com o preço do plano novo.
 * =========================================================================================
 */

import { io } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { ASAAS_PROVIDER, type AsaasCallContext } from "@/lib/billing/asaas/client";
import {
  getAsaasSubscription,
  listAsaasSubscriptionPayments,
  updateAsaasPaymentValue,
  updateAsaasSubscriptionNextDueDate,
  updateAsaasSubscriptionValue,
} from "@/lib/billing/asaas/subscriptions";
import { deleteAsaasPayment } from "@/lib/billing/asaas/payments";
import { centsToReais, dateInSaoPaulo, reaisToCents } from "@/modules/billing/asaas-mapping";
import { chargesForNextCycle, paidThroughDateOf } from "@/modules/admin/price-change";
import {
  courtesyCovers,
  MIN_CHARGE_CENTS,
  priceOnDate,
  type DiscountRule,
} from "@/modules/billing/pricing";

export interface PricingSyncReport {
  deletedCharges: number;
  updatedCharges: number;
  subscriptionValueChanged: boolean;
  nextDueDateChanged: boolean;
  contractedCents: number | null;
}

interface SubscriptionPricingRow {
  id: string;
  organization_id: string;
  module_slug: string;
  plan_id: string | null;
  provider: string | null;
  external_subscription_id: string | null;
  contracted_price_cents: number | null;
  courtesy_until: string | null;
  pending_plan_id: string | null;
  pending_plan_effective_on: string | null;
  current_period_end: string | null;
}

const OPEN = new Set(["PENDING", "OVERDUE"]);

/**
 * Descontos (todos, inclusive encerrados: o encerramento é a data de fim) da empresa no módulo.
 */
export async function loadDiscountRules(
  admin: SupabaseClient,
  organizationId: string,
  moduleSlug: string
): Promise<DiscountRule[]> {
  const { data, error } = await admin
    .from("subscription_discounts")
    .select("id, kind, percent_off, amount_off_cents, price_cents, starts_on, ends_on, created_at")
    .eq("organization_id", organizationId)
    .eq("module_slug", moduleSlug);

  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id as string,
    kind: row.kind as DiscountRule["kind"],
    percentOff: row.percent_off === null ? null : Number(row.percent_off),
    amountOffCents: (row.amount_off_cents as number | null) ?? null,
    priceCents: (row.price_cents as number | null) ?? null,
    startsOn: row.starts_on as string,
    endsOn: (row.ends_on as string | null) ?? null,
    createdAt: row.created_at as string,
  }));
}

/** Primeiro dia sem cortesia (`AAAA-MM-DD`, São Paulo), ou nulo se não houver cortesia futura. */
export function courtesyEndDateOf(courtesyUntil: string | null, now: Date): string | null {
  if (!courtesyUntil) return null;
  const end = new Date(courtesyUntil);
  if (end.getTime() <= now.getTime()) return null;
  return dateInSaoPaulo(end);
}

/**
 * Aplica o preço efetivo à assinatura da empresa.
 */
export async function syncSubscriptionPricing(
  organizationId: string,
  moduleSlug: string,
  requestedBy: string | null,
  options: { includeOpenCharges?: boolean } = {}
): Promise<PricingSyncReport> {
  const admin = createAdminClient();
  await io();
  const now = new Date();
  const today = dateInSaoPaulo(now);
  const report: PricingSyncReport = {
    deletedCharges: 0,
    updatedCharges: 0,
    subscriptionValueChanged: false,
    nextDueDateChanged: false,
    contractedCents: null,
  };

  const { data: sub, error } = await admin
    .from("module_subscriptions")
    .select("id, organization_id, module_slug, plan_id, provider, external_subscription_id, contracted_price_cents, courtesy_until, pending_plan_id, pending_plan_effective_on, current_period_end")
    .eq("organization_id", organizationId)
    .eq("module_slug", moduleSlug)
    .maybeSingle();

  if (error) throw error;
  const row = sub as SubscriptionPricingRow | null;
  if (!row?.plan_id) return report;

  const { data: plan, error: planError } = await admin
    .from("plans")
    .select("price_cents")
    .eq("id", row.plan_id)
    .maybeSingle();
  if (planError) throw planError;
  if (!plan) return report;

  const listCents = plan.price_cents as number;
  const rules = await loadDiscountRules(admin, organizationId, moduleSlug);

  // Downgrade agendado: a partir da data de efeito, vale o preço do plano novo.
  let pendingListCents: number | null = null;
  if (row.pending_plan_id && row.pending_plan_effective_on) {
    const { data: pendingPlan } = await admin.from("plans").select("price_cents").eq("id", row.pending_plan_id).maybeSingle();
    pendingListCents = (pendingPlan?.price_cents as number | undefined) ?? null;
  }
  const priceFor = (date: string) =>
    pendingListCents !== null && row.pending_plan_effective_on && date >= row.pending_plan_effective_on
      ? priceOnDate(pendingListCents, rules, date)
      : priceOnDate(listCents, rules, date);
  const courtesyEnd = courtesyEndDateOf(row.courtesy_until, now);

  const saveContracted = async (cents: number) => {
    report.contractedCents = cents;
    if (cents === row.contracted_price_cents) return;
    const { error: updateError } = await admin
      .from("module_subscriptions")
      .update({ contracted_price_cents: cents })
      .eq("id", row.id);
    if (updateError) throw updateError;
  };

  if (row.provider !== ASAAS_PROVIDER || !row.external_subscription_id) {
    await saveContracted(priceFor(today));
    return report;
  }

  const callCtx: AsaasCallContext = { organizationId, moduleSlug, requestedBy };
  const subscriptionId = row.external_subscription_id;
  const [remote, listed] = await Promise.all([
    getAsaasSubscription(callCtx, subscriptionId),
    listAsaasSubscriptionPayments(callCtx, subscriptionId),
  ]);

  if (remote.data.deleted || remote.data.status === "INACTIVE" || remote.data.status === "EXPIRED") {
    await saveContracted(priceFor(today));
    return report;
  }

  const payments = (listed.data.data ?? []).filter((payment) => !payment.deleted);
  const deleted = new Set<string>();

  // 1. Cortesia: nada é cobrado com vencimento antes do fim da cortesia.
  let nextDueDate = remote.data.nextDueDate ?? today;
  if (courtesyEnd) {
    if (nextDueDate < courtesyEnd) {
      await updateAsaasSubscriptionNextDueDate(callCtx, subscriptionId, courtesyEnd);
      nextDueDate = courtesyEnd;
      report.nextDueDateChanged = true;
    }

    for (const payment of payments) {
      if (!payment.status || !OPEN.has(payment.status) || !payment.dueDate) continue;
      if (!courtesyCovers(courtesyEnd, payment.dueDate)) continue;

      await deleteAsaasPayment(callCtx, payment.id);
      deleted.add(payment.id);
      report.deletedCharges += 1;

      const { error: ledgerError } = await admin
        .from("billing_expected_charges")
        .update({ status: "canceled", notes: `CORTESIA: cobrança suspensa até ${courtesyEnd}.` })
        .eq("provider", ASAAS_PROVIDER)
        .eq("external_charge_id", payment.id)
        .in("status", ["expected", "overdue"]);
      if (ledgerError) throw ledgerError;
    }
  }

  // 2. Cobranças já geradas: valor pela data de vencimento.
  const targets = new Set(chargesForNextCycle(payments, paidThroughDateOf(row.current_period_end)));
  if (options.includeOpenCharges) {
    for (const payment of payments) {
      if (payment.status && OPEN.has(payment.status)) targets.add(payment.id);
    }
  }

  for (const payment of payments) {
    if (!targets.has(payment.id) || deleted.has(payment.id) || !payment.dueDate) continue;
    const desired = priceFor(payment.dueDate);
    const current = typeof payment.value === "number" ? reaisToCents(payment.value) : null;
    if (current === desired || desired < MIN_CHARGE_CENTS) continue;

    await updateAsaasPaymentValue(callCtx, payment.id, centsToReais(desired));
    report.updatedCharges += 1;

    const { error: ledgerError } = await admin
      .from("billing_expected_charges")
      .update({
        expected_amount_cents: desired,
        notes: `PRECO_AJUSTADO: ${current ?? "?"} -> ${desired} centavos (preço/desconto vigente no vencimento).`,
      })
      .eq("provider", ASAAS_PROVIDER)
      .eq("external_charge_id", payment.id)
      .in("status", ["expected", "overdue"]);
    if (ledgerError) throw ledgerError;
  }

  // 3. Assinatura: valor da próxima cobrança a ser gerada.
  const nextPrice = priceFor(nextDueDate);
  const remoteValue = typeof remote.data.value === "number" ? reaisToCents(remote.data.value) : null;
  if (remoteValue !== nextPrice && nextPrice >= MIN_CHARGE_CENTS) {
    await updateAsaasSubscriptionValue(callCtx, subscriptionId, centsToReais(nextPrice));
    report.subscriptionValueChanged = true;
  }

  await saveContracted(nextPrice);
  return report;
}

/**
 * Empresas com desconto ou cortesia (para a rotina diária e o webhook decidirem se vale aplicar).
 */
export async function hasPricingRules(organizationId: string, moduleSlug: string): Promise<boolean> {
  const admin = createAdminClient();
  const [discounts, sub] = await Promise.all([
    admin
      .from("subscription_discounts")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .eq("module_slug", moduleSlug),
    admin
      .from("module_subscriptions")
      .select("courtesy_until")
      .eq("organization_id", organizationId)
      .eq("module_slug", moduleSlug)
      .maybeSingle(),
  ]);
  return (discounts.count ?? 0) > 0 || Boolean(sub.data?.courtesy_until);
}

/**
 * Versão que nunca propaga erro (efeito colateral do webhook).
 */
export async function syncSubscriptionPricingSafely(
  organizationId: string,
  moduleSlug: string
): Promise<void> {
  try {
    if (!(await hasPricingRules(organizationId, moduleSlug))) return;
    await syncSubscriptionPricing(organizationId, moduleSlug, null);
  } catch (error) {
    console.error("[GenteSync][Pricing] Falha ao aplicar o preço efetivo:", error);
  }
}

/**
 * Rotina diária: aplica o preço efetivo às empresas com desconto ou cortesia (até `limit`).
 */
export async function syncAllPricingRules(limit = 50): Promise<{ checked: number; failures: number }> {
  const admin = createAdminClient();
  const [discounts, courtesies] = await Promise.all([
    admin.from("subscription_discounts").select("organization_id, module_slug").limit(1000),
    admin
      .from("module_subscriptions")
      .select("organization_id, module_slug")
      .not("courtesy_until", "is", null)
      .limit(1000),
  ]);

  const keys = new Map<string, { organizationId: string; moduleSlug: string }>();
  for (const row of [...(discounts.data ?? []), ...(courtesies.data ?? [])]) {
    keys.set(`${row.organization_id}|${row.module_slug}`, {
      organizationId: row.organization_id as string,
      moduleSlug: row.module_slug as string,
    });
  }

  let checked = 0;
  let failures = 0;
  for (const key of [...keys.values()].slice(0, limit)) {
    checked += 1;
    try {
      await syncSubscriptionPricing(key.organizationId, key.moduleSlug, null);
    } catch (error) {
      failures += 1;
      console.error("[GenteSync][Pricing] Rotina diária: falha ao aplicar o preço:", error);
    }
  }
  return { checked, failures };
}
