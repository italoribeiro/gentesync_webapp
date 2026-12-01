/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/campaigns.ts
 * CAMADA:  Core / Administração (Campanhas de Marketing)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO (decisões do usuário, 01/12/2026):
 * - Campanha: "do dia X ao dia Y" um preço promocional, % ou R$ de desconto, para um ou vários
 *   planos (ou todos). Quem entra mantém a oferta por N meses.
 * - Público escolhido pelo administrador: só NOVAS assinaturas (aplicada no checkout) ou NOVAS E
 *   ATUAIS (também aplicada agora às assinaturas em vigor dos planos, a partir do próximo ciclo
 *   e não antes do início da campanha).
 * - Encerrar: sai da vitrine e das novas assinaturas na hora; ofertas já concedidas e em curso
 *   seguem pelos N meses; as que ainda não começaram são canceladas.
 * - A oferta nunca pode deixar a cobrança abaixo de R$ 5,00 (mínimo do Asaas) em nenhum plano
 *   da campanha.
 * Tudo auditado; a vitrine pública é invalidada.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `modules/billing/pricing.ts`, `lib/billing/pricing-sync.ts`, `lib/billing/public-catalog.ts`
 * - Consumido por: `src/app/api/admin/campaigns/**`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { io } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAdminAction } from "@/lib/admin/audit";
import type { PlatformAdminContext } from "@/lib/admin/guard";
import { BillingError } from "@/lib/billing/errors";
import { ASAAS_PROVIDER, type AsaasCallContext } from "@/lib/billing/asaas/client";
import { getAsaasSubscription, listAsaasSubscriptionPayments } from "@/lib/billing/asaas/subscriptions";
import { syncSubscriptionPricing } from "@/lib/billing/pricing-sync";
import { revalidatePlanCatalog } from "@/lib/billing/public-catalog";
import { chargesForNextCycle, paidThroughDateOf } from "@/modules/admin/price-change";
import { addMonthsToDate, validateDiscount, type DiscountKind } from "@/modules/billing/pricing";
import { dateInSaoPaulo } from "@/modules/billing/asaas-mapping";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

const MODULE = MODULE_SLUGS.COPARTICIPACAO;

export type CampaignSituation = "scheduled" | "active" | "ended";

export interface AdminCampaignView {
  id: string;
  name: string;
  description: string | null;
  kind: DiscountKind;
  percentOff: number | null;
  amountOffCents: number | null;
  priceCents: number | null;
  planCodes: string[] | null;
  planNames: string[];
  startsOn: string;
  endsOn: string;
  audience: "new" | "new_and_existing";
  durationMonths: number;
  situation: CampaignSituation;
  endedAt: string | null;
  /** Empresas que receberam a oferta. */
  adoptions: number;
  createdAt: string;
}

export interface CampaignInput {
  name: string;
  description: string | null;
  kind: DiscountKind;
  /** % quando `percent`; centavos quando `fixed` (desconto) ou `price` (preço promocional). */
  value: number;
  /** Códigos dos planos; nulo = todos. */
  planCodes: string[] | null;
  startsOn: string;
  endsOn: string;
  audience: "new" | "new_and_existing";
  durationMonths: number;
  reason: string | null;
}

function situationOf(row: { starts_on: string; ends_on: string; ended_at: string | null; is_active: boolean }, today: string): CampaignSituation {
  if (row.ended_at || !row.is_active || row.ends_on < today) return "ended";
  return row.starts_on > today ? "scheduled" : "active";
}

/**
 * Campanhas do módulo (mais recentes primeiro).
 */
