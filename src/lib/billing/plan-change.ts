/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/plan-change.ts
 * CAMADA:  Core / Billing (Troca de Plano, Cancelamento e Reativação)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO (decisões do usuário, 01/12/2026):
 * - UPGRADE (preço de tabela maior): vale na hora; cobrança AVULSA da diferença proporcional
 *   (`modules/billing/plan-change.ts`), vencimento em `first_due_days`, paga no mesmo painel de
 *   Pix/boleto. Não paga: bloqueia como cobrança vencida (após a carência). Diferença abaixo de
 *   R$ 5,00 não é cobrada.
 * - DOWNGRADE (preço menor): agendado para o fim do período pago; o cliente pode desistir até lá.
 * - LATERAL (mesmo preço) ou empresa em cortesia: vale na hora, sem cobrança.
 * - Na troca, o preço PROMOCIONAL de campanha (desconto `price`) termina (era do plano antigo);
 *   % e R$ (admin, campanha, cupom) continuam.
 * - Painel: além das regras do cliente, troca imediata sem cobrança ou no próximo ciclo.
 * - CANCELAMENTO: vale no fim do período pago (o acesso continua até lá); a assinatura do Asaas é
 *   removida (não gera mais cobranças) e o motivo fica registrado. REATIVAR antes do fim cria uma
 *   nova assinatura no Asaas com vencimento no fim do período.
 * Pré-condições do cliente: assinatura paga e em dia, sem diferença em aberto, sem cancelamento.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Tabelas: `module_subscriptions`, `plan_changes`, `billing_expected_charges` (`charge_kind`),
 *   `subscription_discounts` (migration 011)
 * - Consumido por: `api/billing/plan-change/**`, `api/billing/cancel`, `api/admin/clients/[id]/plan-change`,
 *   `api/cron/billing-sync`, `lib/plan-usage.ts`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * - [03/12/2026] v1.1.0: Empresa sem plano (ativação manual antiga): o painel define o plano inicial (vale na
 *   hora, sem cobrança, `from_plan_id` nulo). Assinatura fora do Asaas nunca gera cobrança de diferença (antes o
 *   upgrade trocava o plano e só depois falhava por falta de cliente no Asaas).
 * =========================================================================================
 */

import { io } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { BillingError } from "@/lib/billing/errors";
import { AsaasError, ASAAS_PROVIDER, type AsaasCallContext } from "@/lib/billing/asaas/client";
import { createAsaasPayment } from "@/lib/billing/asaas/payments";
import { createAsaasSubscription, deleteAsaasSubscription } from "@/lib/billing/asaas/subscriptions";
import { readPlatformSetting } from "@/lib/billing/settings";
import { getPlanById, getPlanByCode } from "@/lib/billing/plans";
import { loadDiscountRules, syncSubscriptionPricing } from "@/lib/billing/pricing-sync";
import { releaseOutOfPlanRowsSafely } from "@/lib/plan-usage";
import {
  addDaysToDate,
  centsToReais,
  dateInSaoPaulo,
  referencePeriodOf,
  subscriptionExternalReference,
} from "@/modules/billing/asaas-mapping";
import { addMonthsToDate, MIN_CHARGE_CENTS, priceOnDate } from "@/modules/billing/pricing";
import { classifyPlanChange, prorateUpgrade, type PlanChangeKind } from "@/modules/billing/plan-change";

export type PlanChangeMode = "immediate_prorated" | "immediate_free" | "next_cycle";
export type PlanChangeOrigin = "customer" | "admin";

/** Prefixo da referência externa das cobranças de diferença proporcional. */
export const PRORATION_REFERENCE_PREFIX = "gentesync:prorata:";

interface SubRow {
  id: string;
  organization_id: string;
  module_slug: string;
  plan_id: string | null;
  status: string;
  provider: string | null;
  external_customer_id: string | null;
  external_subscription_id: string | null;
  current_period_end: string | null;
  courtesy_until: string | null;
  pending_plan_id: string | null;
  pending_plan_effective_on: string | null;
  cancel_requested_at: string | null;
}

const SUB_COLUMNS =
  "id, organization_id, module_slug, plan_id, status, provider, external_customer_id, external_subscription_id, current_period_end, courtesy_until, pending_plan_id, pending_plan_effective_on, cancel_requested_at";

