/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/clients.ts
 * CAMADA:  Core / Administração (Clientes)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Lista e ficha das empresas clientes para o painel (`service_role`, todas as empresas):
 * - Lista: nome, CNPJ, faixa declarada, situação da assinatura, plano, valor contratado, carga
 *   grátis, nº de usuários e última carga. Filtro por nome ou CNPJ (até 500 empresas).
 * - Ficha: cadastro, usuários (com e-mail), assinatura, vidas do ciclo, cobranças, cargas,
 *   webhooks, chamadas ao Asaas e ações do painel sobre a empresa.
 * - Ação: conferir com o Asaas (sincronização forçada), auditada.
 * Vínculos de suporte do painel (`support_expires_at`) não contam como usuários da empresa.
 * Leitura de dados pessoais (planilhas) NÃO faz parte da ficha: só contadores.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/app/api/admin/clients/**`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * - [30/11/2026] v1.1.0: Ficha com descontos, cortesia, carga grátis extra e planos (ações comerciais).
 * =========================================================================================
 */

import { createAdminClient } from "@/lib/supabase/admin";
import { recordAdminAction } from "@/lib/admin/audit";
import type { PlatformAdminContext } from "@/lib/admin/guard";
import { BillingError } from "@/lib/billing/errors";
import { syncModuleSubscription, type SyncResult } from "@/lib/billing/sync";
import { countLivesInCycle } from "@/lib/plan-usage";
import { readPlatformSetting } from "@/lib/billing/settings";
import { listPlanAssignments } from "@/lib/admin/plans";
import { dateInSaoPaulo } from "@/modules/billing/asaas-mapping";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

const MODULE = MODULE_SLUGS.COPARTICIPACAO;

export type FreeLoadSituation = "available" | "in_progress" | "used";

export interface AdminClientRow {
  id: string;
  name: string;
  cnpj: string | null;
  employeeRange: string | null;
  createdAt: string;
  subscriptionStatus: string | null;
  provider: string | null;
  planName: string | null;
  contractedCents: number | null;
  currentPeriodEnd: string | null;
  freeLoad: FreeLoadSituation;
  members: number;
  lastRunAt: string | null;
}

function freeLoadOf(sub: { free_run_id?: unknown; free_load_completed_at?: unknown } | undefined): FreeLoadSituation {
  if (!sub?.free_run_id) return "available";
  return sub.free_load_completed_at ? "used" : "in_progress";
}

/**
 * Lista de empresas (mais recentes primeiro).
 *
 * @param search Trecho do nome ou do CNPJ (opcional)
 */
export async function listClients(search: string | null): Promise<AdminClientRow[]> {
  const client = createAdminClient();
  let orgQuery = client
    .from("organizations")
    .select("id, name, cnpj, faixa_funcionarios, created_at")
    .order("created_at", { ascending: false })
    .limit(500);

  const term = search?.trim();
  if (term) {
    const digits = term.replace(/\D/g, "");
    const safe = term.replace(/[%,()*]/g, " ");
    orgQuery = digits.length >= 3
      ? orgQuery.or(`name.ilike.%${safe}%,cnpj.ilike.%${digits}%`)
      : orgQuery.ilike("name", `%${safe}%`);
  }

  const { data: orgs, error } = await orgQuery;
  if (error) throw error;

  const ids = (orgs ?? []).map((org) => org.id as string);
  if (ids.length === 0) return [];

  const [subs, plans, members, runs] = await Promise.all([
    client
      .from("module_subscriptions")
      .select("organization_id, status, provider, plan_id, contracted_price_cents, current_period_end, free_run_id, free_load_completed_at")
      .eq("module_slug", MODULE)
      .in("organization_id", ids),
    client.from("plans").select("id, name"),
    client.from("organization_members").select("organization_id").in("organization_id", ids).is("support_expires_at", null),
    client
      .from("agent_runs")
      .select("organization_id, created_at")
      .in("organization_id", ids)
      .order("created_at", { ascending: false })
      .limit(5000),
  ]);

  for (const result of [subs, plans, members, runs]) {
    if (result.error) throw result.error;
  }

  const planName = new Map((plans.data ?? []).map((plan) => [plan.id as string, plan.name as string]));

  return (orgs ?? []).map((org) => {
    const sub = (subs.data ?? []).find((item) => item.organization_id === org.id);
    const lastRun = (runs.data ?? []).find((item) => item.organization_id === org.id);
    return {
      id: org.id as string,
      name: org.name as string,
      cnpj: (org.cnpj as string | null) ?? null,
      employeeRange: (org.faixa_funcionarios as string | null) ?? null,
      createdAt: org.created_at as string,
      subscriptionStatus: (sub?.status as string | undefined) ?? null,
      provider: (sub?.provider as string | null | undefined) ?? null,
      planName: sub?.plan_id ? planName.get(sub.plan_id as string) ?? null : null,
      contractedCents: (sub?.contracted_price_cents as number | null | undefined) ?? null,
      currentPeriodEnd: (sub?.current_period_end as string | null | undefined) ?? null,
      freeLoad: freeLoadOf(sub),
      members: (members.data ?? []).filter((item) => item.organization_id === org.id).length,
      lastRunAt: (lastRun?.created_at as string | undefined) ?? null,
    };
  });
}

