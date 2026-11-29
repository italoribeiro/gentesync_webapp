/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/plans.ts
 * CAMADA:  Core / Billing (Catálogo de Planos)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  2.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * O usuário ESCOLHE o plano na tela de cobrança entre os planos ativos do módulo. Cada plano tem um
 * limite de vidas (`max_lives`): pessoas únicas, titular e dependentes, que aparecem com
 * coparticipação nas faturas do ciclo; `null` significa sem limite numérico (ex.: "sob consulta").
 * A faixa de funcionários declarada no cadastro da empresa é apenas uma SUGESTÃO de plano.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Tabelas: `plans`, `employee_ranges`, `organizations` (migrations 004 e 005)
 * - Consumido por: `src/lib/billing/checkout.ts` e `src/app/api/billing/summary/route.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação da resolução de plano por faixa de funcionários.
 * - [28/11/2026] v2.0.0: Catálogo para escolha do usuário (por código), limite de vidas e sugestão
 *   pela faixa declarada. Remove a resolução única por faixa.
 * =========================================================================================
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export interface PlanOption {
  id: string;
  code: string;
  name: string;
  priceCents: number;
  currency: string;
  billingCycle: string;
  /** false = plano "sob consulta" (sem checkout). */
  checkoutEnabled: boolean;
  /** Limite de vidas do ciclo; `null` = sem limite numérico. */
  maxLives: number | null;
  sortOrder: number;
}

const PLAN_COLUMNS =
  "id, code, name, price_cents, currency, billing_cycle, checkout_enabled, max_lives, sort_order";

interface PlanRow {
  id: string;
  code: string;
  name: string;
  price_cents: number;
  currency: string;
  billing_cycle: string;
  checkout_enabled: boolean;
  max_lives: number | null;
  sort_order: number;
}

function toPlanOption(row: PlanRow): PlanOption {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    priceCents: row.price_cents,
    currency: row.currency,
    billingCycle: row.billing_cycle,
    checkoutEnabled: row.checkout_enabled,
    maxLives: row.max_lives,
    sortOrder: row.sort_order,
  };
}

/**
 * Lista os planos ativos do módulo, na ordem de exibição.
 */
export async function listPlanOptions(
  admin: SupabaseClient,
  moduleSlug: string
): Promise<PlanOption[]> {
  const { data, error } = await admin
    .from("plans")
    .select(PLAN_COLUMNS)
    .eq("module_slug", moduleSlug)
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (error) throw error;
  return ((data ?? []) as PlanRow[]).map(toPlanOption);
}

/**
 * Busca um plano ativo do módulo pelo código (nunca confie no preço vindo do navegador).
 */
export async function getPlanByCode(
  admin: SupabaseClient,
  moduleSlug: string,
  code: string
): Promise<PlanOption | null> {
  const { data, error } = await admin
    .from("plans")
    .select(PLAN_COLUMNS)
    .eq("module_slug", moduleSlug)
    .eq("code", code)
    .eq("is_active", true)
    .maybeSingle();

  if (error) throw error;
  return data ? toPlanOption(data as PlanRow) : null;
}

/**
 * Busca um plano pelo id (inclusive inativo), por exemplo o plano atual da assinatura.
 */
export async function getPlanById(
  admin: SupabaseClient,
  planId: string
): Promise<PlanOption | null> {
  const { data, error } = await admin
    .from("plans")
    .select(PLAN_COLUMNS)
    .eq("id", planId)
    .maybeSingle();

  if (error) throw error;
  return data ? toPlanOption(data as PlanRow) : null;
}

export interface PlanSuggestion {
  /** Texto da faixa cadastrada na empresa (ou null se não informada). */
  rangeLabel: string | null;
  /** Código do plano sugerido pela faixa declarada (ou null). */
  suggestedCode: string | null;
}

/**
 * Sugere um plano a partir da faixa de funcionários declarada no cadastro. É só uma sugestão: o
 * usuário escolhe livremente.
 */
export async function suggestPlanForOrganization(
  admin: SupabaseClient,
  organizationId: string,
  moduleSlug: string
): Promise<PlanSuggestion> {
  const { data: org, error: orgError } = await admin
    .from("organizations")
    .select("faixa_funcionarios")
    .eq("id", organizationId)
    .single();

  if (orgError) throw orgError;

  const rangeLabel = (org?.faixa_funcionarios as string | null)?.trim() || null;
  if (!rangeLabel) return { rangeLabel: null, suggestedCode: null };

  const { data: range, error: rangeError } = await admin
    .from("employee_ranges")
    .select("code")
    .eq("label", rangeLabel)
    .maybeSingle();

  if (rangeError) throw rangeError;
  if (!range) return { rangeLabel, suggestedCode: null };

  const { data: plan, error: planError } = await admin
    .from("plans")
    .select("code")
    .eq("module_slug", moduleSlug)
    .eq("employee_range_code", range.code)
    .eq("is_active", true)
    .maybeSingle();

  if (planError) throw planError;
  return { rangeLabel, suggestedCode: plan?.code ?? null };
}