async function loadSub(admin: SupabaseClient, organizationId: string, moduleSlug: string): Promise<SubRow | null> {
  const { data, error } = await admin
    .from("module_subscriptions")
    .select(SUB_COLUMNS)
    .eq("organization_id", organizationId)
    .eq("module_slug", moduleSlug)
    .maybeSingle();
  if (error) throw error;
  return (data as SubRow | null) ?? null;
}

/** Diferença proporcional em aberto (não paga) da empresa, se houver. */
export async function loadOpenProration(
  admin: SupabaseClient,
  organizationId: string,
  moduleSlug: string
): Promise<{ externalChargeId: string; amountCents: number; dueDate: string | null; status: string } | null> {
  const { data, error } = await admin
    .from("billing_expected_charges")
    .select("external_charge_id, expected_amount_cents, due_date, status")
    .eq("organization_id", organizationId)
    .eq("module_slug", moduleSlug)
    .eq("charge_kind", "proration")
    .in("status", ["expected", "overdue"])
    .order("due_date")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data?.external_charge_id) return null;
  return {
    externalChargeId: data.external_charge_id as string,
    amountCents: data.expected_amount_cents as number,
    dueDate: (data.due_date as string | null) ?? null,
    status: data.status as string,
  };
}

export interface PlanChangePreview {
  kind: PlanChangeKind;
  mode: PlanChangeMode;
  /** Nulo na definição do plano inicial (empresa ativada sem plano). */
  fromPlan: { code: string; name: string } | null;
  toPlan: { code: string; name: string; priceCents: number };
  /** Diferença cobrada agora (0 quando não há cobrança). */
  prorationCents: number;
  remainingDays: number;
  cycleDays: number;
  /** Data em que o plano novo passa a valer. */
  effectiveOn: string;
  message: string;
}

interface ChangeContext {
  admin: SupabaseClient;
  sub: SubRow;
  today: string;
  periodStart: string;
  periodEnd: string;
  inCourtesy: boolean;
}

async function buildContext(organizationId: string, moduleSlug: string, origin: PlanChangeOrigin): Promise<ChangeContext> {
  const admin = createAdminClient();
  await io();
  const now = new Date();
  const today = dateInSaoPaulo(now);
  const sub = await loadSub(admin, organizationId, moduleSlug);

  if (!sub) throw new BillingError("Esta empresa ainda não tem assinatura deste módulo.", 409);
  // Sem plano (ativação manual antiga): só o painel define o plano inicial; o cliente assina pelo checkout.
  if (!sub.plan_id && origin === "customer") {
    throw new BillingError("Esta empresa ainda não tem um plano contratado.", 409);
  }

  const inCourtesy = Boolean(sub.courtesy_until) && new Date(sub.courtesy_until as string).getTime() > now.getTime();
  const paidUntil = sub.current_period_end ? dateInSaoPaulo(new Date(sub.current_period_end)) : null;

  if (origin === "customer" && !inCourtesy) {
    if (sub.status === "pending") {
      throw new BillingError("A assinatura ainda não foi paga: escolha o plano e pague a fatura em aberto.", 409);
    }
    if (sub.status === "past_due") throw new BillingError("Regularize a cobrança em aberto antes de trocar de plano.", 409);
    if (sub.status === "canceled" || sub.cancel_requested_at) {
      throw new BillingError("A assinatura está cancelada. Reative a assinatura para trocar de plano.", 409);
    }
    if (sub.status !== "active" || !paidUntil) throw new BillingError("Não há assinatura em vigor para trocar de plano.", 409);
    if (await loadOpenProration(admin, organizationId, moduleSlug)) {
      throw new BillingError("Há uma diferença de troca de plano em aberto. Pague-a antes de trocar de novo.", 409);
    }
  }

  const periodEnd = paidUntil && paidUntil > today ? paidUntil : today;
  return { admin, sub, today, periodStart: addMonthsToDate(periodEnd, -1), periodEnd, inCourtesy };
}

