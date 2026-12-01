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
 * - [01/12/2026] v1.0.0: Criação (campanha e cupom).
 * =========================================================================================
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { loadActiveCampaignOffers } from "@/lib/billing/public-catalog";
import { bestCampaignFor } from "@/modules/billing/plan-catalog";
import {
  addMonthsToDate,
  bestDiscountOn,
  MIN_CHARGE_CENTS,
  priceOnDate,
  type DiscountRule,
} from "@/modules/billing/pricing";
import {
  couponOfferLabel,
  couponProblem,
  isValidCouponCode,
  normalizeCouponCode,
  type CouponRule,
} from "@/modules/billing/coupons";
import { BillingError } from "@/lib/billing/errors";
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

interface CouponRow {
  id: string;
  code: string;
  kind: "percent" | "fixed";
  percent_off: number | string | null;
  amount_off_cents: number | null;
  plan_ids: string[] | null;
  valid_from: string;
  valid_until: string | null;
  max_redemptions: number | null;
  duration_months: number | null;
  is_active: boolean;
}

function toCouponRule(row: CouponRow): CouponRule {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind,
    percentOff: row.percent_off === null ? null : Number(row.percent_off),
    amountOffCents: row.amount_off_cents,
    planIds: row.plan_ids,
    validFrom: row.valid_from,
    validUntil: row.valid_until,
    maxRedemptions: row.max_redemptions,
    durationMonths: row.duration_months,
    isActive: row.is_active,
  };
}

/**
 * Confere se a empresa pode usar o cupom no plano escolhido.
 */
export async function evaluateCoupon(
  admin: SupabaseClient,
  organizationId: string,
  moduleSlug: string,
  planId: string,
  rawCode: string
): Promise<{ coupon: CouponRule | null; problem: string | null }> {
  const code = normalizeCouponCode(rawCode);
  if (!isValidCouponCode(code)) return { coupon: null, problem: "Cupom não encontrado." };

  const { data, error } = await admin
    .from("coupons")
    .select("id, code, kind, percent_off, amount_off_cents, plan_ids, valid_from, valid_until, max_redemptions, duration_months, is_active")
    .eq("module_slug", moduleSlug)
    .eq("code", code)
    .maybeSingle();
  if (error) throw error;
  const coupon = data ? toCouponRule(data as CouponRow) : null;
  if (!coupon) return { coupon: null, problem: couponProblem(null, { today: "", planId, redemptions: 0, alreadyRedeemedByCompany: false, companyHasPaidBefore: false }) };

  // Uma tentativa anterior não paga desta empresa não conta como uso.
  const paidBefore = await hasEverPaid(admin, organizationId);
  const [{ count }, mine] = await Promise.all([
    admin
      .from("coupon_redemptions")
      .select("id", { count: "exact", head: true })
      .eq("coupon_id", coupon.id)
      .neq("organization_id", organizationId),
    admin.from("coupon_redemptions").select("id").eq("coupon_id", coupon.id).eq("organization_id", organizationId).maybeSingle(),
  ]);

  const problem = couponProblem(coupon, {
    today: dateInSaoPaulo(new Date()),
    planId,
    redemptions: count ?? 0,
    alreadyRedeemedByCompany: paidBefore && Boolean(mine.data),
    companyHasPaidBefore: paidBefore,
  });
  return { coupon, problem };
}

/**
 * Aplica o cupom à nova assinatura (chamar depois de `resetPendingOffers`).
 *
 * @throws {BillingError} 422 quando o cupom não pode ser usado
 */
export async function applyCouponToNewSubscription(
  admin: SupabaseClient,
  organizationId: string,
  moduleSlug: string,
  planId: string,
  rawCode: string,
  firstDueDate: string
): Promise<CouponRule> {
  const { coupon, problem } = await evaluateCoupon(admin, organizationId, moduleSlug, planId, rawCode);
  if (problem || !coupon) throw new BillingError(problem ?? "Cupom não encontrado.", 422);

  const { data: discount, error } = await admin
    .from("subscription_discounts")
    .insert({
      organization_id: organizationId,
      module_slug: moduleSlug,
      source: "coupon",
      coupon_id: coupon.id,
      kind: coupon.kind,
      percent_off: coupon.kind === "percent" ? coupon.percentOff : null,
      amount_off_cents: coupon.kind === "fixed" ? coupon.amountOffCents : null,
      starts_on: firstDueDate,
      ends_on: coupon.durationMonths ? addMonthsToDate(firstDueDate, coupon.durationMonths) : null,
      reason: `Cupom ${coupon.code}`,
    })
    .select("id")
    .single();
  if (error) throw error;

  const { error: redemptionError } = await admin
    .from("coupon_redemptions")
    .insert({ coupon_id: coupon.id, organization_id: organizationId, discount_id: discount.id });
  if (redemptionError) {
    await admin.from("subscription_discounts").delete().eq("id", discount.id);
    if (redemptionError.code === "23505") throw new BillingError("Sua empresa já usou este cupom.", 422);
    throw redemptionError;
  }

  return coupon;
}

export interface CouponPreview {
  valid: boolean;
  message: string;
  /** Preço da primeira cobrança com a melhor oferta (campanha ou cupom). */
  firstChargeCents: number | null;
  offerLabel: string | null;
}

/**
 * Prévia do cupom para a tela de cobrança (não grava nada).
 */
export async function previewCoupon(
  admin: SupabaseClient,
  organizationId: string,
  moduleSlug: string,
  plan: { id: string; priceCents: number },
  rawCode: string
): Promise<CouponPreview> {
  const { coupon, problem } = await evaluateCoupon(admin, organizationId, moduleSlug, plan.id, rawCode);
  if (problem || !coupon) return { valid: false, message: problem ?? "Cupom não encontrado.", firstChargeCents: null, offerLabel: null };

  const today = dateInSaoPaulo(new Date());
  const campaign = bestCampaignFor(plan, await loadActiveCampaignOffers(admin, moduleSlug, today), today);
  const rules: DiscountRule[] = [
    { id: "coupon", kind: coupon.kind, percentOff: coupon.percentOff, amountOffCents: coupon.amountOffCents, startsOn: today, endsOn: null, createdAt: "" },
  ];
  if (campaign) {
    rules.push({ id: "campaign", kind: campaign.kind, percentOff: campaign.percentOff, amountOffCents: campaign.amountOffCents, priceCents: campaign.priceCents, startsOn: today, endsOn: null, createdAt: "" });
  }
  const best = bestDiscountOn(plan.priceCents, rules, today);
  const firstChargeCents = Math.max(MIN_CHARGE_CENTS, priceOnDate(plan.priceCents, rules, today));
  const label = couponOfferLabel(coupon);

  return {
    valid: true,
    message:
      best?.id === "campaign"
        ? `Cupom ${coupon.code} válido (${label}), mas a campanha em vigor é mais vantajosa e será a usada.`
        : `Cupom ${coupon.code} aplicado: ${label}.`,
    firstChargeCents,
    offerLabel: label,
  };
}