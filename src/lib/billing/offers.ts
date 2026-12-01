/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/offers.ts
 * CAMADA:  Core / Billing (Ofertas na Assinatura: Campanha e Cupom)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO (decisões do usuário, 01/12/2026):
 * - Ao criar uma NOVA assinatura, a campanha em vigor mais vantajosa para o plano vira um desconto
 *   da empresa (`subscription_discounts`, `source = campaign`) a partir do 1º vencimento, por
 *   `duration_months` meses.
 * - Cupom (só na PRIMEIRA assinatura da empresa): validado (ativo, validade, planos, limite de
 *   usos, um uso por empresa) e registrado em `coupon_redemptions`; vira desconto `source = coupon`
 *   pela duração do cupom (ou sem prazo).
 * - Campanha e cupom não se somam: a regra de preço usa o MAIOR desconto em cada vencimento.
 * - Se a empresa trocar de plano antes de pagar a primeira vez, as ofertas da tentativa anterior
 *   são desfeitas e reaplicadas para o plano escolhido.
 * - "Primeira assinatura" = a empresa nunca teve cobrança confirmada.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `lib/billing/public-catalog.ts`, `modules/billing/plan-catalog.ts`, `modules/billing/coupons.ts`
 * - Consumido por: `lib/billing/checkout.ts`, `api/billing/coupon`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação (campanha); cupom na etapa 3.
 * =========================================================================================
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { loadActiveCampaignOffers } from "@/lib/billing/public-catalog";
import { bestCampaignFor } from "@/modules/billing/plan-catalog";
import { addMonthsToDate } from "@/modules/billing/pricing";
import { dateInSaoPaulo } from "@/modules/billing/asaas-mapping";

/**
 * A empresa já teve alguma cobrança confirmada (já foi assinante pagante)?
 */
export async function hasEverPaid(admin: SupabaseClient, organizationId: string): Promise<boolean> {
  const { count, error } = await admin
    .from("billing_expected_charges")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .eq("status", "confirmed");
  if (error) throw error;
  return (count ?? 0) > 0;
}

/**
 * Desfaz as ofertas (campanha e cupom) de uma tentativa de assinatura ainda não paga.
 */
export async function resetPendingOffers(
  admin: SupabaseClient,
  organizationId: string,
  moduleSlug: string
): Promise<void> {
  if (await hasEverPaid(admin, organizationId)) return;

  const { error } = await admin
    .from("subscription_discounts")
    .delete()
    .eq("organization_id", organizationId)
    .eq("module_slug", moduleSlug)
    .in("source", ["campaign", "coupon"]);
  if (error) throw error;

  const { error: redemptionError } = await admin
    .from("coupon_redemptions")
    .delete()
    .eq("organization_id", organizationId);
  if (redemptionError) throw redemptionError;
}

/**
 * Aplica a melhor campanha em vigor para o plano a uma nova assinatura.
 *
 * @returns Nome da campanha aplicada, ou nulo
 */
export async function applyCampaignToNewSubscription(
  admin: SupabaseClient,
  organizationId: string,
  moduleSlug: string,
  plan: { id: string; priceCents: number },
  firstDueDate: string
): Promise<string | null> {
  const today = dateInSaoPaulo(new Date());
  const campaign = bestCampaignFor(plan, await loadActiveCampaignOffers(admin, moduleSlug, today), today);
  if (!campaign) return null;

  const { error } = await admin.from("subscription_discounts").insert({
    organization_id: organizationId,
    module_slug: moduleSlug,
    source: "campaign",
    campaign_id: campaign.id,
    kind: campaign.kind,
    percent_off: campaign.kind === "percent" ? campaign.percentOff : null,
    amount_off_cents: campaign.kind === "fixed" ? campaign.amountOffCents : null,
    price_cents: campaign.kind === "price" ? campaign.priceCents : null,
    starts_on: firstDueDate,
    ends_on: addMonthsToDate(firstDueDate, campaign.durationMonths),
    reason: `Campanha: ${campaign.name}`,
  });
  if (error) throw error;

  return campaign.name;
}
