/**
 * =========================================================================================
 * ARQUIVO: src/lib/subscription-guard.ts
 * CAMADA:  Core Security / Server-Side Module Access Guard
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  2.2.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Aplica no servidor a regra de acesso por módulo (`module-access.ts`), tanto em telas
 * quanto em rotas de API, de modo que nenhuma restrição dependa de esconder botões na UI:
 * - `requireModuleAccess`: guarda de página. Módulo bloqueado redireciona para `/billing`.
 * - `guardAgentOperation`: guarda de rota de API. Valida RBAC, resolve a execução
 *   (`agent_runs`), confere se ela pode ser operada e, na primeira gravação no RM, reserva
 *   atomicamente a carga grátis (`claim_free_load`).
 * - `finalizeFreeLoadIfDone`: encerra a carga grátis quando a execução não tem mais pendências.
 * Leituras de `module_subscriptions` e `billing_settings`, e a reserva da carga grátis, usam o
 * client admin, pois membros apenas leem a própria assinatura e nunca escrevem nela.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de:
 *     - `src/modules/billing/module-access.ts` (regras puras)
 *     - `src/lib/rbac.ts`, `src/lib/supabase/{server,admin}.ts`
 *     - RPC `claim_free_load` e tabelas `module_subscriptions`, `billing_settings`,
 *       `agent_runs` (migration 004)
 * - Consumido por:
 *     - `src/app/(dashboard)/agents/layout.tsx` e `src/app/(dashboard)/layout.tsx`
 *     - Rotas `src/app/api/agents/unimed/*`
 *
 * CHANGELOG:
 * - [26/11/2026] v1.0.0: Criação do guarda server-side de assinatura ativa.
 * - [28/11/2026] v2.0.0: Reescrito para acesso por módulo com carga grátis. Adicionados
 *   guardas de API, reserva atômica e encerramento da carga grátis.
 * - [28/11/2026] v2.0.1: `await io()` antes de ler a hora (Cache Components bloqueava o prerender).
 * - [28/11/2026] v2.2.0: `ZodError` (corpo inválido) vira HTTP 400 em vez de 500.
 * - [28/11/2026] v2.1.0: `guardErrorResponse` converte `AuthRequiredError` em HTTP 401.
 * - [28/11/2026] v2.0.2: `ensureAgentRunId` usa o client admin (o usuário autenticado não tem privilégio em `agent_runs`).
 * =========================================================================================
 */

import { resolveActiveMembership } from "@/lib/supabase/membership";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthRequiredError, createClient, type ActiveOrgContext } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { assertPermission, type PermissionAction } from "@/lib/rbac";
import {
  canOperateRun,
  canUploadNewRun,
  DEFAULT_GRACE_DAYS,
  describeBlock,
  evaluateModuleAccess,
  shouldClaimFreeLoad,
  UNIMED_AGENT_SLUG,
  type ModuleAccess,
  type ModuleSubscriptionSnapshot,
  type ModuleSubscriptionStatus,
} from "@/modules/billing/module-access";

/**
 * Erro de acesso a módulo, convertido em HTTP 402 pelas rotas de API.
 */
export class ModuleAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModuleAccessError";
  }
}

/** Lote (execução) inexistente ou de outra empresa. */
export class AgentRunNotFoundError extends Error {
  constructor(message = "Lote não encontrado. Atualize a página e escolha o lote de novo.") {
    super(message);
    this.name = "AgentRunNotFoundError";
  }
}

/**
 * Carrega a assinatura e a carência de um módulo e avalia o acesso.
 */
