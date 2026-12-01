/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/plans.ts
 * CAMADA:  Core / Administração (Planos e Preços)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Lista e altera os planos do módulo (nome, preço, limite de vidas, checkout, ativo). Tudo é
 * auditado. Efeitos colaterais:
 * - PREÇO: vale para as assinaturas novas e para as atuais a partir do próximo ciclo
 *   (`lib/billing/pricing-sync.ts`): para cada assinatura do plano, o novo preço com o desconto
 *   da empresa (em % acompanha o preço; em R$ é fixo) vai para a assinatura no Asaas, para as
 *   cobranças já geradas do próximo ciclo e para o razão. Falha em uma assinatura não interrompe
 *   as outras; o relatório volta para a tela e vai para a auditoria.
 * - LIMITE DE VIDAS maior: readmite linhas "Fora do plano" das empresas do plano.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `modules/admin/price-change.ts`, `lib/billing/asaas/subscriptions.ts`,
 *   `lib/plan-usage.ts`, `lib/admin/audit.ts`
 * - Consumido por: `src/app/api/admin/plans/route.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * - [30/11/2026] v1.1.0: Propagação pelo `syncSubscriptionPricing` (inclui desconto por empresa).
 * =========================================================================================
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { recordAdminAction } from "@/lib/admin/audit";
import type { PlatformAdminContext } from "@/lib/admin/guard";
import { BillingError } from "@/lib/billing/errors";
import { ASAAS_PROVIDER } from "@/lib/billing/asaas/client";
import { syncSubscriptionPricing } from "@/lib/billing/pricing-sync";
import { releaseOutOfPlanRowsSafely } from "@/lib/plan-usage";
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
  /** Assinaturas no Asaas com o novo preço (com o desconto de cada uma) a partir do próximo ciclo. */
  updatedSubscriptions: number;
  /** Ativações manuais (sem cobrança): só o valor contratado foi atualizado. */
  manualSubscriptions: number;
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
 * Leva o novo preço às assinaturas atuais do plano (a partir do próximo ciclo), aplicando também
 * o desconto de cada empresa (`lib/billing/pricing-sync.ts`).
 */
async function propagatePrice(admin: PlatformAdminContext, planId: string): Promise<PriceChangeReport> {
  const client = createAdminClient();
  const report: PriceChangeReport = { updatedSubscriptions: 0, manualSubscriptions: 0, updatedCharges: 0, failures: [] };

  const { data: subs, error } = await client
    .from("module_subscriptions")
    .select("organization_id, module_slug, provider")
    .eq("plan_id", planId)
    .in("status", LIVE_STATUSES);

  if (error) throw error;

  for (const sub of subs ?? []) {
    try {
      const result = await syncSubscriptionPricing(
        sub.organization_id as string,
        sub.module_slug as string,
        admin.userId
      );
      if (sub.provider === ASAAS_PROVIDER) report.updatedSubscriptions += 1;
      else report.manualSubscriptions += 1;
      report.updatedCharges += result.updatedCharges;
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
      ? await propagatePrice(admin, current.id as string)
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
