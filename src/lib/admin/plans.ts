/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/plans.ts
 * CAMADA:  Core / Administração (Planos: Cadastro Completo)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  2.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Planos dinâmicos mantidos pelo painel (criar, editar, duplicar, reordenar, arquivar, restaurar,
 * excluir) e liberação de planos PRIVADOS por empresa. Tudo auditado; a vitrine pública é
 * invalidada a cada mudança. Regras:
 * - Indicadores: ATIVO (à venda), VENDA PELO SITE (desligado = sob consulta), PÚBLICO (vitrine)
 *   ou PRIVADO (só empresas liberadas), SELO DE DESTAQUE, ORDEM, FAIXA SUGERIDA (opcional).
 * - EXCLUIR só plano que nunca foi usado (sem assinatura, cobrança ou liberação); os demais são
 *   ARQUIVADOS (saem da venda e da lista padrão; quem assina continua normalmente).
 * - PREÇO novo vale para as assinaturas atuais a partir do próximo ciclo (com o desconto de cada
 *   empresa: `lib/billing/pricing-sync.ts`) e para as novas.
 * - LIMITE DE VIDAS maior readmite as linhas "Fora do plano" das empresas do plano.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `lib/billing/pricing-sync.ts`, `lib/billing/public-catalog.ts`, `lib/plan-usage.ts`,
 *   `lib/admin/audit.ts`
 * - Consumido por: `src/app/api/admin/plans/**`, `src/app/api/admin/clients/[id]/plans`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * - [30/11/2026] v1.1.0: Propagação pelo `syncSubscriptionPricing` (inclui desconto por empresa).
 * - [01/12/2026] v2.0.0: Cadastro completo (criar, duplicar, reordenar, arquivar, excluir), novos
 *   indicadores (público/privado, destaque, descrição, benefícios, faixa sugerida) e liberação de
 *   plano privado por empresa.
 * =========================================================================================
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { recordAdminAction } from "@/lib/admin/audit";
import type { PlatformAdminContext } from "@/lib/admin/guard";
import { BillingError } from "@/lib/billing/errors";
import { ASAAS_PROVIDER } from "@/lib/billing/asaas/client";
import { syncSubscriptionPricing } from "@/lib/billing/pricing-sync";
import { revalidatePlanCatalog } from "@/lib/billing/public-catalog";
import { releaseOutOfPlanRowsSafely } from "@/lib/plan-usage";
import { MODULE_SLUGS } from "@/modules/billing/module-access";
import { planCodeFromName } from "@/modules/admin/plan-rules";

const MODULE = MODULE_SLUGS.COPARTICIPACAO;
const LIVE_STATUSES = ["active", "past_due", "pending"];
const PLAN_COLUMNS =
  "id, code, name, price_cents, max_lives, checkout_enabled, is_active, is_public, highlight_label, description, features, sort_order, employee_range_code, archived_at, created_at";

export interface AdminPlanView {
  id: string;
  code: string;
  name: string;
  priceCents: number;
  maxLives: number | null;
  checkoutEnabled: boolean;
  isActive: boolean;
  isPublic: boolean;
  highlightLabel: string | null;
  description: string | null;
  features: string[];
  sortOrder: number;
  employeeRangeCode: string | null;
  archivedAt: string | null;
  /** Assinaturas ativas, pendentes ou em atraso neste plano. */
  liveSubscriptions: number;
  /** Empresas com o plano privado liberado. */
  assignedCompanies: number;
  /** true quando o plano já foi usado (assinatura, cobrança ou liberação): não pode ser excluído. */
  inUse: boolean;
}

export interface PlanInput {
  name: string;
  code?: string;
  priceCents: number;
  maxLives: number | null;
  checkoutEnabled: boolean;
  isActive: boolean;
  isPublic: boolean;
  highlightLabel: string | null;
  description: string | null;
  features: string[];
  employeeRangeCode: string | null;
}

export type PlanPatch = Partial<Omit<PlanInput, "code">>;

export interface PriceChangeReport {
  /** Assinaturas no Asaas com o novo preço (com o desconto de cada uma) a partir do próximo ciclo. */
  updatedSubscriptions: number;
  /** Ativações manuais (sem cobrança): só o valor contratado foi atualizado. */
  manualSubscriptions: number;
  /** Cobranças já geradas do próximo ciclo que receberam o novo valor. */
  updatedCharges: number;
  failures: { organizationId: string; message: string }[];
}

