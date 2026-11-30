/**
 * =========================================================================================
 * ARQUIVO: src/lib/agent-runs.ts
 * CAMADA:  Core / Infrastructure (Registro de Execuções de Agentes - `agent_runs`)
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Mantém a tabela `agent_runs` (uma linha por fatura/carga):
 * - `registerUploadRun`:      cria/atualiza a execução no upload, com totais e metadados.
 * - `refreshAgentRunStatus`:  recalcula o status (`deriveRunStatus`) e os contadores por
 *                             `status_integracao` (`metadata.statusCounts`), usados pelo resumo.
 *                             É best-effort: falha em registrar status não derruba a operação.
 * - `deleteAgentRun`:         remove a execução quando a carga é estornada. A reserva da carga
 *                             grátis (`module_subscriptions.free_run_id`) não tem FK e não é
 *                             afetada.
 * Acessa `agent_runs` SEMPRE pelo servidor (`service_role`), sempre filtrando pela organização do
 * contexto já validado: o papel `authenticated` não tem privilégio de tabela em `agent_runs` (leitura e
 * escrita diretas pelo cliente são negadas), o que também impede que um `viewer` grave nela.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/modules/unimed/run-status.ts`, tabela `agent_runs` (migration 002)
 * - Consumido por: rotas `src/app/api/agents/unimed/*`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do registro de execuções (upload, status e estorno).
 * - [28/11/2026] v1.0.1: Grava `metadata.statusCounts` para o resumo ler de `agent_runs`.
 * - [28/11/2026] v1.0.2: Passa a usar o client admin (o usuário autenticado não tem privilégio em `agent_runs`).
 * - [29/11/2026] v1.1.0: Conta o status 9 ("Fora do plano") e `refreshAgentRunStatusAsSystem` (sem usuário).
 * =========================================================================================
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActiveOrgContext } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { deriveRunStatus, type StagingStatusCounts } from "@/modules/unimed/run-status";

const STAGING_STATUSES = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

/**
 * Dados da execução gravados no upload.
 */
export interface UploadRunInput {
  agentSlug: string;
  referenceKey: string;
  totalRows: number;
  totalAmount: number;
  metadata: Record<string, unknown>;
}

/**
 * Cria a execução (ou atualiza, se já existir) com totais e metadados do upload.
 * O `id` da execução é preservado em caso de conflito.
 */
export async function registerUploadRun(
  ctx: ActiveOrgContext,
  input: UploadRunInput
): Promise<void> {
  const { error } = await createAdminClient().from("agent_runs").upsert(
    {
      organization_id: ctx.organizationId,
      agent_slug: input.agentSlug,
      reference_key: input.referenceKey,
      status: "uploaded",
      total_rows: input.totalRows,
      total_amount: input.totalAmount,
      metadata: { ...input.metadata, statusCounts: { 1: input.totalRows } },
      created_by: ctx.user.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "organization_id,agent_slug,reference_key" }
  );

  if (error) throw error;
}

/**
 * Conta as linhas da staging da fatura por `status_integracao`.
 */
async function countStagingByStatus(
  client: SupabaseClient,
  organizationId: string,
  numContrato: string
): Promise<StagingStatusCounts> {
  const results = await Promise.all(
    STAGING_STATUSES.map((status) =>
      client
        .from("unimed_staging")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", organizationId)
        .eq("num_contrato", numContrato)
        .eq("status_integracao", status)
    )
  );

  const counts: Record<number, number> = {};
  results.forEach((result, index) => {
    if (result.error) throw result.error;
    counts[STAGING_STATUSES[index]] = result.count ?? 0;
  });

  return counts;
}

/**
 * Recalcula e grava o status da execução. Não propaga erros (best-effort).
 */
export async function refreshAgentRunStatus(
  ctx: ActiveOrgContext,
  agentSlug: string,
  referenceKey: string
): Promise<void> {
  await refreshRunStatus(ctx.supabase, ctx.organizationId, agentSlug, referenceKey);
}

/**
 * Mesmo que `refreshAgentRunStatus`, para rotinas sem usuário (webhook, sincronização): conta as
 * linhas com a `service_role`, sempre filtrando pela organização informada.
 */
export async function refreshAgentRunStatusAsSystem(
  organizationId: string,
  agentSlug: string,
  referenceKey: string
): Promise<void> {
  await refreshRunStatus(createAdminClient(), organizationId, agentSlug, referenceKey);
}

async function refreshRunStatus(
  client: SupabaseClient,
  organizationId: string,
  agentSlug: string,
  referenceKey: string
): Promise<void> {
  try {
    const counts = await countStagingByStatus(client, organizationId, referenceKey);
    const status = deriveRunStatus(counts);

    // Preserva o restante do metadata (arquivo, linhas rejeitadas etc.) e atualiza os contadores.
    const { data: current, error: readError } = await createAdminClient()
      .from("agent_runs")
      .select("metadata")
      .eq("organization_id", organizationId)
      .eq("agent_slug", agentSlug)
      .eq("reference_key", referenceKey)
      .maybeSingle();

    if (readError) throw readError;
    if (!current) return;

    const { error } = await createAdminClient()
      .from("agent_runs")
      .update({
        status,
        metadata: { ...(current.metadata ?? {}), statusCounts: counts },
        updated_at: new Date().toISOString(),
      })
      .eq("organization_id", organizationId)
      .eq("agent_slug", agentSlug)
      .eq("reference_key", referenceKey);

    if (error) throw error;
  } catch (error) {
    console.error("[GenteSync][AgentRuns] Falha ao atualizar status da execução:", error);
  }
}

/**
 * Remove a execução de uma carga estornada.
 */
export async function deleteAgentRun(
  ctx: ActiveOrgContext,
  agentSlug: string,
  referenceKey: string
): Promise<void> {
  const { error } = await createAdminClient()
    .from("agent_runs")
    .delete()
    .eq("organization_id", ctx.organizationId)
    .eq("agent_slug", agentSlug)
    .eq("reference_key", referenceKey);

  if (error) throw error;
}
