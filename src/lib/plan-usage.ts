/**
 * =========================================================================================
 * ARQUIVO: src/lib/plan-usage.ts
 * CAMADA:  Core / Billing (Aplicação do Limite de Vidas do Plano)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.3.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Aplica o limite de vidas do plano (`plans.max_lives`) ao agente Unimed:
 * - `resolveLivesPolicy`: limite e ciclo vigentes. Carga grátis = `billing_settings.free_load_max_lives`
 *   (padrão 50) no ciclo `FREE`; assinatura em vigor = limite do plano no ciclo do período pago;
 *   assinatura sem plano (ativação manual) = sem limite; módulo bloqueado = nada é admitido.
 * - `planUploadAllocation` + `recordAdmittedLives`: no upload, decide quais linhas entram (ordem da
 *   planilha) e grava as vidas admitidas em `plan_usage_lives`.
 * - `releaseLivesOfReference`: no estorno de uma fatura, libera as vidas dela.
 * - `countLivesInCycle`: limite e vidas usadas no ciclo (painel de administração e `/billing`).
 * - `countOutOfPlanLives`: vidas distintas aguardando com status "Fora do plano".
 * - `releaseOutOfPlanRows`: readmite linhas "Fora do plano" (9 → 1) quando o limite permite (após
 *   pagamento, troca de plano ou novo ciclo). Chamada no upload e quando a assinatura muda.
 * Acesso somente pela `service_role`, sempre filtrando pela organização informada.
 * Limitação conhecida: dois uploads simultâneos da mesma empresa podem ultrapassar o limite em
 * poucas vidas (não há trava entre eles).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `modules/unimed/plan-limit.ts`, `lib/subscription-guard.ts` (`loadModuleAccess`)
 * - Tabelas: `plan_usage_lives`, `plans`, `module_subscriptions`, `billing_settings`, `unimed_staging`
 * - Consumido por: `api/agents/unimed/upload`, `api/agents/unimed/staging` (estorno),
 *   `lib/billing/charges.ts` (mudança de assinatura)
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * - [30/11/2026] v1.1.0: Cortesia (plano da cortesia, ciclo mensal) e carga grátis extra (rodada e
 *   limite próprios).
 * - [02/12/2026] v1.2.0: `countOutOfPlanLives` (card "Seu plano" e convite ao upgrade).
 * - [03/12/2026] v1.3.0: Vidas e readmissão por lote (`batch_id`), não mais pelo número do contrato.
 * =========================================================================================
 */

import { io } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadModuleAccess } from "@/lib/subscription-guard";
import { refreshAgentRunStatusAsSystem } from "@/lib/agent-runs";
import { readPlatformSetting } from "@/lib/billing/settings";
import { dateInSaoPaulo } from "@/modules/billing/asaas-mapping";
import { UNIMED_AGENT_SLUG } from "@/modules/billing/module-access";
import {
  allocateLives,
  cycleKeyFor,
  lifeKey,
  STATUS_OUT_OF_PLAN,
  type LifeAllocation,
  type LifeSource,
} from "@/modules/unimed/plan-limit";

const PAGE_SIZE = 1000;
const WRITE_BATCH = 500;

export interface LivesPolicy {
  /** `null` = sem limite. */
  limit: number | null;
  cycleKey: string;
  source: "free" | "plan" | "unlimited";
}

/**
 * Limite e ciclo vigentes. `null` quando o módulo está bloqueado (nada deve ser admitido).
 */