export async function loadModuleAccess(
  organizationId: string,
  moduleSlug: string
): Promise<ModuleAccess> {
  const admin = createAdminClient();

  const [subResult, graceResult] = await Promise.all([
    admin
      .from("module_subscriptions")
      .select(
        "status, past_due_since, current_period_end, free_run_id, free_load_completed_at, courtesy_until"
      )
      .eq("organization_id", organizationId)
      .eq("module_slug", moduleSlug)
      .maybeSingle(),
    admin
      .from("billing_settings")
      .select("value")
      .eq("key", "grace_days_past_due")
      .maybeSingle(),
  ]);

  if (subResult.error) throw subResult.error;

  const row = subResult.data;
  const snapshot: ModuleSubscriptionSnapshot | null = row
    ? {
        status: row.status as ModuleSubscriptionStatus,
        pastDueSince: row.past_due_since,
        currentPeriodEnd: row.current_period_end,
        freeRunId: row.free_run_id,
        freeLoadCompletedAt: row.free_load_completed_at,
        courtesyUntil: row.courtesy_until,
      }
    : null;

  // Diferença de troca de plano vencida e não paga: conta como atraso (carência e depois bloqueio).
  if (snapshot && snapshot.status === "active") {
    const { data: overdueProration } = await admin
      .from("billing_expected_charges")
      .select("due_date")
      .eq("organization_id", organizationId)
      .eq("module_slug", moduleSlug)
      .eq("charge_kind", "proration")
      .eq("status", "overdue")
      .order("due_date")
      .limit(1)
      .maybeSingle();
    if (overdueProration?.due_date) {
      snapshot.status = "past_due";
      snapshot.pastDueSince = `${overdueProration.due_date}T00:00:00-03:00`;
    }
  }

  const parsedGrace = Number(graceResult.data?.value);
  const graceDays = Number.isFinite(parsedGrace) ? parsedGrace : DEFAULT_GRACE_DAYS;

  // Cache Components: a hora corrente só pode ser lida depois de sinalizar I/O (fora do prerender).
  await io();
  return evaluateModuleAccess(snapshot, graceDays, new Date());
}

/**
 * Guarda de página: exige que o módulo não esteja bloqueado. Caso contrário, `/billing`.
 */
export async function requireModuleAccess(
  moduleSlug: string
): Promise<{ organizationId: string; role: string; access: ModuleAccess }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const membership = await resolveActiveMembership(supabase, user.id);

  if (!membership?.organization_id) {
    redirect("/onboarding");
  }

  const organizationId = membership.organization_id as string;
  const access = await loadModuleAccess(organizationId, moduleSlug);

  if (access.isLocked) {
    redirect("/billing");
  }

  return { organizationId, role: membership.role ?? "viewer", access };
}

/**
 * Opções do guarda de operação de agente em rotas de API.
 */
export interface AgentOperationOptions {
  moduleSlug: string;
  permission: PermissionAction;
  /** `upload` cria uma nova carga; `run` opera uma execução existente (`runKey`). */
  intent: "upload" | "run";
  /** Chave da execução (para a Unimed, o id do lote). Obrigatória em `intent: "run"`. */
  runKey?: string;
  agentSlug?: string;
  /** true quando a operação grava no RM e, portanto, reserva a carga grátis. */
  writesToRm?: boolean;
}

/**
 * Guarda de rota de API para operações de agente.
 *
 * @throws {Error} "Acesso negado (RBAC)" quando o papel não tem a permissão
 * @throws {ModuleAccessError} quando o módulo não permite a operação
 * @returns Acesso avaliado e id da execução (quando `intent: "run"`)
 */
export async function guardAgentOperation(
  ctx: ActiveOrgContext,
  options: AgentOperationOptions
): Promise<{ access: ModuleAccess; runId: string | null }> {
  assertPermission(ctx.role, options.permission);

  const access = await loadModuleAccess(ctx.organizationId, options.moduleSlug);

  if (options.intent === "upload") {
    if (!canUploadNewRun(access)) {
      throw new ModuleAccessError(describeBlock(access, "upload"));
    }
    return { access, runId: null };
  }

  if (!options.runKey) {
    throw new Error("Chave da execução (runKey) não informada.");
  }

  const runId = await ensureAgentRunId(
    ctx,
    options.agentSlug ?? UNIMED_AGENT_SLUG,
    options.runKey
  );

  if (!canOperateRun(access, runId)) {
    throw new ModuleAccessError(describeBlock(access, "run"));
  }

  if (options.writesToRm && shouldClaimFreeLoad(access)) {
    const admin = createAdminClient();
    const { data: claimed, error } = await admin.rpc("claim_free_load", {
      p_org_id: ctx.organizationId,
      p_module_slug: options.moduleSlug,
      p_run_id: runId,
    });

    if (error) throw error;

    if (claimed !== true) {
      throw new ModuleAccessError(describeBlock({ ...access, state: "free_in_progress" }, "run"));
    }
  }

  return { access, runId };
}