interface PlanRow {
  id: string;
  code: string;
  name: string;
  price_cents: number;
  max_lives: number | null;
  checkout_enabled: boolean;
  is_active: boolean;
  is_public: boolean;
  highlight_label: string | null;
  description: string | null;
  features: string[] | null;
  sort_order: number;
  employee_range_code: string | null;
  archived_at: string | null;
}

function toDbFields(input: PlanPatch): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  if (input.name !== undefined) fields.name = input.name.trim();
  if (input.priceCents !== undefined) fields.price_cents = input.priceCents;
  if (input.maxLives !== undefined) fields.max_lives = input.maxLives;
  if (input.checkoutEnabled !== undefined) fields.checkout_enabled = input.checkoutEnabled;
  if (input.isActive !== undefined) fields.is_active = input.isActive;
  if (input.isPublic !== undefined) fields.is_public = input.isPublic;
  if (input.highlightLabel !== undefined) fields.highlight_label = input.highlightLabel?.trim() || null;
  if (input.description !== undefined) fields.description = input.description?.trim() || null;
  if (input.features !== undefined) {
    fields.features = input.features.map((feature) => feature.trim()).filter(Boolean);
  }
  if (input.employeeRangeCode !== undefined) fields.employee_range_code = input.employeeRangeCode || null;
  return fields;
}

/**
 * Planos do módulo para o painel, na ordem de exibição.
 *
 * @param includeArchived Inclui os arquivados
 */
export async function listPlansForAdmin(includeArchived = false): Promise<AdminPlanView[]> {
  const client = createAdminClient();
  let query = client.from("plans").select(PLAN_COLUMNS).eq("module_slug", MODULE).order("sort_order");
  if (!includeArchived) query = query.is("archived_at", null);

  const [plansResult, subsResult, assignResult, chargesResult] = await Promise.all([
    query,
    client.from("module_subscriptions").select("plan_id, status, courtesy_plan_id").eq("module_slug", MODULE),
    client.from("plan_assignments").select("plan_id"),
    client.from("billing_expected_charges").select("plan_id").not("plan_id", "is", null).limit(10000),
  ]);

  for (const result of [plansResult, subsResult, assignResult, chargesResult]) {
    if (result.error) throw result.error;
  }

  const subs = subsResult.data ?? [];
  const usedIds = new Set<string>([
    ...subs.flatMap((sub) => [sub.plan_id as string | null, sub.courtesy_plan_id as string | null]),
    ...(assignResult.data ?? []).map((row) => row.plan_id as string),
    ...(chargesResult.data ?? []).map((row) => row.plan_id as string),
  ].filter((id): id is string => Boolean(id)));

  return ((plansResult.data ?? []) as PlanRow[]).map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    priceCents: row.price_cents,
    maxLives: row.max_lives,
    checkoutEnabled: row.checkout_enabled,
    isActive: row.is_active,
    isPublic: row.is_public,
    highlightLabel: row.highlight_label,
    description: row.description,
    features: row.features ?? [],
    sortOrder: row.sort_order,
    employeeRangeCode: row.employee_range_code,
    archivedAt: row.archived_at,
    liveSubscriptions: subs.filter((sub) => sub.plan_id === row.id && LIVE_STATUSES.includes(sub.status as string)).length,
    assignedCompanies: (assignResult.data ?? []).filter((item) => item.plan_id === row.id).length,
    inUse: usedIds.has(row.id),
  }));
}

/**
 * Faixas de funcionários (para a "faixa sugerida" do plano).
 */
export async function listEmployeeRanges(): Promise<{ code: string; label: string }[]> {
  const { data, error } = await createAdminClient().from("employee_ranges").select("code, label").order("code");
  if (error) throw error;
  return (data ?? []).map((row) => ({ code: row.code as string, label: row.label as string }));
}

async function findPlan(code: string): Promise<PlanRow & { id: string }> {
  const { data, error } = await createAdminClient()
    .from("plans")
    .select(PLAN_COLUMNS)
    .eq("module_slug", MODULE)
    .eq("code", code)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new BillingError("Plano não encontrado.", 404);
  return data as PlanRow;
}

async function viewOf(code: string): Promise<AdminPlanView> {
  const plan = (await listPlansForAdmin(true)).find((item) => item.code === code);
  if (!plan) throw new BillingError("Plano não encontrado.", 404);
  return plan;
}

