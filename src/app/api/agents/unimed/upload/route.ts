/**
 * =========================================================================================
 * ARQUIVO: src/app/api/agents/unimed/upload/route.ts
 * CAMADA:  API Route Handler (Ingestão de Planilha Excel)
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Recebe o upload multipart/form-data da fatura Unimed, aciona o motor de Data Quality
 * (`parseUnimedExcel`), previne duplicidade de contrato por organização e persiste os
 * registros válidos em lotes (batch insert) no Supabase.
 * Aplica o limite de vidas do plano: as vidas acima do limite do ciclo (ordem da planilha) entram
 * com status 9 ("Fora do plano") e a resposta traz o resumo `plano` para o aviso da tela.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do endpoint de upload multi-tenant.
 * - [29/11/2026] v1.1.0: Limite de vidas do plano (status 9 e resumo `plano` na resposta).
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { guardAgentOperation, guardErrorResponse } from "@/lib/subscription-guard";
import { MODULE_SLUGS, UNIMED_AGENT_SLUG } from "@/modules/billing/module-access";
import { refreshAgentRunStatus, registerUploadRun } from "@/lib/agent-runs";
import {
  planUploadAllocation,
  recordAdmittedLives,
  releaseLivesOfReference,
  releaseOutOfPlanRows,
} from "@/lib/plan-usage";
import { lifeKey, STATUS_OUT_OF_PLAN } from "@/modules/unimed/plan-limit";
import { parseUnimedExcel } from "@/modules/unimed/parser";

const INSERT_BATCH_SIZE = 200;

/**
 * POST /api/agents/unimed/upload
 * Processa o upload de uma planilha Excel da Unimed e grava na Staging.
 */
export async function POST(request: NextRequest) {
  try {
    const ctx = await getActiveOrgContext();
    await guardAgentOperation(ctx, {
      moduleSlug: MODULE_SLUGS.COPARTICIPACAO,
      permission: "agent:execute",
      intent: "upload",
    });
    const { user, organizationId } = ctx;
    // Gravações no staging só pelo servidor (o usuário não grava direto: limite de vidas e estados).
    const stagingDb = createAdminClient();

    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { status: "ERRO", mensagem: "Nenhum arquivo Excel foi enviado." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const report = parseUnimedExcel(arrayBuffer);

    if (!report.numContratoDetectado || report.registros.length === 0) {
      return NextResponse.json(
        {
          status: "AVISO",
          mensagem:
            "Nenhum registro válido encontrado após o saneamento da planilha.",
          report: {
            totalLinhasLidas: report.totalLinhasLidas,
            linhasValidas: 0,
            linhasRejeitadas: report.linhasRejeitadas,
            rejeicoes: report.rejeicoes.slice(0, 50),
          },
        },
        { status: 422 }
      );
    }

    // 1. Trava de duplicidade por organização e número de contrato
    const { count: existingCount, error: checkError } = await stagingDb
      .from("unimed_staging")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .eq("num_contrato", report.numContratoDetectado);

    if (checkError) throw checkError;

    if (existingCount && existingCount > 0) {
      return NextResponse.json(
        {
          status: "DUPLICADO",
          mensagem: `A fatura/contrato '${report.numContratoDetectado}' já foi importada anteriormente (${existingCount} registros).`,
        },
        { status: 409 }
      );
    }

    // 2. Limite de vidas do plano. Linhas "Fora do plano" de faturas anteriores têm prioridade
    //    (ordem de importação), por isso são readmitidas antes de alocar esta fatura.
    const moduleSlug = MODULE_SLUGS.COPARTICIPACAO;
    const numContrato = report.numContratoDetectado;
    await releaseOutOfPlanRows(organizationId, moduleSlug);
    const planned = await planUploadAllocation(organizationId, moduleSlug, report.registros);
    const outOfPlan = new Set(planned?.allocation.outOfPlanIndexes ?? []);
    const limitText = planned?.policy.limit ?? null;

    // 3. Inserção em lotes no Supabase (1 = Pendente de Auditoria; 9 = Fora do plano)
    const rowsToInsert = report.registros.map((row, index) => ({
      organization_id: organizationId,
      uploaded_by: user.id,
      ...row,
      status_integracao: outOfPlan.has(index) ? STATUS_OUT_OF_PLAN : 1,
      motivo_erro: outOfPlan.has(index)
        ? `Fora do plano: limite de ${limitText} vidas do ciclo atingido.`
        : null,
    }));

    try {
      for (let i = 0; i < rowsToInsert.length; i += INSERT_BATCH_SIZE) {
        const batch = rowsToInsert.slice(i, i + INSERT_BATCH_SIZE);
        const { error: insertError } = await stagingDb.from("unimed_staging").insert(batch);
        if (insertError) throw insertError;
      }

      if (planned) {
        const admittedLives = planned.allocation.admittedIndexes.map((index) =>
          lifeKey(report.registros[index])
        );
        await recordAdmittedLives(
          organizationId,
          moduleSlug,
          planned.policy.cycleKey,
          numContrato,
          admittedLives
        );
      }
    } catch (error) {
      // Desfaz a carga parcial para não deixar linhas sem contagem de vidas (e vice-versa).
      await stagingDb
        .from("unimed_staging")
        .delete()
        .eq("organization_id", organizationId)
        .eq("num_contrato", numContrato);
      await releaseLivesOfReference(organizationId, moduleSlug, numContrato).catch(() => undefined);
      throw error;
    }

    await registerUploadRun(ctx, {
      agentSlug: UNIMED_AGENT_SLUG,
      referenceKey: numContrato,
      totalRows: report.linhasValidas,
      totalAmount: report.valorTotalValido,
      metadata: {
        arquivo: file.name,
        tamanhoBytes: file.size,
        totalLinhasLidas: report.totalLinhasLidas,
        linhasRejeitadas: report.linhasRejeitadas,
      },
    });
    await refreshAgentRunStatus(ctx, UNIMED_AGENT_SLUG, numContrato);

    const plano = planned
      ? {
          origem: planned.policy.source,
          limite: planned.policy.limit,
          vidasUsadasNoCiclo: planned.allocation.usedAfter,
          vidasNovasAdmitidas: planned.allocation.newLives.length,
          vidasJaContadas: planned.allocation.reusedLives.length,
          vidasForaDoPlano: planned.allocation.outOfPlanLives.length,
          linhasForaDoPlano: planned.allocation.outOfPlanIndexes.length,
        }
      : null;

    return NextResponse.json({
      status: "SUCESSO",
      numContrato: report.numContratoDetectado,
      totalLinhasLidas: report.totalLinhasLidas,
      linhasInseridas: report.linhasValidas,
      linhasRejeitadas: report.linhasRejeitadas,
      valorTotalValido: report.valorTotalValido,
      rejeicoes: report.rejeicoes.slice(0, 100),
      plano,
    });
  } catch (error: unknown) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    let message = "Erro interno no upload.";

    if (error instanceof Error) {
      message = error.message;
    } else if (typeof error === "object" && error !== null && "message" in error) {
      const pgErr = error as { message?: string; details?: string; hint?: string; code?: string };
      message = [pgErr.code, pgErr.message, pgErr.details, pgErr.hint]
        .filter(Boolean)
        .join(" | ");
    }

    console.error("[GenteSync][UnimedUpload] Falha no upload:", error);
    return NextResponse.json(
      { status: "ERRO", mensagem: message },
      { status: 500 }
    );
  }
}