/**
 * Ficha completa de uma empresa.
 *
 * @throws {BillingError} 404 quando a empresa não existe
 */
export async function getClientDetail(organizationId: string) {
  const client = createAdminClient();

  const { data: org, error } = await client
    .from("organizations")
    .select("id, name, cnpj, email_corporativo, telefone_comercial, whatsapp, cidade, uf, faixa_funcionarios, qtd_coligadas, operadoras, admin_nome, admin_email, created_at")
    .eq("id", organizationId)
    .maybeSingle();

  if (error) throw error;
  if (!org) throw new BillingError("Empresa não encontrada.", 404);

  const [members, sub, charges, runs, events, requests, actions, rm] = await Promise.all([
    client.from("organization_members").select("user_id, role, created_at").eq("organization_id", organizationId).is("support_expires_at", null),
    client
      .from("module_subscriptions")
      .select("status, provider, plan_id, contracted_price_cents, current_period_end, past_due_since, canceled_at, external_customer_id, external_subscription_id, free_run_id, free_load_claimed_at, free_load_completed_at, updated_at, courtesy_until, courtesy_plan_id, free_load_round, free_load_max_lives, pending_plan_id, pending_plan_effective_on, cancel_requested_at, cancel_reason")
      .eq("organization_id", organizationId)
      .eq("module_slug", MODULE)
      .maybeSingle(),
    client
      .from("billing_expected_charges")
      .select("id, external_charge_id, reference_period, due_date, expected_amount_cents, received_amount_cents, status, notes")
      .eq("organization_id", organizationId)
      .order("due_date", { ascending: false })
      .limit(24),
    client
      .from("agent_runs")
      .select("reference_key, status, total_rows, total_amount, created_at, metadata")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .limit(20),
    client
      .from("billing_events")
      .select("event_type, received_at, processed_at, processing_error")
      .eq("organization_id", organizationId)
      .order("received_at", { ascending: false })
      .limit(20),
    client
      .from("billing_provider_requests")
      .select("operation, http_method, response_status, error_message, requested_at, duration_ms")
      .eq("organization_id", organizationId)
      .order("requested_at", { ascending: false })
      .limit(20),
    client
      .from("platform_audit_logs")
      .select("action, target_type, target_id, reason, created_at")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .limit(20),
    client.from("rm_connections").select("id", { count: "exact", head: true }).eq("organization_id", organizationId),
  ]);

  for (const result of [members, sub, charges, runs, events, requests, actions, rm]) {
    if (result.error) throw result.error;
  }

  const memberRows = await Promise.all(
    (members.data ?? []).map(async (member) => {
      const { data } = await client.auth.admin.getUserById(member.user_id as string);
      return {
        userId: member.user_id as string,
        email: data.user?.email ?? null,
        role: member.role as string,
        lastSignInAt: data.user?.last_sign_in_at ?? null,
      };
    })
  );

  let planName: string | null = null;
  if (sub.data?.plan_id) {
    const { data: plan } = await client.from("plans").select("name").eq("id", sub.data.plan_id).maybeSingle();
    planName = (plan?.name as string | undefined) ?? null;
  }

  const lives = await countLivesInCycle(organizationId, MODULE);

  const [discounts, planOptions, defaultFreeLives, planChanges] = await Promise.all([
    client
      .from("subscription_discounts")
      .select("id, kind, percent_off, amount_off_cents, price_cents, source, starts_on, ends_on, apply_to_open_invoice, reason, created_at, canceled_at")
      .eq("organization_id", organizationId)
      .eq("module_slug", MODULE)
      .order("created_at", { ascending: false }),
    client
      .from("plans")
      .select("id, code, name, price_cents, max_lives, is_active, is_public, archived_at")
      .eq("module_slug", MODULE)
      .order("sort_order"),
    readPlatformSetting("free_load_max_lives"),
    client
      .from("plan_changes")
      .select("id, from_plan_id, to_plan_id, kind, origin, mode, effective_on, proration_cents, status, reason, created_at")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);
  if (discounts.error) throw discounts.error;
  if (planChanges.error) throw planChanges.error;
  if (planOptions.error) throw planOptions.error;

  const courtesyPlanName = sub.data?.courtesy_plan_id
    ? ((planOptions.data ?? []).find((plan) => plan.id === sub.data?.courtesy_plan_id)?.name as string | undefined) ?? null
    : null;

  return {
    organization: org,
    rmConfigured: (rm.count ?? 0) > 0,
    members: memberRows,
    subscription: sub.data ? { ...sub.data, planName, freeLoad: freeLoadOf(sub.data) } : null,
    lives: {
      limit: lives.policy?.limit ?? null,
      used: lives.used,
      cycleKey: lives.policy?.cycleKey ?? null,
      source: lives.policy?.source ?? null,
    },
    charges: charges.data ?? [],
    runs: (runs.data ?? []).map((run) => ({
      referenceKey: run.reference_key as string,
      status: run.status as string,
      totalRows: run.total_rows as number,
      totalAmount: Number(run.total_amount ?? 0),
      createdAt: run.created_at as string,
      statusCounts: ((run.metadata as { statusCounts?: Record<string, number> } | null)?.statusCounts) ?? null,
    })),
    events: events.data ?? [],
    providerRequests: requests.data ?? [],
    adminActions: actions.data ?? [],
    commercial: {
      discounts: (discounts.data ?? []).map((row) => ({
        id: row.id as string,
        kind: row.kind as "percent" | "fixed" | "price",
        percentOff: row.percent_off === null ? null : Number(row.percent_off),
        amountOffCents: (row.amount_off_cents as number | null) ?? null,
        priceCents: (row.price_cents as number | null) ?? null,
        source: row.source as "admin" | "campaign" | "coupon",
        startsOn: row.starts_on as string,
        endsOn: (row.ends_on as string | null) ?? null,
        applyToOpenInvoice: row.apply_to_open_invoice as boolean,
        reason: (row.reason as string | null) ?? null,
        createdAt: row.created_at as string,
        canceledAt: (row.canceled_at as string | null) ?? null,
      })),
      courtesyUntil: (sub.data?.courtesy_until as string | null | undefined) ?? null,
      courtesyActive:
        Boolean(sub.data?.courtesy_until) && new Date(sub.data?.courtesy_until as string).getTime() > Date.now(),
      /** Hoje (`AAAA-MM-DD`, São Paulo), para a tela calcular a situação dos descontos. */
      today: dateInSaoPaulo(new Date()),
      courtesyPlanName,
      freeLoadRound: (sub.data?.free_load_round as number | undefined) ?? 0,
      freeLoadMaxLives: (sub.data?.free_load_max_lives as number | null | undefined) ?? null,
      defaultFreeLives,
      plans: (planOptions.data ?? []).map((plan) => ({
        code: plan.code as string,
        name: plan.name as string,
        priceCents: plan.price_cents as number,
        maxLives: (plan.max_lives as number | null) ?? null,
        isActive: plan.is_active as boolean,
        isPublic: plan.is_public as boolean,
        archived: Boolean(plan.archived_at),
      })),
      assignedPlans: await listPlanAssignments(organizationId),
      currentPlanCode: ((planOptions.data ?? []).find((plan) => plan.id === sub.data?.plan_id)?.code as string | undefined) ?? null,
      pendingPlanChange: sub.data?.pending_plan_id
        ? {
            planName:
              ((planOptions.data ?? []).find((plan) => plan.id === sub.data?.pending_plan_id)?.name as string | undefined) ?? "Plano",
            effectiveOn: (sub.data?.pending_plan_effective_on as string | null) ?? null,
          }
        : null,
      cancellation: sub.data?.cancel_requested_at
        ? { requestedAt: sub.data.cancel_requested_at as string, reason: (sub.data.cancel_reason as string | null) ?? null }
        : null,
      planChanges: (planChanges.data ?? []).map((change) => {
        const nameOf = (id: unknown) =>
          ((planOptions.data ?? []).find((plan) => plan.id === id)?.name as string | undefined) ?? "—";
        return {
          id: change.id as string,
          from: nameOf(change.from_plan_id),
          to: nameOf(change.to_plan_id),
          kind: change.kind as string,
          origin: change.origin as string,
          mode: change.mode as string,
          effectiveOn: change.effective_on as string,
          prorationCents: change.proration_cents as number,
          status: change.status as string,
          createdAt: change.created_at as string,
        };
      }),
    },
  };
}

export type AdminClientDetail = Awaited<ReturnType<typeof getClientDetail>>;

/**
 * Confere a assinatura da empresa com o Asaas agora (sem intervalo mínimo). Auditado.
 */
export async function syncClientAsAdmin(
  admin: PlatformAdminContext,
  organizationId: string
): Promise<SyncResult> {
  const result = await syncModuleSubscription(organizationId, MODULE, admin.userId);

  await recordAdminAction(admin, {
    action: "client.sync",
    targetType: "organization",
    targetId: organizationId,
    organizationId,
    after: result,
  });

  return result;
}
