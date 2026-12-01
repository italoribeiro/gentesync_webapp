/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/commercial.ts
 * CAMADA:  Core / Administração (Ações Comerciais: Desconto, Cortesia, Carga Grátis Extra)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    30/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO (decisões do usuário, 30/11/2026; o administrador decide tudo):
 * - DESCONTO: em % (acompanha o preço do plano) ou em R$ (fixo), por N meses ou sem prazo. O
 *   administrador escolhe se vale a partir do PRÓXIMO CICLO (padrão) ou JÁ NA FATURA EM ABERTO.
 *   Vale para as cobranças com vencimento em [início, fim). Um desconto novo encerra o anterior
 *   na data em que começa. Encerrar = antecipar o fim para hoje. Nunca abaixo de R$ 5,00.
 * - CORTESIA: acesso sem cobrança até uma data (renovável), com o limite de vidas de um plano
 *   escolhido. Se houver assinatura no Asaas, a cobrança fica suspensa enquanto durar (cobranças
 *   em aberto do período removidas; próximo vencimento adiado para o fim). Encerrar antes =
 *   próximo vencimento em `first_due_days` dias ou no fim do período já pago (o que vier depois).
 * - CARGA GRÁTIS EXTRA: libera mais uma carga gratuita, com limite de vidas escolhido (padrão: o
 *   parâmetro geral). Só tem efeito quando a empresa não tem assinatura em vigor nem cortesia.
 * Tudo auditado; depois de cada ação o preço efetivo é reaplicado (`syncSubscriptionPricing`).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `modules/billing/pricing.ts`, `lib/billing/pricing-sync.ts`, `lib/admin/audit.ts`
 * - Consumido por: `src/app/api/admin/clients/[id]/{discounts,courtesy,free-load}/**`
 *
 * CHANGELOG:
 * - [30/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { io } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAdminAction } from "@/lib/admin/audit";
import type { PlatformAdminContext } from "@/lib/admin/guard";
import { BillingError } from "@/lib/billing/errors";
import { ASAAS_PROVIDER, type AsaasCallContext } from "@/lib/billing/asaas/client";
import {
  getAsaasSubscription,
  listAsaasSubscriptionPayments,
  updateAsaasSubscriptionNextDueDate,
} from "@/lib/billing/asaas/subscriptions";
import { readPlatformSetting } from "@/lib/billing/settings";
import { syncSubscriptionPricing, type PricingSyncReport } from "@/lib/billing/pricing-sync";
import { releaseOutOfPlanRowsSafely } from "@/lib/plan-usage";
import { addDaysToDate, dateInSaoPaulo } from "@/modules/billing/asaas-mapping";
import { chargesForNextCycle, paidThroughDateOf } from "@/modules/admin/price-change";
import { addMonthsToDate, validateDiscount } from "@/modules/billing/pricing";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

const MODULE = MODULE_SLUGS.COPARTICIPACAO;

interface SubRow {
  id: string;
  plan_id: string | null;
  provider: string | null;
  external_subscription_id: string | null;
  courtesy_until: string | null;
  free_load_round: number;
  current_period_end: string | null;
}

async function ensureSubscriptionRow(organizationId: string): Promise<SubRow> {
  const client = createAdminClient();
  const columns = "id, plan_id, provider, external_subscription_id, courtesy_until, free_load_round, current_period_end";

  const { data: org, error: orgError } = await client
    .from("organizations")
    .select("id")
    .eq("id", organizationId)
    .maybeSingle();
  if (orgError) throw orgError;
  if (!org) throw new BillingError("Empresa não encontrada.", 404);

  const { data, error } = await client
    .from("module_subscriptions")
    .select(columns)
    .eq("organization_id", organizationId)
    .eq("module_slug", MODULE)
    .maybeSingle();
  if (error) throw error;
  if (data) return data as SubRow;

  const { data: inserted, error: insertError } = await client
    .from("module_subscriptions")
    .insert({ organization_id: organizationId, module_slug: MODULE })
    .select(columns)
    .single();
  if (insertError) throw insertError;
  return inserted as SubRow;
}