async function resolvePlans(ctx: ChangeContext, planCode: string, origin: PlanChangeOrigin) {
  const current = ctx.sub.plan_id ? await getPlanById(ctx.admin, ctx.sub.plan_id) : null;
  if (ctx.sub.plan_id && !current) throw new BillingError("Plano atual não encontrado.", 409);

  // Cliente: só planos que ele vê na vitrine. Painel: qualquer plano não arquivado.
  let target = await getPlanByCode(ctx.admin, ctx.sub.module_slug, planCode, ctx.sub.organization_id);
  if (!target && origin === "admin") {
    const { data } = await ctx.admin
      .from("plans")
      .select("id")
      .eq("module_slug", ctx.sub.module_slug)
      .eq("code", planCode)
      .is("archived_at", null)
      .maybeSingle();
    target = data ? await getPlanById(ctx.admin, data.id as string) : null;
  }
  if (!target) throw new BillingError("O plano escolhido não está disponível.", 422);
  if (origin === "customer" && !target.checkoutEnabled) {
    throw new BillingError("Este plano é sob consulta. Fale com o comercial.", 422);
  }
  if (current && target.id === current.id) throw new BillingError("Este já é o plano atual.", 409);
  return { current, target };
}

async function computePreview(
  ctx: ChangeContext,
  planCode: string,
  origin: PlanChangeOrigin,
  requestedMode: PlanChangeMode | null
): Promise<PlanChangePreview & { currentId: string | null; targetId: string }> {
  const { current, target } = await resolvePlans(ctx, planCode, origin);
  // Sem plano anterior não há diferença a calcular: é a definição inicial (registrada como "lateral").
  const kind = current ? classifyPlanChange(current.priceCents, target.priceCents) : "lateral";
  // Assinatura fora do Asaas (ativação manual) não tem como cobrar a diferença.
  const billable = ctx.sub.provider === ASAAS_PROVIDER && Boolean(ctx.sub.external_customer_id);

  let mode: PlanChangeMode =
    requestedMode ??
    (ctx.inCourtesy || kind === "lateral" ? "immediate_free" : kind === "upgrade" ? "immediate_prorated" : "next_cycle");
  if (!current || (mode === "immediate_prorated" && !billable)) mode = "immediate_free";

  let prorationCents = 0;
  let remainingDays = 0;
  let cycleDays = 0;

  if (current && mode === "immediate_prorated" && kind === "upgrade") {
    const rules = await loadDiscountRules(ctx.admin, ctx.sub.organization_id, ctx.sub.module_slug);
    const withoutPromo = rules.filter((rule) => rule.kind !== "price");
    const result = prorateUpgrade({
      oldEffectiveCents: priceOnDate(current.priceCents, rules, ctx.periodStart),
      newEffectiveCents: priceOnDate(target.priceCents, withoutPromo, ctx.periodStart),
      periodStart: ctx.periodStart,
      periodEnd: ctx.periodEnd,
      today: ctx.today,
    });
    prorationCents = result.chargeable ? result.cents : 0;
    remainingDays = result.remainingDays;
    cycleDays = result.cycleDays;
  }

  const effectiveOn = mode === "next_cycle" ? ctx.periodEnd : ctx.today;
  const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const brDate = (date: string) => date.split("-").reverse().join("/");

  const message = !current
    ? `O plano ${target.name} passa a valer agora (definição do plano, sem cobrança da diferença).`
    : mode === "next_cycle"
      ? `O plano ${target.name} passa a valer em ${brDate(effectiveOn)} (início do próximo ciclo), por ${money(target.priceCents)}/mês. Até lá, segue o plano atual.`
      : prorationCents > 0
        ? `O plano ${target.name} vale agora. Será gerada uma cobrança de ${money(prorationCents)} referente aos ${remainingDays} dia(s) restantes do ciclo; as próximas mensalidades saem por ${money(target.priceCents)}.`
        : `O plano ${target.name} vale agora, sem cobrança adicional. As próximas mensalidades saem por ${money(target.priceCents)}.`;

  return {
    kind,
    mode,
    fromPlan: current ? { code: current.code, name: current.name } : null,
    toPlan: { code: target.code, name: target.name, priceCents: target.priceCents },
    prorationCents,
    remainingDays,
    cycleDays,
    effectiveOn,
    message,
    currentId: current?.id ?? null,
    targetId: target.id,
  };
}

/**
 * Prévia da troca (não grava nada).
 */
export async function previewPlanChange(
  organizationId: string,
  moduleSlug: string,
  planCode: string,
  origin: PlanChangeOrigin = "customer",
  mode: PlanChangeMode | null = null
): Promise<PlanChangePreview> {
  const ctx = await buildContext(organizationId, moduleSlug, origin);
  const { currentId: _currentId, targetId: _targetId, ...preview } = await computePreview(ctx, planCode, origin, mode);
  void _currentId;
  void _targetId;
  return preview;
}

