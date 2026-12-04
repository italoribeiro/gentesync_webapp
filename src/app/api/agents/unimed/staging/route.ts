/**
 * =========================================================================================
 * ARQUIVO: src/app/api/agents/unimed/staging/route.ts
 * CAMADA:  API Route Handler (Consulta de Staging & Exclusão de Carga)
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * - GET:    Lista os lotes da organização ("Contrato X · Lote N · Novembro/26") e as linhas do
 *           lote escolhido (todas, paginado), os totais da importação e os Eventos da Folha.
 * - DELETE: Remove o lote inteiro do staging (exige RBAC `agent:panic`: owner/admin).
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação dos endpoints GET e DELETE /api/agents/unimed/staging.
 * - [29/11/2026] v1.1.0: O estorno libera as vidas da fatura no limite do plano e readmite linhas "Fora do plano".
 * - [03/12/2026] v2.0.0: Lotes: cada importação é um lote (`?lote=<id>`), não mais o número do contrato.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllStagingRows } from "@/lib/unimed-staging";
import { folhaEventsOf } from "@/modules/unimed/folha-events";
import { batchLabel, competenceOf } from "@/modules/unimed/batch";
import { assertPermission } from "@/lib/rbac";
import {
  guardAgentOperation,
  guardErrorResponse,
  markFreeLoadCompleted,
} from "@/lib/subscription-guard";
import { MODULE_SLUGS, UNIMED_AGENT_SLUG } from "@/modules/billing/module-access";
import { deleteAgentRun } from "@/lib/agent-runs";
import { releaseLivesOfReference, releaseOutOfPlanRowsSafely } from "@/lib/plan-usage";

/**
 * GET /api/agents/unimed/staging?lote=<id>
 * Lotes da empresa (mais recente primeiro) e as linhas do lote escolhido (o mais recente, sem `lote`).
 */
export async function GET(request: NextRequest) {
  try {
    const { supabase, organizationId, role } = await getActiveOrgContext();
    const loteParam = request.nextUrl.searchParams.get("lote")?.trim() || null;

    // 1. Lotes (execuções) da empresa. `agent_runs` só é lida pelo servidor, filtrando a empresa.
    const { data: runRows, error: runsError } = await createAdminClient()
      .from("agent_runs")
      .select("id, batch_number, contract_number, competence, metadata, created_at")
      .eq("organization_id", organizationId)
      .eq("agent_slug", UNIMED_AGENT_SLUG)
      .order("created_at", { ascending: false });

    if (runsError) throw runsError;

    const lotes = (runRows ?? []).map((row) => {
      const batch = {
        contractNumber: (row.contract_number as string | null) ?? null,
        batchNumber: (row.batch_number as number | null) ?? null,
        competence: (row.competence as string | null) ?? null,
      };
      return {
        id: row.id as string,
        numero: batch.batchNumber,
        contrato: batch.contractNumber,
        competencia: competenceOf(batch.competence),
        label: batchLabel(batch),
        criadoEm: row.created_at as string,
      };
    });

    // Eventos da Folha cadastrados na Conexão RM (a tela só exibe; as rotas usam estes).
    const { data: rmRow, error: rmError } = await supabase
      .from("rm_connections")
      .select("evt_saude_titular, evt_saude_dependente, evt_envelope_titular, evt_envelope_dependente")
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (rmError) throw rmError;
    const eventos = folhaEventsOf({
      evtSaudeTitular: rmRow?.evt_saude_titular,
      evtSaudeDependente: rmRow?.evt_saude_dependente,
      evtEnvelopeTitular: rmRow?.evt_envelope_titular,
      evtEnvelopeDependente: rmRow?.evt_envelope_dependente,
    });

    const loteAtivo = lotes.find((lote) => lote.id === loteParam) ?? lotes[0] ?? null;

    if (!loteAtivo) {
      return NextResponse.json({ role, lotes: [], loteAtivo: null, registros: [], importacao: null, eventos });
    }

    // 2. Todas as linhas do lote (paginado: o PostgREST devolve no máximo 1.000 por consulta).
    const registros = await fetchAllStagingRows<Record<string, unknown>>(supabase, {
      organizationId,
      batchId: loteAtivo.id,
      columns: "*",
    });

    // 3. Totais da importação guardados no lote (linhas lidas da planilha e rejeitadas no Data Quality).
    const metadata = (runRows ?? []).find((row) => row.id === loteAtivo.id)?.metadata as
      | { totalLinhasLidas?: number; linhasRejeitadas?: number }
      | undefined;

    return NextResponse.json({
      role,
      lotes,
      loteAtivo,
      registros,
      importacao:
        typeof metadata?.totalLinhasLidas === "number"
          ? { totalLinhasLidas: metadata.totalLinhasLidas, linhasRejeitadas: metadata.linhasRejeitadas ?? 0 }
          : null,
      eventos,
    });
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    const message =
      error instanceof Error ? error.message : "Erro ao consultar staging Unimed.";
    return NextResponse.json(
      { status: "ERRO", mensagem: message },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/agents/unimed/staging?lote=<id>
 * Exclui o lote inteiro do staging (protegido por RBAC `agent:panic`).
 */
export async function DELETE(request: NextRequest) {
  try {
    const ctx = await getActiveOrgContext();
    const { organizationId, role } = ctx;
    // Gravações no staging só pelo servidor (o usuário não grava direto: limite de vidas e estados).
    const stagingDb = createAdminClient();
    assertPermission(role, "agent:panic");

    const loteId = request.nextUrl.searchParams.get("lote")?.trim();
    if (!loteId) {
      return NextResponse.json(
        { status: "ERRO", mensagem: "Informe o lote para exclusão." },
        { status: 400 }
      );
    }

    const { access, runId } = await guardAgentOperation(ctx, {
      moduleSlug: MODULE_SLUGS.COPARTICIPACAO,
      permission: "agent:panic",
      intent: "run",
      runKey: loteId,
    });

    const { error } = await stagingDb
      .from("unimed_staging")
      .delete()
      .eq("organization_id", organizationId)
      .eq("batch_id", loteId);

    if (error) throw error;

    // Estornar a execução dona da carga grátis consome a carga grátis.
    if (runId && access.state === "free_in_progress" && access.freeRunId === runId) {
      await markFreeLoadCompleted(organizationId, MODULE_SLUGS.COPARTICIPACAO, runId);
    }

    await deleteAgentRun(ctx, UNIMED_AGENT_SLUG, loteId);

    // As vidas da fatura estornada deixam de contar no limite do plano; o espaço liberado
    // readmite linhas "Fora do plano" de outras faturas.
    await releaseLivesOfReference(organizationId, MODULE_SLUGS.COPARTICIPACAO, loteId);
    await releaseOutOfPlanRowsSafely(organizationId, MODULE_SLUGS.COPARTICIPACAO);

    return NextResponse.json({
      status: "SUCESSO",
      mensagem: "Lote excluído com sucesso.",
    });
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    const isForbidden =
      error instanceof Error && error.message.includes("Acesso negado (RBAC)");
    const message =
      error instanceof Error ? error.message : "Erro ao excluir carga.";
    return NextResponse.json(
      { status: "ERRO", mensagem: message },
      { status: isForbidden ? 403 : 500 }
    );
  }
}