/** Preço de referência para validar o desconto: plano da assinatura ou o plano mais barato. */
async function referencePriceCents(planId: string | null): Promise<number> {
  const client = createAdminClient();
  if (planId) {
    const { data } = await client.from("plans").select("price_cents").eq("id", planId).maybeSingle();
    if (data) return data.price_cents as number;
  }
  const { data } = await client
    .from("plans")
    .select("price_cents")
    .eq("module_slug", MODULE)
    .eq("is_active", true)
    .eq("checkout_enabled", true)
    .order("price_cents")
    .limit(1)
    .maybeSingle();
  return (data?.price_cents as number | undefined) ?? 0;
}

function callCtxFor(admin: PlatformAdminContext, organizationId: string): AsaasCallContext {
  return { organizationId, moduleSlug: MODULE, requestedBy: admin.userId };
}

export interface CreateDiscountInput {
  kind: "percent" | "fixed";
  /** % (0,01 a 100) quando `percent`; centavos quando `fixed`. */
  value: number;
  /** Duração em meses (cobranças); nulo = sem prazo. */
  months: number | null;
  applyToOpenInvoice: boolean;
  reason: string | null;
}

/**
 * Cria um desconto para a empresa (encerra o anterior na data de início do novo).
 */
export async function createDiscount(
  admin: PlatformAdminContext,
  organizationId: string,
  input: CreateDiscountInput
): Promise<{ discountId: string; startsOn: string; endsOn: string | null; pricing: PricingSyncReport }> {
  const sub = await ensureSubscriptionRow(organizationId);
  const problem = validateDiscount(await referencePriceCents(sub.plan_id), input.kind, input.value);
  if (problem) throw new BillingError(problem, 422);

  await io();
  const today = dateInSaoPaulo(new Date());
  let startsOn = today;

  if (sub.provider === ASAAS_PROVIDER && sub.external_subscription_id) {
    const ctx = callCtxFor(admin, organizationId);
    const [remote, listed] = await Promise.all([
      getAsaasSubscription(ctx, sub.external_subscription_id),
      listAsaasSubscriptionPayments(ctx, sub.external_subscription_id),
    ]);
    const payments = (listed.data.data ?? []).filter((payment) => !payment.deleted);

    if (input.applyToOpenInvoice) {
      // Já na fatura em aberto: começa no vencimento da cobrança em aberto mais antiga (ou hoje, se
      // não houver), para que "N meses" inclua essa fatura.
      const openDues = payments
        .filter((payment) => payment.status === "PENDING" || payment.status === "OVERDUE")
        .map((payment) => payment.dueDate)
        .filter((due): due is string => Boolean(due))
        .sort();
      startsOn = openDues[0] ?? today;
    } else {
      // Próximo ciclo: primeira cobrança do próximo ciclo já gerada, ou o próximo vencimento.
      const nextIds = new Set(chargesForNextCycle(payments, paidThroughDateOf(sub.current_period_end)));
      const nextDues = payments
        .filter((payment) => nextIds.has(payment.id) && payment.dueDate)
        .map((payment) => payment.dueDate as string)
        .sort();
      startsOn = nextDues[0] ?? remote.data.nextDueDate ?? today;
    }
  }

  const endsOn = input.months ? addMonthsToDate(startsOn, input.months) : null;
  const client = createAdminClient();

  // Encerra descontos do ADMIN que ainda valeriam a partir do início do novo (campanha e cupom
  // ficam: na mesma data vale só o maior).
  const { data: existing, error: existingError } = await client
    .from("subscription_discounts")
    .select("id, starts_on, ends_on")
    .eq("organization_id", organizationId)
    .eq("module_slug", MODULE)
    .eq("source", "admin");
  if (existingError) throw existingError;

  for (const rule of existing ?? []) {
    const ruleEnd = (rule.ends_on as string | null) ?? null;
    if (ruleEnd !== null && ruleEnd <= startsOn) continue;
    const ruleStart = rule.starts_on as string;
    const patch =
      ruleStart < startsOn
        ? { ends_on: startsOn }
        : { ends_on: ruleStart, canceled_at: new Date().toISOString(), canceled_by: admin.userId };
    const { error: closeError } = await client.from("subscription_discounts").update(patch).eq("id", rule.id);
    if (closeError) throw closeError;
  }

  const { data: inserted, error: insertError } = await client
    .from("subscription_discounts")
    .insert({
      organization_id: organizationId,
      module_slug: MODULE,
      kind: input.kind,
      percent_off: input.kind === "percent" ? input.value : null,
      amount_off_cents: input.kind === "fixed" ? input.value : null,
      starts_on: startsOn,
      ends_on: endsOn,
      apply_to_open_invoice: input.applyToOpenInvoice,
      reason: input.reason,
      created_by: admin.userId,
    })
    .select("id")
    .single();
  if (insertError) throw insertError;

  const pricing = await syncSubscriptionPricing(organizationId, MODULE, admin.userId, {
    includeOpenCharges: input.applyToOpenInvoice,
  });

  await recordAdminAction(admin, {
    action: "discount.create",
    targetType: "subscription_discount",
    targetId: inserted.id as string,
    organizationId,
    after: { ...input, startsOn, endsOn, pricing },
    reason: input.reason,
  });

  return { discountId: inserted.id as string, startsOn, endsOn, pricing };
}

