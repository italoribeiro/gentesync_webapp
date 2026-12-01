/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/plans.ts
 * CAMADA:  Core / Billing (Catálogo de Planos)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  3.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * O usuário ESCOLHE o plano entre os planos que ele pode ver. Um plano está à venda quando está
 * ATIVO e NÃO ARQUIVADO; aparece para todos quando é PÚBLICO, e só para empresas liberadas
 * (`plan_assignments`) quando é PRIVADO. Os planos são criados e mantidos pelo painel de
 * administração (planos dinâmicos, migration 010). Cada plano tem um limite de vidas
 * (`max_lives`; nulo = sem limite). A faixa de funcionários declarada só SUGERE um plano.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Tabelas: `plans`, `plan_assignments`, `employee_ranges`, `organizations`
 * - Consumido por: `lib/billing/checkout.ts`, `api/billing/summary`, `lib/billing/public-catalog.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação da resolução de plano por faixa de funcionários.
 * - [28/11/2026] v2.0.0: Catálogo para escolha do usuário (por código), limite de vidas e sugestão
 *   pela faixa declarada. Remove a resolução única por faixa.
 * - [01/12/2026] v3.0.0: Planos dinâmicos: público/privado (liberação por empresa), arquivado,
 *   descrição, benefícios e selo de destaque.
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
  description: string | null;
  features: string[];
  highlightLabel: string | null;
  isPublic: boolean;
}

const PLAN_COLUMNS =
  "id, code, name, price_cents, currency, billing_cycle, checkout_enabled, max_lives, sort_order, description, features, highlight_label, is_public";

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
  description: string | null;
  features: string[] | null;
  highlight_label: string | null;
  is_public: boolean;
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
    description: row.description,
    features: row.features ?? [],
    highlightLabel: row.highlight_label,
    isPublic: row.is_public,
  };
}

/** Planos privados liberados para a empresa. */
async function assignedPlanIds(admin: SupabaseClient, organizationId: string | null): Promise<Set<string>> {
  if (!organizationId) return new Set();
  const { data, error } = await admin
    .from("plan_assignments")
    .select("plan_id")
    .eq("organization_id", organizationId);
  if (error) throw error;
  return new Set((data ?? []).map((row) => row.plan_id as string));
}

/**
 * Planos à venda que a empresa pode ver (públicos + privados liberados), na ordem de exibição.
 *
 * @param organizationId Empresa (nulo = visitante: só planos públicos)
 */
export async function listPlanOptions(
  admin: SupabaseClient,
  moduleSlug: string,
  organizationId: string | null = null
): Promise<PlanOption[]> {
  const [plansResult, assigned] = await Promise.all([
    admin
      .from("plans")
      .select(PLAN_COLUMNS)
      .eq("module_slug", moduleSlug)
      .eq("is_active", true)
      .is("archived_at", null)
      .order("sort_order", { ascending: true }),
    assignedPlanIds(admin, organizationId),
  ]);

  if (plansResult.error) throw plansResult.error;
  return ((plansResult.data ?? []) as PlanRow[])
    .filter((row) => row.is_public || assigned.has(row.id))
    .map(toPlanOption);
}

/**
 * Busca um plano à venda pelo código, se a empresa puder vê-lo (nunca confie no preço vindo do
 * navegador).
 */
export async function getPlanByCode(
  admin: SupabaseClient,
  moduleSlug: string,
  code: string,
  organizationId: string | null = null
): Promise<PlanOption | null> {
  const plans = await listPlanOptions(admin, moduleSlug, organizationId);
  return plans.find((plan) => plan.code === code) ?? null;
}

/**
 * Busca um plano pelo id (inclusive inativo ou arquivado), por exemplo o plano atual da assinatura.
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
 * Sugere um plano a partir da faixa de funcionários declarada no cadastro (o primeiro plano à
 * venda e visível marcado com essa faixa). É só uma sugestão: o usuário escolhe livremente.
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

  const { data: candidates, error: planError } = await admin
    .from("plans")
    .select("code")
    .eq("module_slug", moduleSlug)
    .eq("employee_range_code", range.code)
    .eq("is_active", true)
    .is("archived_at", null)
    .order("sort_order");

  if (planError) throw planError;

  const visible = new Set((await listPlanOptions(admin, moduleSlug, organizationId)).map((plan) => plan.code));
  const suggested = (candidates ?? []).find((plan) => visible.has(plan.code as string));
  return { rangeLabel, suggestedCode: (suggested?.code as string | undefined) ?? null };
}