export async function listCampaigns(): Promise<AdminCampaignView[]> {
  const client = createAdminClient();
  await io();
  const today = dateInSaoPaulo(new Date());

  const [campaigns, plans, adoptions] = await Promise.all([
    client.from("marketing_campaigns").select("*").eq("module_slug", MODULE).order("created_at", { ascending: false }),
    client.from("plans").select("id, code, name").eq("module_slug", MODULE),
    client.from("subscription_discounts").select("campaign_id, organization_id").not("campaign_id", "is", null),
  ]);
  for (const result of [campaigns, plans, adoptions]) if (result.error) throw result.error;

  const planById = new Map((plans.data ?? []).map((plan) => [plan.id as string, plan]));

  return (campaigns.data ?? []).map((row) => {
    const ids = (row.plan_ids as string[] | null) ?? null;
    const orgs = new Set(
      (adoptions.data ?? []).filter((item) => item.campaign_id === row.id).map((item) => item.organization_id as string)
    );
    return {
      id: row.id as string,
      name: row.name as string,
      description: (row.description as string | null) ?? null,
      kind: row.kind as DiscountKind,
      percentOff: row.percent_off === null ? null : Number(row.percent_off),
      amountOffCents: (row.amount_off_cents as number | null) ?? null,
      priceCents: (row.price_cents as number | null) ?? null,
      planCodes: ids ? ids.map((id) => (planById.get(id)?.code as string) ?? id) : null,
      planNames: ids ? ids.map((id) => (planById.get(id)?.name as string) ?? "Plano removido") : [],
      startsOn: row.starts_on as string,
      endsOn: row.ends_on as string,
      audience: row.audience as AdminCampaignView["audience"],
      durationMonths: row.duration_months as number,
      situation: situationOf(row as never, today),
      endedAt: (row.ended_at as string | null) ?? null,
      adoptions: orgs.size,
      createdAt: row.created_at as string,
    };
  });
}

/**
 * Aplica a campanha às assinaturas em vigor dos planos (público "novas e atuais").
 *
 * @returns Quantidade de empresas que receberam a oferta
 */
async function applyToExisting(admin: PlatformAdminContext, campaign: { id: string; name: string } & CampaignInput, planIds: string[]): Promise<number> {
  const client = createAdminClient();
  const { data: subs, error } = await client
    .from("module_subscriptions")
    .select("organization_id, provider, external_subscription_id, plan_id, current_period_end")
    .eq("module_slug", MODULE)
    .in("status", ["active", "past_due"])
    .in("plan_id", planIds);
  if (error) throw error;

  await io();
  const today = dateInSaoPaulo(new Date());
  let applied = 0;

  for (const sub of subs ?? []) {
    const organizationId = sub.organization_id as string;
    let startsOn = today;

    if (sub.provider === ASAAS_PROVIDER && sub.external_subscription_id) {
      const ctx: AsaasCallContext = { organizationId, moduleSlug: MODULE, requestedBy: admin.userId };
      const [remote, listed] = await Promise.all([
        getAsaasSubscription(ctx, sub.external_subscription_id as string),
        listAsaasSubscriptionPayments(ctx, sub.external_subscription_id as string),
      ]);
      const payments = (listed.data.data ?? []).filter((payment) => !payment.deleted);
      const nextIds = new Set(chargesForNextCycle(payments, paidThroughDateOf(sub.current_period_end as string | null)));
      const nextDue = payments
        .filter((payment) => nextIds.has(payment.id) && payment.dueDate)
        .map((payment) => payment.dueDate as string)
        .sort()[0];
      startsOn = nextDue ?? remote.data.nextDueDate ?? today;
    }

    // Próximo ciclo, mas nunca antes do início da campanha.
    if (startsOn < campaign.startsOn) startsOn = campaign.startsOn;

    const { error: insertError } = await client.from("subscription_discounts").insert({
      organization_id: organizationId,
      module_slug: MODULE,
      source: "campaign",
      campaign_id: campaign.id,
      kind: campaign.kind,
      percent_off: campaign.kind === "percent" ? campaign.value : null,
      amount_off_cents: campaign.kind === "fixed" ? campaign.value : null,
      price_cents: campaign.kind === "price" ? campaign.value : null,
      starts_on: startsOn,
      ends_on: addMonthsToDate(startsOn, campaign.durationMonths),
      reason: `Campanha: ${campaign.name}`,
      created_by: admin.userId,
    });
    if (insertError) throw insertError;

    await syncSubscriptionPricing(organizationId, MODULE, admin.userId);
    applied += 1;
  }

  return applied;
}

/**
 * Cria uma campanha (e, se o público incluir clientes atuais, aplica a eles).
 */