/** Encerra os descontos de preço promocional na data indicada; devolve o que foi alterado. */
async function endPromoDiscounts(
  admin: SupabaseClient,
  organizationId: string,
  moduleSlug: string,
  endOn: string
): Promise<{ id: string; ends_on: string | null }[]> {
  const { data, error } = await admin
    .from("subscription_discounts")
    .select("id, starts_on, ends_on")
    .eq("organization_id", organizationId)
    .eq("module_slug", moduleSlug)
    .eq("kind", "price");
  if (error) throw error;

  const changed: { id: string; ends_on: string | null }[] = [];
  for (const rule of data ?? []) {
    const currentEnd = (rule.ends_on as string | null) ?? null;
    if (currentEnd !== null && currentEnd <= endOn) continue;
    const newEnd = (rule.starts_on as string) > endOn ? (rule.starts_on as string) : endOn;
    const { error: updateError } = await admin.from("subscription_discounts").update({ ends_on: newEnd }).eq("id", rule.id);
    if (updateError) throw updateError;
    changed.push({ id: rule.id as string, ends_on: currentEnd });
  }
  return changed;
}

export interface PlanChangeResult extends PlanChangePreview {
  planChangeId: string;
  /** Cobrança da diferença (quando houver). */
  charge: { id: string; invoiceUrl: string | null; dueDate: string | null } | null;
}

/**
 * Executa a troca de plano.
 */
export async function requestPlanChange(
  organizationId: string,
  moduleSlug: string,
  planCode: string,
  options: { origin: PlanChangeOrigin; mode?: PlanChangeMode | null; requestedBy: string | null; reason?: string | null }
): Promise<PlanChangeResult> {
  const ctx = await buildContext(organizationId, moduleSlug, options.origin);
  const preview = await computePreview(ctx, planCode, options.origin, options.mode ?? null);
  const { admin, sub } = ctx;

  // Agendamento anterior (se houver) é substituído.
  if (sub.pending_plan_id) await cancelScheduledPlanChange(organizationId, moduleSlug, options.requestedBy, true);

  const endedDiscounts = await endPromoDiscounts(admin, organizationId, moduleSlug, preview.effectiveOn);

  const { data: change, error: changeError } = await admin
    .from("plan_changes")
    .insert({
      organization_id: organizationId,
      module_slug: moduleSlug,
      from_plan_id: preview.currentId,
      to_plan_id: preview.targetId,
      kind: preview.kind,
      origin: options.origin,
      mode: preview.mode,
      effective_on: preview.effectiveOn,
      proration_cents: preview.prorationCents,
      ended_discounts: endedDiscounts,
      status: preview.mode === "next_cycle" ? "scheduled" : "applied",
      applied_at: preview.mode === "next_cycle" ? null : new Date().toISOString(),
      requested_by: options.requestedBy,
      reason: options.reason ?? null,
    })
    .select("id")
    .single();
  if (changeError) throw changeError;

  let charge: PlanChangeResult["charge"] = null;

  if (preview.mode === "next_cycle") {
    const { error } = await admin
      .from("module_subscriptions")
      .update({ pending_plan_id: preview.targetId, pending_plan_effective_on: preview.effectiveOn })
      .eq("id", sub.id);
    if (error) throw error;
  } else {
    const { error } = await admin
      .from("module_subscriptions")
      .update({ plan_id: preview.targetId, pending_plan_id: null, pending_plan_effective_on: null })
      .eq("id", sub.id);
    if (error) throw error;

    if (preview.prorationCents >= MIN_CHARGE_CENTS) {
      if (sub.provider !== ASAAS_PROVIDER || !sub.external_customer_id) {
        throw new BillingError("Esta empresa não tem cliente no Asaas para gerar a cobrança da diferença.", 409);
      }
      const callCtx: AsaasCallContext = { organizationId, moduleSlug, requestedBy: options.requestedBy };
      const dueDate = addDaysToDate(ctx.today, await readPlatformSetting("first_due_days"));
      const created = await createAsaasPayment(callCtx, {
        customerId: sub.external_customer_id,
        valueInReais: centsToReais(preview.prorationCents),
        dueDate,
        description: `GenteSync · diferença proporcional: ${preview.fromPlan?.name ?? "sem plano"} → ${preview.toPlan.name}`,
        externalReference: `${PRORATION_REFERENCE_PREFIX}${change.id}`,
      });

      const { error: ledgerError } = await admin.from("billing_expected_charges").insert({
        organization_id: organizationId,
        module_slug: moduleSlug,
        subscription_id: sub.id,
        plan_id: preview.targetId,
        provider: ASAAS_PROVIDER,
        external_subscription_id: sub.external_subscription_id,
        external_charge_id: created.data.id,
        reference_period: referencePeriodOf(dueDate),
        due_date: dueDate,
        expected_amount_cents: preview.prorationCents,
        charge_kind: "proration",
        source_request_id: created.requestId,
        notes: `DIFERENCA_PROPORCIONAL: ${preview.fromPlan?.code ?? "sem_plano"} -> ${preview.toPlan.code}, ${preview.remainingDays}/${preview.cycleDays} dias.`,
      });
      if (ledgerError) throw ledgerError;

      await admin.from("plan_changes").update({ external_charge_id: created.data.id }).eq("id", change.id);
      charge = { id: created.data.id, invoiceUrl: created.data.invoiceUrl ?? null, dueDate };
    }

    await releaseOutOfPlanRowsSafely(organizationId, moduleSlug);
  }

  await syncSubscriptionPricing(organizationId, moduleSlug, options.requestedBy);

  const { currentId: _currentId, targetId: _targetId, ...result } = preview;
  void _currentId;
  void _targetId;
  return { ...result, planChangeId: change.id as string, charge };
}

