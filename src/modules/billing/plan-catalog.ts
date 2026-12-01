/**
 * =========================================================================================
 * ARQUIVO: src/modules/billing/plan-catalog.ts
 * CAMADA:  Domain / Regra Pura (Vitrine de Planos)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Monta o que a vitrine de planos mostra (home do site, tela de cobrança e prévia do painel):
 * nome, descrição, benefícios, limite de vidas, preço e, se houver CAMPANHA em vigor para o plano,
 * o preço promocional ("de R$ 199 por R$ 149 até 31/12, por 3 meses"). Havendo mais de uma
 * campanha para o mesmo plano, vale a mais vantajosa. Somente campanhas para novas assinaturas
 * entram na vitrine (todas as campanhas valem para novas assinaturas). Funções puras.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `modules/billing/pricing.ts`
 * - Consumido por: `src/components/plans/*`, `lib/billing/public-catalog.ts`, `api/billing/summary`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { discountedCents, type DiscountKind } from "@/modules/billing/pricing";

/** Campanha vista pela vitrine (somente o necessário para calcular e exibir a oferta). */
export interface CampaignOffer {
  id: string;
  name: string;
  kind: DiscountKind;
  percentOff: number | null;
  amountOffCents: number | null;
  priceCents: number | null;
  /** Planos da campanha (ids); nulo = todos. */
  planIds: string[] | null;
  startsOn: string;
  /** Último dia da campanha (inclusive). */
  endsOn: string;
  durationMonths: number;
}

export interface PlanCatalogInput {
  id: string;
  code: string;
  name: string;
  priceCents: number;
  maxLives: number | null;
  checkoutEnabled: boolean;
  description: string | null;
  features: string[];
  highlightLabel: string | null;
}

export interface PlanCardView {
  code: string;
  name: string;
  description: string | null;
  features: string[];
  livesLabel: string;
  /** Limite de vidas do ciclo; `null` = sem limite. */
  maxLives: number | null;
  priceCents: number;
  checkoutEnabled: boolean;
  highlightLabel: string | null;
  promo: {
    priceCents: number;
    campaignName: string;
    /** Último dia da campanha (`AAAA-MM-DD`). */
    until: string;
    durationMonths: number;
  } | null;
}

/** "Até 200 vidas" ou "Sem limite de vidas". */
export function livesLabelOf(maxLives: number | null): string {
  return maxLives === null ? "Sem limite de vidas" : `Até ${maxLives.toLocaleString("pt-BR")} vidas`;
}

/**
 * A campanha está em vigor hoje e vale para o plano?
 */
export function campaignAppliesTo(campaign: CampaignOffer, planId: string, today: string): boolean {
  const inWindow = campaign.startsOn <= today && today <= campaign.endsOn;
  const forPlan = campaign.planIds === null || campaign.planIds.includes(planId);
  return inWindow && forPlan;
}

/**
 * Melhor campanha em vigor para o plano (a que deixa o preço menor), ou nula.
 */
export function bestCampaignFor(
  plan: { id: string; priceCents: number },
  campaigns: readonly CampaignOffer[],
  today: string
): CampaignOffer | null {
  const valid = campaigns.filter((campaign) => campaignAppliesTo(campaign, plan.id, today));
  if (valid.length === 0) return null;
  const price = (campaign: CampaignOffer) =>
    discountedCents(plan.priceCents, {
      id: campaign.id,
      kind: campaign.kind,
      percentOff: campaign.percentOff,
      amountOffCents: campaign.amountOffCents,
      priceCents: campaign.priceCents,
      startsOn: campaign.startsOn,
      endsOn: null,
      createdAt: "",
    });
  return [...valid].sort((a, b) => price(a) - price(b))[0];
}

/**
 * Cartões da vitrine, na ordem recebida.
 */
export function buildPlanCards(
  plans: readonly PlanCatalogInput[],
  campaigns: readonly CampaignOffer[],
  today: string
): PlanCardView[] {
  return plans.map((plan) => {
    const campaign = plan.checkoutEnabled ? bestCampaignFor(plan, campaigns, today) : null;
    const promoPrice = campaign
      ? discountedCents(plan.priceCents, {
          id: campaign.id,
          kind: campaign.kind,
          percentOff: campaign.percentOff,
          amountOffCents: campaign.amountOffCents,
          priceCents: campaign.priceCents,
          startsOn: campaign.startsOn,
          endsOn: null,
          createdAt: "",
        })
      : null;

    return {
      code: plan.code,
      name: plan.name,
      description: plan.description,
      features: plan.features,
      livesLabel: livesLabelOf(plan.maxLives),
      maxLives: plan.maxLives,
      priceCents: plan.priceCents,
      checkoutEnabled: plan.checkoutEnabled,
      highlightLabel: plan.highlightLabel,
      promo:
        campaign && promoPrice !== null && promoPrice < plan.priceCents
          ? {
              priceCents: promoPrice,
              campaignName: campaign.name,
              until: campaign.endsOn,
              durationMonths: campaign.durationMonths,
            }
          : null,
    };
  });
}