export async function createCampaign(
  admin: PlatformAdminContext,
  input: CampaignInput
): Promise<{ campaign: AdminCampaignView; appliedToExisting: number }> {
  await io();
  const today = dateInSaoPaulo(new Date());
  if (input.endsOn < input.startsOn) throw new BillingError("A data final deve ser igual ou posterior à inicial.", 422);
  if (input.endsOn < today) throw new BillingError("A campanha termina no passado.", 422);

  const client = createAdminClient();
  const { data: plans, error: plansError } = await client
    .from("plans")
    .select("id, code, name, price_cents, checkout_enabled")
    .eq("module_slug", MODULE)
    .is("archived_at", null);
  if (plansError) throw plansError;

  const targets = (plans ?? []).filter((plan) =>
    input.planCodes === null ? plan.checkout_enabled : input.planCodes.includes(plan.code as string)
  );
  if (targets.length === 0) throw new BillingError("Escolha ao menos um plano.", 422);

  for (const plan of targets) {
    const problem = validateDiscount(plan.price_cents as number, input.kind, input.value);
    if (problem) throw new BillingError(`${plan.name}: ${problem}`, 422);
    if (input.kind === "price" && input.value >= (plan.price_cents as number)) {
      throw new BillingError(`${plan.name}: o preço promocional precisa ser menor que o preço do plano.`, 422);
    }
  }

  const planIds = targets.map((plan) => plan.id as string);
  const { data: inserted, error } = await client
    .from("marketing_campaigns")
    .insert({
      module_slug: MODULE,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      kind: input.kind,
      percent_off: input.kind === "percent" ? input.value : null,
      amount_off_cents: input.kind === "fixed" ? input.value : null,
      price_cents: input.kind === "price" ? input.value : null,
      plan_ids: input.planCodes === null ? null : planIds,
      starts_on: input.startsOn,
      ends_on: input.endsOn,
      audience: input.audience,
      duration_months: input.durationMonths,
      created_by: admin.userId,
    })
    .select("id")
    .single();
  if (error) throw error;

  const appliedToExisting =
    input.audience === "new_and_existing"
      ? await applyToExisting(admin, { ...input, id: inserted.id as string }, planIds)
      : 0;

  await recordAdminAction(admin, {
    action: "campaign.create",
    targetType: "campaign",
    targetId: inserted.id as string,
    after: { ...input, appliedToExisting },
    reason: input.reason,
  });
  revalidatePlanCatalog();

  const campaign = (await listCampaigns()).find((item) => item.id === inserted.id);
  if (!campaign) throw new BillingError("Campanha não encontrada após a criação.", 500);
  return { campaign, appliedToExisting };
}

/**
 * Encerra a campanha agora.
 */
export async function endCampaign(
  admin: PlatformAdminContext,
  campaignId: string,
  reason: string | null
): Promise<{ canceledScheduled: number }> {
  const client = createAdminClient();
  const { data: campaign, error } = await client
    .from("marketing_campaigns")
    .select("id, ended_at")
    .eq("id", campaignId)
    .maybeSingle();
  if (error) throw error;
  if (!campaign) throw new BillingError("Campanha não encontrada.", 404);
  if (campaign.ended_at) throw new BillingError("Esta campanha já está encerrada.", 409);

  await io();
  const today = dateInSaoPaulo(new Date());
  const { error: updateError } = await client
    .from("marketing_campaigns")
    .update({ ended_at: new Date().toISOString(), is_active: false })
    .eq("id", campaignId);
  if (updateError) throw updateError;

  // Ofertas que ainda não começaram são canceladas; as em curso seguem pelos N meses.
  const { data: scheduled, error: scheduledError } = await client
    .from("subscription_discounts")
    .select("id, organization_id, module_slug, starts_on")
    .eq("campaign_id", campaignId)
    .gt("starts_on", today);
  if (scheduledError) throw scheduledError;

  for (const rule of scheduled ?? []) {
    const { error: cancelError } = await client
      .from("subscription_discounts")
      .update({ ends_on: rule.starts_on, canceled_at: new Date().toISOString(), canceled_by: admin.userId })
      .eq("id", rule.id);
    if (cancelError) throw cancelError;
    await syncSubscriptionPricing(rule.organization_id as string, rule.module_slug as string, admin.userId);
  }

  await recordAdminAction(admin, {
    action: "campaign.end",
    targetType: "campaign",
    targetId: campaignId,
    after: { canceledScheduled: scheduled?.length ?? 0 },
    reason,
  });
  revalidatePlanCatalog();

  return { canceledScheduled: scheduled?.length ?? 0 };
}
