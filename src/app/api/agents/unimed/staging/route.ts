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
 * - GET:    Lista os contratos disponíveis na organização e, quando `numContrato` é
 *           informado, retorna os registros analíticos da fatura (até 1000 linhas).
 * - DELETE: Remove todos os registros de um contrato na `unimed_staging` (exige RBAC
 *           `agent:panic` — apenas owner/admin).
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação dos endpoints GET e DELETE /api/agents/unimed/staging.
 * - [29/11/2026] v1.1.0: O estorno libera as vidas da fatura no limite do plano e readmite linhas "Fora do plano".
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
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
 * GET /api/agents/unimed/staging?numContrato=...
 * Retorna lista de contratos recentes e os registros da fatura ativa.
 */
export async function GET(request: NextRequest) {
  try {
    const { supabase, organizationId, role } = await getActiveOrgContext();
    const numContratoParam = request.nextUrl.searchParams.get("numContrato")?.trim();

    // 1. Busca contratos distintos existentes na staging da organização
    const { data: contratoRows, error: contratosError } = await supabase
      .from("unimed_staging")
      .select("num_contrato, data_importacao")
      .eq("organization_id", organizationId)
      .order("data_importacao", { ascending: false })
      .limit(500);

    if (contratosError) throw contratosError;

    const contratosSet = new Set<string>();
    for (const row of contratoRows ?? []) {
      if (row.num_contrato) contratosSet.add(row.num_contrato);
    }
    const contratos = Array.from(contratosSet);

    const contratoAtivo = numContratoParam || contratos[0] || null;

    if (!contratoAtivo) {
      return NextResponse.json({
        role,
        contratos: [],
        contratoAtivo: null,
        registros: [],
      });
    }

    // 2. Busca registros analíticos do contrato ativo
    const { data: registros, error: regError } = await supabase
      .from("unimed_staging")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("num_contrato", contratoAtivo)
      .order("id", { ascending: true })
      .limit(1000);

    if (regError) throw regError;

    return NextResponse.json({
      role,
      contratos,
      contratoAtivo,
      registros: registros ?? [],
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
 * DELETE /api/agents/unimed/staging?numContrato=...
 * Exclui integralmente uma carga da tabela de staging (protegido por RBAC `agent:panic`).
 */
export async function DELETE(request: NextRequest) {
  try {
    const ctx = await getActiveOrgContext();
    const { organizationId, role } = ctx;
    // Gravações no staging só pelo servidor (o usuário não grava direto: limite de vidas e estados).
    const stagingDb = createAdminClient();
    assertPermission(role, "agent:panic");

    const numContrato = request.nextUrl.searchParams.get("numContrato")?.trim();
    if (!numContrato) {
      return NextResponse.json(
        { status: "ERRO", mensagem: "Informe o numContrato para exclusão." },
        { status: 400 }
      );
    }

    const { access, runId } = await guardAgentOperation(ctx, {
      moduleSlug: MODULE_SLUGS.COPARTICIPACAO,
      permission: "agent:panic",
      intent: "run",
      runKey: numContrato,
    });

    const { error } = await stagingDb
      .from("unimed_staging")
      .delete()
      .eq("organization_id", organizationId)
      .eq("num_contrato", numContrato);

    if (error) throw error;

    // Estornar a execução dona da carga grátis consome a carga grátis.
    if (runId && access.state === "free_in_progress" && access.freeRunId === runId) {
      await markFreeLoadCompleted(organizationId, MODULE_SLUGS.COPARTICIPACAO, runId);
    }

    await deleteAgentRun(ctx, UNIMED_AGENT_SLUG, numContrato);

    // As vidas da fatura estornada deixam de contar no limite do plano; o espaço liberado
    // readmite linhas "Fora do plano" de outras faturas.
    await releaseLivesOfReference(organizationId, MODULE_SLUGS.COPARTICIPACAO, numContrato);
    await releaseOutOfPlanRowsSafely(organizationId, MODULE_SLUGS.COPARTICIPACAO);

    return NextResponse.json({
      status: "SUCESSO",
      mensagem: `Carga do contrato ${numContrato} excluída com sucesso.`,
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