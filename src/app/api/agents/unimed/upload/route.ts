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
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do endpoint de upload multi-tenant.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { guardAgentOperation, guardErrorResponse } from "@/lib/subscription-guard";
import { MODULE_SLUGS, UNIMED_AGENT_SLUG } from "@/modules/billing/module-access";
import { registerUploadRun } from "@/lib/agent-runs";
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
    const { supabase, user, organizationId } = ctx;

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
    const { count: existingCount, error: checkError } = await supabase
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

    // 2. Inserção em lotes no Supabase (Status 1 = Pendente de Auditoria)
    const rowsToInsert = report.registros.map((row) => ({
      organization_id: organizationId,
      uploaded_by: user.id,
      status_integracao: 1,
      ...row,
    }));

    for (let i = 0; i < rowsToInsert.length; i += INSERT_BATCH_SIZE) {
      const batch = rowsToInsert.slice(i, i + INSERT_BATCH_SIZE);
      const { error: insertError } = await supabase
        .from("unimed_staging")
        .insert(batch);

      if (insertError) throw insertError;
    }

    await registerUploadRun(ctx, {
      agentSlug: UNIMED_AGENT_SLUG,
      referenceKey: report.numContratoDetectado,
      totalRows: report.linhasValidas,
      totalAmount: report.valorTotalValido,
      metadata: {
        arquivo: file.name,
        tamanhoBytes: file.size,
        totalLinhasLidas: report.totalLinhasLidas,
        linhasRejeitadas: report.linhasRejeitadas,
      },
    });

    return NextResponse.json({
      status: "SUCESSO",
      numContrato: report.numContratoDetectado,
      totalLinhasLidas: report.totalLinhasLidas,
      linhasInseridas: report.linhasValidas,
      linhasRejeitadas: report.linhasRejeitadas,
      valorTotalValido: report.valorTotalValido,
      rejeicoes: report.rejeicoes.slice(0, 100),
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