/**
 * Desiste do downgrade agendado (devolve os descontos de preço promocional encerrados por ele).
 */
export async function cancelScheduledPlanChange(
  organizationId: string,
  moduleSlug: string,
  requestedBy: string | null,
  silent = false
): Promise<void> {
  const admin = createAdminClient();
  const sub = await loadSub(admin, organizationId, moduleSlug);
  if (!sub?.pending_plan_id) {
    if (silent) return;
    throw new BillingError("Não há mudança de plano agendada.", 409);
  }

  const { data: scheduled } = await admin
    .from("plan_changes")
    .select("id, ended_discounts")
    .eq("organization_id", organizationId)
    .eq("module_slug", moduleSlug)
    .eq("status", "scheduled");

  for (const change of scheduled ?? []) {
    for (const item of (change.ended_discounts as { id: string; ends_on: string | null }[]) ?? []) {
      await admin.from("subscription_discounts").update({ ends_on: item.ends_on }).eq("id", item.id);
    }
    await admin
      .from("plan_changes")
      .update({ status: "canceled", canceled_at: new Date().toISOString(), reason: requestedBy ? undefined : "substituída" })
      .eq("id", change.id);
  }

  const { error } = await admin
    .from("module_subscriptions")
    .update({ pending_plan_id: null, pending_plan_effective_on: null })
    .eq("id", sub.id);
  if (error) throw error;

  if (!silent) await syncSubscriptionPricing(organizationId, moduleSlug, requestedBy);
}

/**
 * Aplica os downgrades cuja data de efeito chegou (rotina diária e mudanças de assinatura).
 *
 * @returns Quantidade de empresas que mudaram de plano
 */
export async function applyDuePlanChanges(organizationId?: string): Promise<number> {
  const admin = createAdminClient();
  await io();
  const today = dateInSaoPaulo(new Date());

  let query = admin
    .from("module_subscriptions")
    .select("id, organization_id, module_slug, pending_plan_id, pending_plan_effective_on")
    .not("pending_plan_id", "is", null)
    .lte("pending_plan_effective_on", today);
  if (organizationId) query = query.eq("organization_id", organizationId);

  const { data, error } = await query;
  if (error) throw error;

  for (const row of data ?? []) {
    const { error: updateError } = await admin
      .from("module_subscriptions")
      .update({ plan_id: row.pending_plan_id, pending_plan_id: null, pending_plan_effective_on: null })
      .eq("id", row.id);
    if (updateError) throw updateError;

    await admin
      .from("plan_changes")
      .update({ status: "applied", applied_at: new Date().toISOString() })
      .eq("organization_id", row.organization_id)
      .eq("module_slug", row.module_slug)
      .eq("status", "scheduled");
  }

  return data?.length ?? 0;
}