/**
 * Encerra um desconto hoje (se ainda não começou, ele nunca vale).
 */
export async function endDiscount(
  admin: PlatformAdminContext,
  organizationId: string,
  discountId: string,
  reason: string | null
): Promise<{ endsOn: string; pricing: PricingSyncReport }> {
  const client = createAdminClient();
  const { data: rule, error } = await client
    .from("subscription_discounts")
    .select("id, starts_on, ends_on")
    .eq("id", discountId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw error;
  if (!rule) throw new BillingError("Desconto não encontrado.", 404);

  await io();
  const today = dateInSaoPaulo(new Date());
  const currentEnd = (rule.ends_on as string | null) ?? null;
  if (currentEnd !== null && currentEnd <= today) throw new BillingError("Este desconto já está encerrado.", 409);

  const startsOn = rule.starts_on as string;
  const endsOn = startsOn > today ? startsOn : today;

  const { error: updateError } = await client
    .from("subscription_discounts")
    .update({ ends_on: endsOn, canceled_at: new Date().toISOString(), canceled_by: admin.userId })
    .eq("id", discountId);
  if (updateError) throw updateError;

  const pricing = await syncSubscriptionPricing(organizationId, MODULE, admin.userId);

  await recordAdminAction(admin, {
    action: "discount.end",
    targetType: "subscription_discount",
    targetId: discountId,
    organizationId,
    before: { ends_on: currentEnd },
    after: { ends_on: endsOn, pricing },
    reason,
  });

  return { endsOn, pricing };
}

/**
 * Concede ou renova a cortesia até `untilDate` (último dia coberto, `AAAA-MM-DD`).
 */
export async function grantCourtesy(
  admin: PlatformAdminContext,
  organizationId: string,
  input: { untilDate: string; planCode: string; reason: string | null }
): Promise<{ courtesyUntil: string; pricing: PricingSyncReport }> {
  await io();
  const today = dateInSaoPaulo(new Date());
  if (input.untilDate < today) throw new BillingError("A data final da cortesia não pode estar no passado.", 422);

  const client = createAdminClient();
  const { data: plan, error: planError } = await client
    .from("plans")
    .select("id, name")
    .eq("module_slug", MODULE)
    .eq("code", input.planCode)
    .maybeSingle();
  if (planError) throw planError;
  if (!plan) throw new BillingError("Plano da cortesia não encontrado.", 422);

  const sub = await ensureSubscriptionRow(organizationId);
  const courtesyUntil = new Date(`${addDaysToDate(input.untilDate, 1)}T00:00:00-03:00`).toISOString();
  const renewing = Boolean(sub.courtesy_until) && new Date(sub.courtesy_until as string).getTime() > Date.now();

  const { error } = await client
    .from("module_subscriptions")
    .update({ courtesy_until: courtesyUntil, courtesy_plan_id: plan.id })
    .eq("id", sub.id);
  if (error) throw error;

  const pricing = await syncSubscriptionPricing(organizationId, MODULE, admin.userId);
  await releaseOutOfPlanRowsSafely(organizationId, MODULE);

  await recordAdminAction(admin, {
    action: renewing ? "courtesy.renew" : "courtesy.grant",
    targetType: "organization",
    targetId: organizationId,
    organizationId,
    before: { courtesy_until: sub.courtesy_until },
    after: { courtesy_until: courtesyUntil, plan: input.planCode, pricing },
    reason: input.reason,
  });

  return { courtesyUntil, pricing };
}

/**
 * Encerra a cortesia agora; com assinatura no Asaas, a próxima cobrança vence em
 * `first_due_days` dias.
 */
export async function endCourtesy(
  admin: PlatformAdminContext,
  organizationId: string,
  reason: string | null
): Promise<{ nextDueDate: string | null }> {
  const sub = await ensureSubscriptionRow(organizationId);
  await io();
  const now = new Date();
  if (!sub.courtesy_until || new Date(sub.courtesy_until).getTime() <= now.getTime()) {
    throw new BillingError("Esta empresa não está em cortesia.", 409);
  }

  const client = createAdminClient();
  const { error } = await client
    .from("module_subscriptions")
    .update({ courtesy_until: now.toISOString() })
    .eq("id", sub.id);
  if (error) throw error;

  let nextDueDate: string | null = null;
  if (sub.provider === ASAAS_PROVIDER && sub.external_subscription_id) {
    const ctx = callCtxFor(admin, organizationId);
    const remote = await getAsaasSubscription(ctx, sub.external_subscription_id);
    // Volta a cobrar no que vier depois: o prazo do 1º vencimento ou o fim do período já pago.
    const byDays = addDaysToDate(dateInSaoPaulo(now), await readPlatformSetting("first_due_days"));
    const paidUntil = sub.current_period_end ? dateInSaoPaulo(new Date(sub.current_period_end)) : null;
    const resume = paidUntil && paidUntil > byDays ? paidUntil : byDays;
    nextDueDate = remote.data.nextDueDate ?? null;
    if (!remote.data.deleted && (!nextDueDate || nextDueDate > resume)) {
      await updateAsaasSubscriptionNextDueDate(ctx, sub.external_subscription_id, resume);
      nextDueDate = resume;
    }
  }

  await syncSubscriptionPricing(organizationId, MODULE, admin.userId);

  await recordAdminAction(admin, {
    action: "courtesy.end",
    targetType: "organization",
    targetId: organizationId,
    organizationId,
    before: { courtesy_until: sub.courtesy_until },
    after: { courtesy_until: now.toISOString(), nextDueDate },
    reason,
  });

  return { nextDueDate };
}

/**
 * Libera mais uma carga gratuita com o limite de vidas escolhido.
 */
export async function grantExtraFreeLoad(
  admin: PlatformAdminContext,
  organizationId: string,
  input: { maxLives: number; reason: string | null }
): Promise<{ round: number; maxLives: number }> {
  const sub = await ensureSubscriptionRow(organizationId);
  const round = (sub.free_load_round ?? 0) + 1;

  const { error } = await createAdminClient()
    .from("module_subscriptions")
    .update({
      free_run_id: null,
      free_load_claimed_at: null,
      free_load_completed_at: null,
      free_load_round: round,
      free_load_max_lives: input.maxLives,
    })
    .eq("id", sub.id);
  if (error) throw error;

  await recordAdminAction(admin, {
    action: "free_load.grant",
    targetType: "organization",
    targetId: organizationId,
    organizationId,
    after: { round, maxLives: input.maxLives },
    reason: input.reason,
  });

  return { round, maxLives: input.maxLives };
}
