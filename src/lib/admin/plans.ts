/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/plans.ts
 * CAMADA:  Core / Administração (Planos e Preços)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Lista e altera os planos do módulo (nome, preço, limite de vidas, checkout, ativo). Tudo é
 * auditado. Efeitos colaterais:
 * - PREÇO: vale para as assinaturas novas e para as atuais a partir do próximo ciclo
 *   (`modules/admin/price-change.ts`). Para cada assinatura no Asaas que segue o preço de tabela:
 *   muda o valor da assinatura (próximas cobranças), muda as cobranças já geradas do próximo
 *   ciclo e o valor esperado delas no razão, e grava o novo `contracted_price_cents`. Assinaturas
 *   com valor negociado não mudam. Falha em uma assinatura não interrompe as outras; o
 *   relatório volta para a tela e vai para a auditoria.
 * - LIMITE DE VIDAS maior: readmite linhas "Fora do plano" das empresas do plano.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `modules/admin/price-change.ts`, `lib/billing/asaas/subscriptions.ts`,
 *   `lib/plan-usage.ts`, `lib/admin/audit.ts`
 * - Consumido por: `src/app/api/admin/plans/route.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { recordAdminAction } from "@/lib/admin/audit";
import type { PlatformAdminContext } from "@/lib/admin/guard";
import { BillingError } from "@/lib/billing/errors";
import { ASAAS_PROVIDER, type AsaasCallContext } from "@/lib/billing/asaas/client";
import {
  listAsaasSubscriptionPayments,
  updateAsaasPaymentValue,
  updateAsaasSubscriptionValue,
} from "@/lib/billing/asaas/subscriptions";
import { releaseOutOfPlanRowsSafely } from "@/lib/plan-usage";
import { centsToReais } from "@/modules/billing/asaas-mapping";
import { chargesForNextCycle, followsListPrice } from "@/modules/admin/price-change";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

const LIVE_STATUSES = ["active", "past_due", "pending"];

export interface AdminPlanView {
  id: string;
  code: string;
  name: string;
  priceCents: number;
  maxLives: number | null;
  checkoutEnabled: boolean;
  isActive: boolean;
  sortOrder: number;
  employeeRangeCode: string;
  /** Assinaturas ativas, pendentes ou em atraso neste plano. */
  liveSubscriptions: number;
}

export interface PlanPatch {
  name?: string;
  priceCents?: number;
  maxLives?: number | null;
  checkoutEnabled?: boolean;
  isActive?: boolean;
}

export interface PriceChangeReport {
  updatedSubscriptions: number;
  /** Assinaturas com valor negociado (não mudaram). */
  keptNegotiated: number;
  /** Cobranças já geradas do próximo ciclo que receberam o novo valor. */
  updatedCharges: number;
  failures: { organizationId: string; message: string }[];
}

/**
 * Planos do módulo (inclusive inativos), na ordem de exibição.
 */
export async function listPlansForAdmin(): Promise<AdminPlanView[]> {
  const client = createAdminClient();
  const [plansResult, subsResult] = await Promise.all([
    client
      .from("plans")
      .select("id, code, name, price_cents, max_lives, checkout_enabled, is_active, sort_order, employee_range_code")
      .eq("module_slug", MODULE_SLUGS.COPARTICIPACAO)
      .order("sort_order"),
    client
      .from("module_subscriptions")
      .select("plan_id")
      .eq("module_slug", MODULE_SLUGS.COPARTICIPACAO)
      .in("status", LIVE_STATUSES),
  ]);

  if (plansResult.error) throw plansResult.error;
  if (subsResult.error) throw subsResult.error;

  return (plansResult.data ?? []).map((row) => ({
    id: row.id as string,
    code: row.code as string,
    name: row.name as string,
    priceCents: row.price_cents as number,
    maxLives: (row.max_lives as number | null) ?? null,
    checkoutEnabled: row.checkout_enabled as boolean,
    isActive: row.is_active as boolean,
    sortOrder: row.sort_order as number,
    employeeRangeCode: row.employee_range_code as string,
    liveSubscriptions: (subsResult.data ?? []).filter((sub) => sub.plan_id === row.id).length,
  }));
}

/**
 * Leva o novo preço às assinaturas atuais do plano (a partir do próximo ciclo).
 */
async function propagatePrice(
  admin: PlatformAdminContext,
  planId: string,
  oldCents: number,
  newCents: number
): Promise<PriceChangeReport> {
  const client = createAdminClient();
  const report: PriceChangeReport = {
    updatedSubscriptions: 0,
    keptNegotiated: 0,
    updatedCharges: 0,
    failures: [],
  };

  const { data: subs, error } = await client
    .from("module_subscriptions")
    .select("id, organization_id, module_slug, provider, external_subscription_id, contracted_price_cents")
    .eq("plan_id", planId)
    .in("status", LIVE_STATUSES);

  if (error) throw error;

  for (const sub of subs ?? []) {
    const contracted = (sub.contracted_price_cents as number | null) ?? null;

    if (!followsListPrice(contracted, oldCents)) {
      report.keptNegotiated += 1;
      continue;
    }

    try {
      if (sub.provider === ASAAS_PROVIDER && sub.external_subscription_id) {
        const callCtx: AsaasCallContext = {
          organizationId: sub.organization_id as string,
          moduleSlug: sub.module_slug as string,
          requestedBy: admin.userId,
        };
        const subscriptionId = sub.external_subscription_id as string;

        await updateAsaasSubscriptionValue(callCtx, subscriptionId, centsToReais(newCents));

        const listed = await listAsaasSubscriptionPayments(callCtx, subscriptionId);
        for (const chargeId of chargesForNextCycle(listed.data.data ?? [])) {
          await updateAsaasPaymentValue(callCtx, chargeId, centsToReais(newCents));
          const { error: ledgerError } = await client
            .from("billing_expected_charges")
            .update({
              expected_amount_cents: newCents,
              notes: `PRECO_ALTERADO: ${oldCents} -> ${newCents} centavos pelo painel.`,
            })
            .eq("provider", ASAAS_PROVIDER)
            .eq("external_charge_id", chargeId)
            .in("status", ["expected"]);
          if (ledgerError) throw ledgerError;
          report.updatedCharges += 1;
        }
      } else if (sub.provider !== null && sub.provider !== ASAAS_PROVIDER) {
        // Ativação manual/cortesia: não há cobrança; o valor contratado não muda.
        report.keptNegotiated += 1;
        continue;
      }

      const { error: subError } = await client
        .from("module_subscriptions")
        .update({ contracted_price_cents: newCents })
        .eq("id", sub.id);
      if (subError) throw subError;

      report.updatedSubscriptions += 1;
    } catch (failure) {
      report.failures.push({
        organizationId: sub.organization_id as string,
        message: failure instanceof Error ? failure.message : String(failure),
      });
    }
  }

  return report;
}

/**
 * Altera um plano e aplica os efeitos (preço e limite de vidas). Auditado.
 *
 * @throws {BillingError} 404 quando o plano não existe
 */
export async function updatePlanAsAdmin(
  admin: PlatformAdminContext,
  code: string,
  patch: PlanPatch,
  reason: string | null
): Promise<{ plan: AdminPlanView; priceReport: PriceChangeReport | null }> {
  const client = createAdminClient();
  const { data: current, error } = await client
    .from("plans")
    .select("id, code, name, price_cents, max_lives, checkout_enabled, is_active")
    .eq("module_slug", MODULE_SLUGS.COPARTICIPACAO)
    .eq("code", code)
    .maybeSingle();

  if (error) throw error;
  if (!current) throw new BillingError("Plano não encontrado.", 404);

  const update: Record<string, unknown> = {};
  if (patch.name !== undefined) update.name = patch.name.trim();
  if (patch.priceCents !== undefined) update.price_cents = patch.priceCents;
  if (patch.maxLives !== undefined) update.max_lives = patch.maxLives;
  if (patch.checkoutEnabled !== undefined) update.checkout_enabled = patch.checkoutEnabled;
  if (patch.isActive !== undefined) update.is_active = patch.isActive;

  if (Object.keys(update).length === 0) {
    throw new BillingError("Nada a alterar.", 422);
  }

  const { error: updateError } = await client.from("plans").update(update).eq("id", current.id);
  if (updateError) throw updateError;

  const oldCents = current.price_cents as number;
  const priceReport =
    patch.priceCents !== undefined && patch.priceCents !== oldCents
      ? await propagatePrice(admin, current.id as string, oldCents, patch.priceCents)
      : null;

  const oldLives = (current.max_lives as number | null) ?? null;
  const livesGrew =
    patch.maxLives !== undefined &&
    (patch.maxLives === null || (oldLives !== null && patch.maxLives > oldLives));

  if (livesGrew) {
    const { data: subs } = await client
      .from("module_subscriptions")
      .select("organization_id, module_slug")
      .eq("plan_id", current.id)
      .in("status", LIVE_STATUSES);
    for (const sub of subs ?? []) {
      await releaseOutOfPlanRowsSafely(sub.organization_id as string, sub.module_slug as string);
    }
  }

  await recordAdminAction(admin, {
    action: "plan.update",
    targetType: "plan",
    targetId: code,
    before: {
      name: current.name,
      price_cents: oldCents,
      max_lives: oldLives,
      checkout_enabled: current.checkout_enabled,
      is_active: current.is_active,
    },
    after: { ...update, priceReport },
    reason,
  });

  const plans = await listPlansForAdmin();
  const plan = plans.find((item) => item.code === code);
  if (!plan) throw new BillingError("Plano não encontrado após a alteração.", 500);

  return { plan, priceReport };
}