export async function resolveLivesPolicy(
  organizationId: string,
  moduleSlug: string
): Promise<LivesPolicy | null> {
  const admin = createAdminClient();
  const access = await loadModuleAccess(organizationId, moduleSlug);
  await io();
  const now = new Date();

  const { data: subscription, error } = await admin
    .from("module_subscriptions")
    .select("plan_id, current_period_end, courtesy_until, courtesy_plan_id, free_load_round, free_load_max_lives, pending_plan_id, pending_plan_effective_on")
    .eq("organization_id", organizationId)
    .eq("module_slug", moduleSlug)
    .maybeSingle();

  if (error) throw error;

  if (access.state === "free_available" || access.state === "free_in_progress") {
    // Carga grátis (ou extra concedida pelo painel, com rodada e limite próprios).
    const round = (subscription?.free_load_round as number | undefined) ?? 0;
    const limit =
      (subscription?.free_load_max_lives as number | null | undefined) ??
      (await readPlatformSetting("free_load_max_lives"));
    const base = cycleKeyFor(true, null, now);
    return { limit, cycleKey: round > 0 ? `${base}:${round}` : base, source: "free" };
  }

  if (access.state !== "subscribed" && access.state !== "past_due_grace") return null;

  // Cortesia em vigor: limite do plano da cortesia, contagem por mês.
  const inCourtesy =
    Boolean(subscription?.courtesy_until) &&
    new Date(subscription?.courtesy_until as string).getTime() > now.getTime();
  // Downgrade agendado cuja data chegou vale mesmo antes da rotina diária aplicá-lo.
  const today = dateInSaoPaulo(now);
  const pendingDue =
    Boolean(subscription?.pending_plan_id) &&
    Boolean(subscription?.pending_plan_effective_on) &&
    (subscription?.pending_plan_effective_on as string) <= today;
  const basePlanId = pendingDue
    ? (subscription?.pending_plan_id as string)
    : ((subscription?.plan_id as string | null) ?? null);
  const planId = inCourtesy
    ? ((subscription?.courtesy_plan_id as string | null) ?? basePlanId)
    : basePlanId;
  const cycleKey = inCourtesy
    ? cycleKeyFor(false, null, now)
    : cycleKeyFor(false, (subscription?.current_period_end as string | null) ?? null, now);

  if (!planId) return { limit: null, cycleKey, source: "unlimited" };

  const { data: plan, error: planError } = await admin
    .from("plans")
    .select("max_lives")
    .eq("id", planId)
    .maybeSingle();

  if (planError) throw planError;

  const limit = (plan?.max_lives as number | null | undefined) ?? null;
  return { limit, cycleKey, source: limit === null ? "unlimited" : "plan" };
}
/**
 * Vidas já contadas no ciclo (paginado: o PostgREST devolve no máximo 1.000 linhas por vez).
 */
async function loadCountedLives(
  admin: SupabaseClient,
  organizationId: string,
  moduleSlug: string,
  cycleKey: string
): Promise<Set<string>> {
  const lives = new Set<string>();

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("plan_usage_lives")
      .select("life_key")
      .eq("organization_id", organizationId)
      .eq("module_slug", moduleSlug)
      .eq("cycle_key", cycleKey)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;
    for (const row of data ?? []) lives.add(row.life_key as string);
    if (!data || data.length < PAGE_SIZE) break;
  }

  return lives;
}

/**
 * Limite vigente e vidas já usadas no ciclo (para telas de acompanhamento).
 */
export async function countLivesInCycle(
  organizationId: string,
  moduleSlug: string
): Promise<{ policy: LivesPolicy | null; used: number }> {
  const policy = await resolveLivesPolicy(organizationId, moduleSlug);
  if (!policy) return { policy: null, used: 0 };
  const counted = await loadCountedLives(createAdminClient(), organizationId, moduleSlug, policy.cycleKey);
  return { policy, used: counted.size };
}

/**
 * Vidas distintas aguardando com status "Fora do plano" (incentivo ao upgrade na tela `/billing`).
 */
export async function countOutOfPlanLives(organizationId: string): Promise<number> {
  const admin = createAdminClient();
  const lives = new Set<string>();

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("unimed_staging")
      .select("id, batch_id, cpf_titular, nome_usou, nome_titular")
      .eq("organization_id", organizationId)
      .eq("status_integracao", STATUS_OUT_OF_PLAN)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;
    for (const row of (data ?? []) as OutOfPlanRow[]) lives.add(lifeKey(row));
    if (!data || data.length < PAGE_SIZE) break;
  }

  return lives.size;
}

export interface UploadAllocation {
  policy: LivesPolicy;
  allocation: LifeAllocation;
}

/**
 * Decide quais linhas da fatura entram no plano (não grava nada).
 */
export async function planUploadAllocation(
  organizationId: string,
  moduleSlug: string,
  rows: readonly LifeSource[]
): Promise<UploadAllocation | null> {
  const policy = await resolveLivesPolicy(organizationId, moduleSlug);
  if (!policy) return null;

  const counted =
    policy.limit === null
      ? new Set<string>()
      : await loadCountedLives(createAdminClient(), organizationId, moduleSlug, policy.cycleKey);

  return { policy, allocation: allocateLives(rows, counted, policy.limit) };
}

/**
 * Grava as vidas admitidas de uma fatura no ciclo (idempotente).
 */