/**
 * Id do lote (execução em `agent_runs`) da empresa. O lote nasce no upload; aqui só é procurado
 * (antes a execução era criada se faltasse, o que deixaria a tela criar lotes vazios).
 *
 * @throws {AgentRunNotFoundError} quando o lote não existe nesta empresa
 */
async function ensureAgentRunId(
  ctx: ActiveOrgContext,
  agentSlug: string,
  referenceKey: string
): Promise<string> {
  const { data, error } = await createAdminClient()
    .from("agent_runs")
    .select("id")
    .eq("organization_id", ctx.organizationId)
    .eq("agent_slug", agentSlug)
    .eq("reference_key", referenceKey)
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new AgentRunNotFoundError();
  return data.id as string;
}

/**
 * Marca a carga grátis como concluída (idempotente) quando a execução informada é a dona.
 */
export async function markFreeLoadCompleted(
  organizationId: string,
  moduleSlug: string,
  runId: string
): Promise<void> {
  const admin = createAdminClient();
  const { error } = await admin
    .from("module_subscriptions")
    .update({ free_load_completed_at: new Date().toISOString() })
    .eq("organization_id", organizationId)
    .eq("module_slug", moduleSlug)
    .eq("free_run_id", runId)
    .is("free_load_completed_at", null);

  if (error) throw error;
}

/**
 * Encerra a carga grátis quando a execução dona não tem mais linhas pendentes de envio ao RM
 * (status 2, 5, 6 ou 8) e ao menos uma linha foi lançada no envelope (status 7).
 * Não faz nada se a execução não for a dona da carga grátis.
 */
export async function finalizeFreeLoadIfDone(
  ctx: ActiveOrgContext,
  moduleSlug: string,
  runId: string,
  batchId: string
): Promise<void> {
  const access = await loadModuleAccess(ctx.organizationId, moduleSlug);

  if (access.state !== "free_in_progress" || access.freeRunId !== runId) {
    return;
  }

  const base = () =>
    ctx.supabase
      .from("unimed_staging")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organizationId)
      .eq("batch_id", batchId);

  const [open, done] = await Promise.all([
    base().in("status_integracao", [2, 5, 6, 8]),
    base().eq("status_integracao", 7),
  ]);

  if (open.error) throw open.error;
  if (done.error) throw done.error;

  if ((open.count ?? 0) === 0 && (done.count ?? 0) > 0) {
    await markFreeLoadCompleted(ctx.organizationId, moduleSlug, runId);
  }
}

/**
 * Converte erros dos guardas em resposta HTTP. Retorna `null` para erros não relacionados.
 * - ModuleAccessError -> 402 (pagamento necessário)
 * - AgentRunNotFoundError -> 404 (lote inexistente)
 * - Erro de RBAC      -> 403
 * - AuthRequiredError  -> 401 (sem sessão)
 * - ZodError           -> 400 (corpo da requisição inválido)
 */
export function guardErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof ZodError) {
    const detalhe = error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    return NextResponse.json(
      { status: "ERRO", mensagem: `Requisição inválida (${detalhe}).` },
      { status: 400 }
    );
  }

  if (error instanceof AuthRequiredError) {
    const mensagem = "Sessão expirada ou usuário não autenticado. Entre novamente.";
    return NextResponse.json({ status: "ERRO", mensagem, error: mensagem }, { status: 401 });
  }

  if (error instanceof ModuleAccessError) {
    return NextResponse.json(
      { status: "BLOQUEADO", codigo: "MODULO_BLOQUEADO", mensagem: error.message },
      { status: 402 }
    );
  }

  if (error instanceof AgentRunNotFoundError) {
    return NextResponse.json({ status: "ERRO", mensagem: error.message }, { status: 404 });
  }

  if (error instanceof Error && error.message.includes("Acesso negado (RBAC)")) {
    return NextResponse.json(
      { status: "ERRO", mensagem: error.message },
      { status: 403 }
    );
  }

  return null;
}