async function uniqueCode(base: string): Promise<string> {
  const { data, error } = await createAdminClient().from("plans").select("code").eq("module_slug", MODULE);
  if (error) throw error;
  const taken = new Set((data ?? []).map((row) => row.code as string));
  if (!taken.has(base)) return base;
  for (let suffix = 2; suffix < 1000; suffix += 1) {
    const candidate = `${base}_${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  throw new BillingError("Não foi possível gerar um código único para o plano.", 409);
}

async function nextSortOrder(): Promise<number> {
  const { data } = await createAdminClient()
    .from("plans")
    .select("sort_order")
    .eq("module_slug", MODULE)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  return ((data?.sort_order as number | undefined) ?? 0) + 1;
}

/**
 * Cria um plano.
 */
export async function createPlan(
  admin: PlatformAdminContext,
  input: PlanInput,
  reason: string | null
): Promise<AdminPlanView> {
  const code = await uniqueCode(planCodeFromName(input.code?.trim() || input.name));
  const { error } = await createAdminClient().from("plans").insert({
    module_slug: MODULE,
    code,
    billing_cycle: "MONTHLY",
    currency: "BRL",
    sort_order: await nextSortOrder(),
    created_by: admin.userId,
    ...toDbFields(input),
  });
  if (error) throw error;

  await recordAdminAction(admin, { action: "plan.create", targetType: "plan", targetId: code, after: input, reason });
  revalidatePlanCatalog();
  return viewOf(code);
}

/**
 * Duplica um plano (cópia inativa, para ajustar antes de vender).
 */
export async function duplicatePlan(admin: PlatformAdminContext, code: string): Promise<AdminPlanView> {
  const source = await findPlan(code);
  return createPlan(
    admin,
    {
      name: `${source.name} (cópia)`,
      code: `${source.code}_copia`,
      priceCents: source.price_cents,
      maxLives: source.max_lives,
      checkoutEnabled: source.checkout_enabled,
      isActive: false,
      isPublic: source.is_public,
      highlightLabel: source.highlight_label,
      description: source.description,
      features: source.features ?? [],
      employeeRangeCode: source.employee_range_code,
    },
    `Cópia de ${code}`
  );
}

/**
 * Leva o novo preço às assinaturas atuais do plano (a partir do próximo ciclo), aplicando também
 * o desconto de cada empresa (`lib/billing/pricing-sync.ts`).
 */
async function propagatePrice(admin: PlatformAdminContext, planId: string): Promise<PriceChangeReport> {
  const client = createAdminClient();
  const report: PriceChangeReport = { updatedSubscriptions: 0, manualSubscriptions: 0, updatedCharges: 0, failures: [] };

  const { data: subs, error } = await client
    .from("module_subscriptions")
    .select("organization_id, module_slug, provider")
    .eq("plan_id", planId)
    .in("status", LIVE_STATUSES);
  if (error) throw error;

  for (const sub of subs ?? []) {
    try {
      const result = await syncSubscriptionPricing(sub.organization_id as string, sub.module_slug as string, admin.userId);
      if (sub.provider === ASAAS_PROVIDER) report.updatedSubscriptions += 1;
      else report.manualSubscriptions += 1;
      report.updatedCharges += result.updatedCharges;
    } catch (failure) {
      report.failures.push({
        organizationId: sub.organization_id as string,
        message: failure instanceof Error ? failure.message : String(failure),
      });
    }
  }

  return report;
}

/**
 * Altera um plano e aplica os efeitos (preço e limite de vidas).
 */
export async function updatePlanAsAdmin(
  admin: PlatformAdminContext,
  code: string,
  patch: PlanPatch,
  reason: string | null
): Promise<{ plan: AdminPlanView; priceReport: PriceChangeReport | null }> {
  const current = await findPlan(code);
  const update = toDbFields(patch);
  if (Object.keys(update).length === 0) throw new BillingError("Nada a alterar.", 422);

  const client = createAdminClient();
  const { error } = await client.from("plans").update(update).eq("id", current.id);
  if (error) throw error;

  const priceReport =
    patch.priceCents !== undefined && patch.priceCents !== current.price_cents
      ? await propagatePrice(admin, current.id)
      : null;

  const oldLives = current.max_lives;
  const livesGrew =
    patch.maxLives !== undefined && (patch.maxLives === null || (oldLives !== null && patch.maxLives > oldLives));
  if (livesGrew) {
    const { data: subs } = await client
      .from("module_subscriptions")
      .select("organization_id, module_slug")
      .eq("plan_id", current.id)
      .in("status", LIVE_STATUSES);
    for (const sub of subs ?? []) {
      await releaseOutOfPlanRowsSafely(sub.organization_id as string, sub.module_slug as string);
    }
  }

  await recordAdminAction(admin, {
    action: "plan.update",
    targetType: "plan",
    targetId: code,
    before: current,
    after: { ...update, priceReport },
    reason,
  });
  revalidatePlanCatalog();

  return { plan: await viewOf(code), priceReport };
}

/**
 * Sobe ou desce o plano na ordem de exibição (troca com o vizinho).
 */
export async function movePlan(admin: PlatformAdminContext, code: string, direction: "up" | "down"): Promise<void> {
  const plans = await listPlansForAdmin(false);
  const index = plans.findIndex((plan) => plan.code === code);
  if (index < 0) throw new BillingError("Plano não encontrado.", 404);
  const neighbor = plans[direction === "up" ? index - 1 : index + 1];
  if (!neighbor) return;

  // Renumera a lista inteira para não depender de ordens repetidas.
  const ordered = [...plans];
  [ordered[index], ordered[direction === "up" ? index - 1 : index + 1]] = [neighbor, ordered[index]];
  const client = createAdminClient();
  for (const [position, plan] of ordered.entries()) {
    if (plan.sortOrder === position + 1) continue;
    const { error } = await client.from("plans").update({ sort_order: position + 1 }).eq("id", plan.id);
    if (error) throw error;
  }

  await recordAdminAction(admin, { action: "plan.move", targetType: "plan", targetId: code, after: { direction } });
  revalidatePlanCatalog();
}

/**
 * Arquiva (sai da venda e da lista padrão) ou restaura um plano. Restaurar não reativa a venda.
 */
export async function setPlanArchived(
  admin: PlatformAdminContext,
  code: string,
  archived: boolean,
  reason: string | null
): Promise<AdminPlanView> {
  const current = await findPlan(code);
  const { error } = await createAdminClient()
    .from("plans")
    .update(archived ? { archived_at: new Date().toISOString(), is_active: false } : { archived_at: null })
    .eq("id", current.id);
  if (error) throw error;

  await recordAdminAction(admin, {
    action: archived ? "plan.archive" : "plan.restore",
    targetType: "plan",
    targetId: code,
    reason,
  });
  revalidatePlanCatalog();
  return viewOf(code);
}

/**
 * Exclui um plano que nunca foi usado.
 *
 * @throws {BillingError} 409 quando o plano já foi usado (arquive)
 */
export async function deletePlan(admin: PlatformAdminContext, code: string, reason: string | null): Promise<void> {
  const view = await viewOf(code);
  if (view.inUse) {
    throw new BillingError("Este plano já foi usado (assinatura, cobrança ou liberação). Arquive em vez de excluir.", 409);
  }

  const client = createAdminClient();
  const { count } = await client
    .from("marketing_campaigns")
    .select("id", { count: "exact", head: true })
    .contains("plan_ids", [view.id]);
  if ((count ?? 0) > 0) throw new BillingError("Este plano está em uma campanha. Arquive em vez de excluir.", 409);

  const { error } = await client.from("plans").delete().eq("id", view.id);
  if (error) throw error;

  await recordAdminAction(admin, { action: "plan.delete", targetType: "plan", targetId: code, before: view, reason });
  revalidatePlanCatalog();
}

/**
 * Planos privados liberados para a empresa.
 */
export async function listPlanAssignments(organizationId: string): Promise<{ code: string; name: string }[]> {
  const { data, error } = await createAdminClient()
    .from("plan_assignments")
    .select("plans(code, name)")
    .eq("organization_id", organizationId);
  if (error) throw error;
  return (data ?? [])
    .map((row) => (Array.isArray(row.plans) ? row.plans[0] : row.plans) as { code: string; name: string } | null)
    .filter((plan): plan is { code: string; name: string } => Boolean(plan));
}

/**
 * Libera (ou retira) um plano privado para uma empresa.
 */
export async function setPlanAssignment(
  admin: PlatformAdminContext,
  organizationId: string,
  code: string,
  assigned: boolean
): Promise<void> {
  const plan = await findPlan(code);
  const client = createAdminClient();

  const { error } = assigned
    ? await client
        .from("plan_assignments")
        .upsert({ organization_id: organizationId, plan_id: plan.id, created_by: admin.userId }, { onConflict: "organization_id,plan_id" })
    : await client.from("plan_assignments").delete().eq("organization_id", organizationId).eq("plan_id", plan.id);
  if (error) throw error;

  await recordAdminAction(admin, {
    action: assigned ? "plan.assign" : "plan.unassign",
    targetType: "plan",
    targetId: code,
    organizationId,
  });
}