export async function recordAdmittedLives(
  organizationId: string,
  moduleSlug: string,
  cycleKey: string,
  referenceKey: string,
  lifeKeys: readonly string[]
): Promise<void> {
  const admin = createAdminClient();
  const unique = [...new Set(lifeKeys)];

  for (let i = 0; i < unique.length; i += WRITE_BATCH) {
    const { error } = await admin.from("plan_usage_lives").upsert(
      unique.slice(i, i + WRITE_BATCH).map((life) => ({
        organization_id: organizationId,
        module_slug: moduleSlug,
        cycle_key: cycleKey,
        life_key: life,
        reference_key: referenceKey,
      })),
      {
        onConflict: "organization_id,module_slug,cycle_key,life_key,reference_key",
        ignoreDuplicates: true,
      }
    );

    if (error) throw error;
  }
}

/**
 * Libera as vidas de uma fatura estornada (em todos os ciclos).
 */
export async function releaseLivesOfReference(
  organizationId: string,
  moduleSlug: string,
  referenceKey: string
): Promise<void> {
  const { error } = await createAdminClient()
    .from("plan_usage_lives")
    .delete()
    .eq("organization_id", organizationId)
    .eq("module_slug", moduleSlug)
    .eq("reference_key", referenceKey);

  if (error) throw error;
}

interface OutOfPlanRow extends LifeSource {
  id: number;
  /** Lote da linha (as vidas readmitidas contam no lote dela). */
  batch_id: string | null;
}

/**
 * Readmite linhas "Fora do plano" (9 → 1), na ordem de importação, até o limite vigente.
 *
 * @returns Quantidade de linhas readmitidas
 */
export async function releaseOutOfPlanRows(
  organizationId: string,
  moduleSlug: string
): Promise<number> {
  const admin = createAdminClient();
  const rows: OutOfPlanRow[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("unimed_staging")
      .select("id, batch_id, cpf_titular, nome_usou, nome_titular")
      .eq("organization_id", organizationId)
      .eq("status_integracao", STATUS_OUT_OF_PLAN)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;
    rows.push(...((data ?? []) as OutOfPlanRow[]));
    if (!data || data.length < PAGE_SIZE) break;
  }

  if (rows.length === 0) return 0;

  const policy = await resolveLivesPolicy(organizationId, moduleSlug);
  if (!policy) return 0;

  const counted =
    policy.limit === null
      ? new Set<string>()
      : await loadCountedLives(admin, organizationId, moduleSlug, policy.cycleKey);

  // Uma única alocação na ordem de importação; vidas admitidas passam a contar no ciclo.
  const allocation = allocateLives(rows, counted, policy.limit);
  if (allocation.admittedIndexes.length === 0) return 0;

  const admitted = allocation.admittedIndexes.map((index) => rows[index]);
  const livesByBatch = new Map<string, Set<string>>();

  for (const row of admitted) {
    if (!row.batch_id) continue;
    const lives = livesByBatch.get(row.batch_id) ?? new Set<string>();
    lives.add(lifeKey(row));
    livesByBatch.set(row.batch_id, lives);
  }

  for (const [batchId, lives] of livesByBatch) {
    await recordAdmittedLives(organizationId, moduleSlug, policy.cycleKey, batchId, [...lives]);
  }

  const ids = admitted.map((row) => row.id);
  for (let i = 0; i < ids.length; i += WRITE_BATCH) {
    const { error } = await admin
      .from("unimed_staging")
      .update({ status_integracao: 1, motivo_erro: null })
      .eq("organization_id", organizationId)
      .eq("status_integracao", STATUS_OUT_OF_PLAN)
      .in("id", ids.slice(i, i + WRITE_BATCH));

    if (error) throw error;
  }

  for (const batchId of livesByBatch.keys()) {
    await refreshAgentRunStatusAsSystem(organizationId, UNIMED_AGENT_SLUG, batchId);
  }

  return ids.length;
}

/**
 * Versão que nunca propaga erro (para chamadas de efeito colateral, como o webhook).
 */
export async function releaseOutOfPlanRowsSafely(
  organizationId: string,
  moduleSlug: string
): Promise<void> {
  try {
    const released = await releaseOutOfPlanRows(organizationId, moduleSlug);
    if (released > 0) {
      console.info(`[GenteSync][PlanUsage] ${released} linha(s) readmitida(s) no plano.`);
    }
  } catch (error) {
    console.error("[GenteSync][PlanUsage] Falha ao readmitir linhas fora do plano:", error);
  }
}
