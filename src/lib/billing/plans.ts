/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/plans.ts
 * CAMADA:  Core / Billing (Resolução do Plano da Organização)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * O plano de um módulo é definido pela faixa de funcionários da empresa
 * (`organizations.faixa_funcionarios`): o texto da faixa é mapeado para um código estável em
 * `employee_ranges` e, com ele, para o plano ativo em `plans`. O usuário não escolhe o plano.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Tabelas: `organizations`, `employee_ranges`, `plans` (migration 004)
 * - Consumido por: `src/lib/billing/checkout.ts` e `src/app/api/billing/summary/route.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação da resolução de plano por faixa de funcionários.
 * =========================================================================================
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export interface ResolvedPlan {
  id: string;
  code: string;
  name: string;
  priceCents: number;
  currency: string;
  billingCycle: string;
  checkoutEnabled: boolean;
  employeeRangeCode: string;
}

export interface PlanResolution {
  /** Texto da faixa cadastrada na empresa (ou null se não informada). */
  rangeLabel: string | null;
  plan: ResolvedPlan | null;
  /** Motivo quando `plan` é nulo. */
  reason: "no_range" | "unknown_range" | "no_plan" | null;
}

/**
 * Resolve o plano ativo do módulo para a organização.
 */
export async function resolvePlanForOrganization(
  admin: SupabaseClient,
  organizationId: string,
  moduleSlug: string
): Promise<PlanResolution> {
  const { data: org, error: orgError } = await admin
    .from("organizations")
    .select("faixa_funcionarios")
    .eq("id", organizationId)
    .single();

  if (orgError) throw orgError;

  const rangeLabel = (org?.faixa_funcionarios as string | null)?.trim() || null;
  if (!rangeLabel) {
    return { rangeLabel: null, plan: null, reason: "no_range" };
  }

  const { data: range, error: rangeError } = await admin
    .from("employee_ranges")
    .select("code")
    .eq("label", rangeLabel)
    .maybeSingle();

  if (rangeError) throw rangeError;
  if (!range) {
    return { rangeLabel, plan: null, reason: "unknown_range" };
  }

  const { data: plan, error: planError } = await admin
    .from("plans")
    .select(
      "id, code, name, price_cents, currency, billing_cycle, checkout_enabled, employee_range_code"
    )
    .eq("module_slug", moduleSlug)
    .eq("employee_range_code", range.code)
    .eq("is_active", true)
    .maybeSingle();

  if (planError) throw planError;
  if (!plan) {
    return { rangeLabel, plan: null, reason: "no_plan" };
  }

  return {
    rangeLabel,
    reason: null,
    plan: {
      id: plan.id,
      code: plan.code,
      name: plan.name,
      priceCents: plan.price_cents,
      currency: plan.currency,
      billingCycle: plan.billing_cycle,
      checkoutEnabled: plan.checkout_enabled,
      employeeRangeCode: plan.employee_range_code,
    },
  };
}
