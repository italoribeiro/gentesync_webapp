/**
 * =========================================================================================
 * ARQUIVO: src/app/api/agents/unimed/revert-envelope/route.ts
 * CAMADA:  API Route Handler (Reversão Transacional / Botão de Pânico)
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Reverte lançamentos já enviados ao Envelope de Pagamento (Status 7) utilizando a chave
 * primária composta salva em `recibo_rm`. Em caso de sucesso no DELETE do RM, regride o
 * registro para Status 5 (Histórico OK) e limpa o recibo.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Migração do método reverterLoteEnvelope() para chunked API.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllStagingRows } from "@/lib/unimed-staging";
import { guardAgentOperation, guardErrorResponse } from "@/lib/subscription-guard";
import { MODULE_SLUGS, UNIMED_AGENT_SLUG } from "@/modules/billing/module-access";
import { refreshAgentRunStatus } from "@/lib/agent-runs";
import { loadOrganizationRmConfig } from "@/lib/rm/client";
import { deletarMovimentoEnvelopeRm } from "@/lib/rm/pay-envelope";

const revertSchema = z.object({
  /** Id do lote (cada importação é um lote; o contrato se repete todo mês). */
  loteId: z.string().uuid(),
  chunkSize: z.number().int().min(1).max(20).default(10),
});

/**
 * POST /api/agents/unimed/revert-envelope
 * Reverte um lote de recibos do Envelope de Pagamento no TOTVS RM.
 */
export async function POST(request: NextRequest) {
  try {
    const body = revertSchema.parse(await request.json());
    const ctx = await getActiveOrgContext();
    await guardAgentOperation(ctx, {
      moduleSlug: MODULE_SLUGS.COPARTICIPACAO,
      permission: "agent:panic",
      intent: "run",
      runKey: body.loteId,
      writesToRm: true,
    });
    const { supabase, organizationId } = ctx;
    // Gravações no staging só pelo servidor (o usuário não grava direto: limite de vidas e estados).
    const stagingDb = createAdminClient();
    const rmConfig = await loadOrganizationRmConfig(supabase, organizationId);

    // Fatura inteira (paginada): com mais de 1.000 linhas a reversão parava antes do fim.
    const sincronizados = await fetchAllStagingRows<{ id: number; recibo_rm: string | null }>(stagingDb, {
      organizationId,
      batchId: body.loteId,
      columns: "id, recibo_rm",
      statuses: [7],
      withReceipt: true,
    });

    if (!sincronizados || sincronizados.length === 0) {
      return NextResponse.json({
        status: "CONCLUIDO",
        revertidos: 0,
        falhas: 0,
        recibosRestantes: 0,
      });
    }

    // Agrupa IDs de staging por recibo_rm único
    const mapaPorRecibo = new Map<string, number[]>();
    for (const row of sincronizados) {
      if (!row.recibo_rm) continue;
      const lista = mapaPorRecibo.get(row.recibo_rm) ?? [];
      lista.push(row.id);
      mapaPorRecibo.set(row.recibo_rm, lista);
    }

    const todosRecibos = Array.from(mapaPorRecibo.entries());
    const loteAtual = todosRecibos.slice(0, body.chunkSize);

    let revertidos = 0;
    let falhas = 0;

    for (const [reciboRm, stagingIds] of loteAtual) {
      const delResult = await deletarMovimentoEnvelopeRm(rmConfig, reciboRm);

      if (delResult.sucesso) {
        await stagingDb
          .from("unimed_staging")
          .update({
            status_integracao: 5,
            recibo_rm: null,
            motivo_erro: `Revertido do envelope em ${new Date().toISOString()}`,
          })
          .in("id", stagingIds)
          .eq("organization_id", organizationId);

        revertidos += stagingIds.length;
      } else {
        await stagingDb
          .from("unimed_staging")
          .update({
            motivo_erro: `Falha ao reverter no RM: ${delResult.mensagemErro}`,
          })
          .in("id", stagingIds)
          .eq("organization_id", organizationId);

        falhas += stagingIds.length;
      }
    }

    const recibosRestantes = Math.max(0, todosRecibos.length - loteAtual.length);

    await refreshAgentRunStatus(ctx, UNIMED_AGENT_SLUG, body.loteId);

    return NextResponse.json({
      status: recibosRestantes > 0 ? "EM_ANDAMENTO" : "CONCLUIDO",
      revertidos,
      falhas,
      recibosRestantes,
    });
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    const message =
      error instanceof Error ? error.message : "Erro ao reverter envelope.";
    return NextResponse.json(
      { status: "ERRO", mensagem: message },
      { status: 500 }
    );
  }
}