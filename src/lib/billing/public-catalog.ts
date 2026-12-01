/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/public-catalog.ts
 * CAMADA:  Core / Billing (Vitrine de Planos: Dados)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Carrega os cartões da vitrine de planos (`modules/billing/plan-catalog.ts`):
 * - `loadPublicPlanCards`: visitante (home do site). Só planos públicos à venda, com as campanhas
 *   em vigor. Fica em cache (`use cache`, alguns minutos, tag `plan-catalog`); o painel invalida a
 *   tag quando planos ou campanhas mudam (`revalidatePlanCatalog`).
 * - `loadPlanCardsFor`: empresa logada (tela de cobrança). Públicos + privados liberados, sem
 *   cache.
 * Campanhas: ativas, não encerradas e com o dia de hoje dentro do período.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `lib/billing/plans.ts`, `modules/billing/plan-catalog.ts`
 * - Consumido por: `components/plans/plans-showcase.tsx`, `api/public/plans`, `api/billing/summary`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { listPlanOptions } from "@/lib/billing/plans";
import { dateInSaoPaulo } from "@/modules/billing/asaas-mapping";
import { MODULE_SLUGS } from "@/modules/billing/module-access";
import {
  buildPlanCards,
  type CampaignOffer,
  type PlanCardView,
} from "@/modules/billing/plan-catalog";

export const PLAN_CATALOG_TAG = "plan-catalog";

/**
 * Campanhas em vigor no dia (ativas e não encerradas).
 */
export async function loadActiveCampaignOffers(
  admin: SupabaseClient,
  moduleSlug: string,
  today: string
): Promise<CampaignOffer[]> {
  const { data, error } = await admin
    .from("marketing_campaigns")
    .select("id, name, kind, percent_off, amount_off_cents, price_cents, plan_ids, starts_on, ends_on, duration_months")
    .eq("module_slug", moduleSlug)
    .eq("is_active", true)
    .is("ended_at", null)
    .lte("starts_on", today)
    .gte("ends_on", today);

  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    kind: row.kind as CampaignOffer["kind"],
    percentOff: row.percent_off === null ? null : Number(row.percent_off),
    amountOffCents: (row.amount_off_cents as number | null) ?? null,
    priceCents: (row.price_cents as number | null) ?? null,
    planIds: (row.plan_ids as string[] | null) ?? null,
    startsOn: row.starts_on as string,
    endsOn: row.ends_on as string,
    durationMonths: row.duration_months as number,
  }));
}

async function buildCards(organizationId: string | null): Promise<PlanCardView[]> {
  const admin = createAdminClient();
  const moduleSlug = MODULE_SLUGS.COPARTICIPACAO;
  const today = dateInSaoPaulo(new Date());
  const [plans, campaigns] = await Promise.all([
    listPlanOptions(admin, moduleSlug, organizationId),
    loadActiveCampaignOffers(admin, moduleSlug, today),
  ]);
  return buildPlanCards(plans, campaigns, today);
}

/**
 * Vitrine pública (visitante), em cache por alguns minutos.
 */
export async function loadPublicPlanCards(): Promise<PlanCardView[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag(PLAN_CATALOG_TAG);
  return buildCards(null);
}

/**
 * Vitrine de uma empresa logada (públicos + privados liberados), sem cache.
 */
export async function loadPlanCardsFor(organizationId: string): Promise<PlanCardView[]> {
  return buildCards(organizationId);
}

/**
 * Vitrine pública SEM cache (prévia do painel: mostra o efeito das mudanças na hora).
 */
export async function loadPlanCardsPreview(): Promise<PlanCardView[]> {
  return buildCards(null);
}

/**
 * Invalida a vitrine pública (chamar depois de mudar planos ou campanhas).
 */
export function revalidatePlanCatalog(): void {
  try {
    revalidateTag(PLAN_CATALOG_TAG, "max");
  } catch (error) {
    console.error("[GenteSync][Catalog] Falha ao invalidar a vitrine de planos:", error);
  }
}