/** Versão que nunca propaga erro. */
export async function applyDuePlanChangesSafely(organizationId?: string): Promise<void> {
  try {
    await applyDuePlanChanges(organizationId);
  } catch (error) {
    console.error("[GenteSync][PlanChange] Falha ao aplicar downgrade agendado:", error);
  }
}

/**
 * Cancela a assinatura no fim do período pago.
 */
export async function cancelSubscription(
  organizationId: string,
  moduleSlug: string,
  requestedBy: string | null,
  reason: string | null
): Promise<{ accessUntil: string | null }> {
  const admin = createAdminClient();
  const sub = await loadSub(admin, organizationId, moduleSlug);
  if (!sub || (sub.status !== "active" && sub.status !== "past_due")) {
    throw new BillingError("Não há assinatura em vigor para cancelar.", 409);
  }
  if (sub.cancel_requested_at) throw new BillingError("A assinatura já está cancelada.", 409);

  if (sub.pending_plan_id) await cancelScheduledPlanChange(organizationId, moduleSlug, requestedBy, true);

  if (sub.provider === ASAAS_PROVIDER && sub.external_subscription_id) {
    try {
      await deleteAsaasSubscription({ organizationId, moduleSlug, requestedBy }, sub.external_subscription_id);
    } catch (error) {
      if (!(error instanceof AsaasError && error.status === 404)) throw error;
    }

    // Mensalidades futuras deixam de existir (as vencidas continuam devidas).
    await io();
    const today = dateInSaoPaulo(new Date());
    await admin
      .from("billing_expected_charges")
      .update({ status: "canceled", notes: "CANCELAMENTO: assinatura cancelada pelo cliente." })
      .eq("subscription_id", sub.id)
      .eq("charge_kind", "subscription")
      .eq("status", "expected")
      .gte("due_date", today);
  }

  const now = new Date().toISOString();
  const { error } = await admin
    .from("module_subscriptions")
    .update({ status: "canceled", canceled_at: now, cancel_requested_at: now, cancel_reason: reason })
    .eq("id", sub.id);
  if (error) throw error;

  return { accessUntil: sub.current_period_end };
}

/**
 * Reativa uma assinatura cancelada antes do fim do período pago (nova assinatura no Asaas com
 * vencimento no fim do período).
 */
export async function reactivateSubscription(
  organizationId: string,
  moduleSlug: string,
  requestedBy: string | null
): Promise<{ nextDueDate: string }> {
  const admin = createAdminClient();
  await io();
  const now = new Date();
  const sub = await loadSub(admin, organizationId, moduleSlug);
  if (!sub || sub.status !== "canceled" || !sub.cancel_requested_at) {
    throw new BillingError("Não há cancelamento para desfazer.", 409);
  }
  if (!sub.current_period_end || new Date(sub.current_period_end).getTime() <= now.getTime()) {
    throw new BillingError("O período pago já terminou: assine novamente escolhendo um plano.", 409);
  }
  if (!sub.plan_id || !sub.external_customer_id) throw new BillingError("Assinatura sem plano ou cliente no Asaas.", 409);

  const plan = await getPlanById(admin, sub.plan_id);
  if (!plan) throw new BillingError("Plano da assinatura não encontrado.", 409);

  const nextDueDate = dateInSaoPaulo(new Date(sub.current_period_end));
  const rules = await loadDiscountRules(admin, organizationId, moduleSlug);
  const priceCents = Math.max(MIN_CHARGE_CENTS, priceOnDate(plan.priceCents, rules, nextDueDate));

  const created = await createAsaasSubscription(
    { organizationId, moduleSlug, requestedBy },
    {
      customerId: sub.external_customer_id,
      valueInReais: centsToReais(priceCents),
      nextDueDate,
      description: `GenteSync · ${plan.name}`,
      externalReference: subscriptionExternalReference(sub.id),
    }
  );

  const { error } = await admin
    .from("module_subscriptions")
    .update({
      status: "active",
      canceled_at: null,
      cancel_requested_at: null,
      external_subscription_id: created.data.id,
      contracted_price_cents: priceCents,
    })
    .eq("id", sub.id);
  if (error) throw error;

  return { nextDueDate };
}
