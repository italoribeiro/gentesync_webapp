/**
 * =========================================================================================
 * ARQUIVO: src/app/api/agents/unimed/sync-envelope-chunk/route.ts
 * CAMADA:  API Route Handler (Sincronização Envelope de Pagamento / PFMOVTEMP)
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Lê registros com Status 5 (Histórico OK), consolida via Map-Reduce por Coligada+Chapa+Evento
 * e envia ao DataServer `FopLancExternoData` utilizando Upsert Silencioso. Salva a chave
 * primária composta na coluna `recibo_rm` para permitir reversão transacional.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Migração do UnimedPayEnvelopeSyncService.java para chunked API.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { folhaEventsOf, missingFolhaEvents, missingFolhaEventsMessage } from "@/modules/unimed/folha-events";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllStagingRows } from "@/lib/unimed-staging";
import type { UnimedStagingRecord } from "@/modules/unimed/map-reduce";
import {
  finalizeFreeLoadIfDone,
  guardAgentOperation,
  guardErrorResponse,
} from "@/lib/subscription-guard";
import { MODULE_SLUGS, UNIMED_AGENT_SLUG } from "@/modules/billing/module-access";
import { refreshAgentRunStatus } from "@/lib/agent-runs";
import { loadOrganizationRmConfig } from "@/lib/rm/client";
import { enviarMovimentoEnvelopeRm } from "@/lib/rm/pay-envelope";
import { consolidarParaEnvelope } from "@/modules/unimed/map-reduce";

const syncEnvelopeSchema = z.object({
  /** Id do lote (cada importação é um lote; o contrato se repete todo mês). */
  loteId: z.string().uuid(),
  anoComp: z.number().int(),
  mesComp: z.number().int().min(1).max(12),
  dataInclusao: z.string().min(8),
  // Eventos não vêm mais do navegador: sempre os da Conexão RM (o zod descarta campos extras).
  reprocessarErros: z.boolean().default(false),
  chunkSize: z.number().int().min(1).max(20).default(10),
});

/**
 * POST /api/agents/unimed/sync-envelope-chunk
 * Sincroniza um lote de grupos consolidados no Envelope de Pagamento do RM.
 */
export async function POST(request: NextRequest) {
  try {
    const body = syncEnvelopeSchema.parse(await request.json());
    const ctx = await getActiveOrgContext();
    const { runId } = await guardAgentOperation(ctx, {
      moduleSlug: MODULE_SLUGS.COPARTICIPACAO,
      permission: "agent:execute",
      intent: "run",
      runKey: body.loteId,
      writesToRm: true,
    });
    const { supabase, organizationId } = ctx;
    // Gravações no staging só pelo servidor (o usuário não grava direto: limite de vidas e estados).
    const stagingDb = createAdminClient();
    const rmConfig = await loadOrganizationRmConfig(supabase, organizationId);
    // Eventos só da Conexão RM (Eventos da Folha); sem eles a etapa é recusada.
    const faltando = missingFolhaEvents(folhaEventsOf(rmConfig), "envelope");
    if (faltando.length > 0) {
      return NextResponse.json({ status: "ERRO", mensagem: missingFolhaEventsMessage(faltando) }, { status: 422 });
    }

    const statusAlvo = body.reprocessarErros ? [5, 8] : [5];

    // Fatura inteira (paginada): a consolidação por pessoa precisa de todas as linhas elegíveis.
    const elegiveis = await fetchAllStagingRows<UnimedStagingRecord>(stagingDb, {
      organizationId,
      batchId: body.loteId,
      columns: "id, erp_cod_empresa, erp_matricula, erp_nro_depend, erp_evento, coparticipacao_valor",
      statuses: statusAlvo,
    });

    if (!elegiveis || elegiveis.length === 0) {
      if (runId) {
        await finalizeFreeLoadIfDone(ctx, MODULE_SLUGS.COPARTICIPACAO, runId, body.loteId);
      }
      return NextResponse.json({
        status: "CONCLUIDO",
        gruposProcessados: 0,
        linhasSincronizadas: 0,
        linhasComErro: 0,
        disjuntorAcionado: false,
        gruposRestantes: 0,
      });
    }

    const todosGrupos = consolidarParaEnvelope(elegiveis, body, rmConfig);
    const loteAtual = todosGrupos.slice(0, body.chunkSize);

    let linhasSincronizadas = 0;
    let linhasComErro = 0;
    let disjuntorAcionado = false;
    let motivoDisjuntor = "";

    for (const grupo of loteAtual) {
      if (disjuntorAcionado) {
        await stagingDb
          .from("unimed_staging")
          .update({
            status_integracao: 8,
            motivo_erro: `Abortado pelo Disjuntor: ${motivoDisjuntor}`,
          })
          .in("id", grupo.stagingIds)
          .eq("organization_id", organizationId);

        linhasComErro += grupo.stagingIds.length;
        continue;
      }

      const resultado = await enviarMovimentoEnvelopeRm(rmConfig, grupo.payload);

      if (resultado.sucesso) {
        await stagingDb
          .from("unimed_staging")
          .update({
            status_integracao: 7,
            recibo_rm: resultado.idRm,
            motivo_erro: resultado.duplicado
              ? "Atualizado no envelope RM via Upsert."
              : "Inserido no envelope RM.",
          })
          .in("id", grupo.stagingIds)
          .eq("organization_id", organizationId);

        linhasSincronizadas += grupo.stagingIds.length;
      } else if (resultado.erroPeriodo) {
        disjuntorAcionado = true;
        motivoDisjuntor =
          resultado.mensagemErro || "Falha crítica de período na folha RM.";

        await stagingDb
          .from("unimed_staging")
          .update({
            status_integracao: 8,
            motivo_erro: motivoDisjuntor,
          })
          .in("id", grupo.stagingIds)
          .eq("organization_id", organizationId);

        linhasComErro += grupo.stagingIds.length;
      } else {
        await stagingDb
          .from("unimed_staging")
          .update({
            status_integracao: 8,
            motivo_erro: resultado.mensagemErro || "Erro ao lançar no envelope.",
          })
          .in("id", grupo.stagingIds)
          .eq("organization_id", organizationId);

        linhasComErro += grupo.stagingIds.length;
      }
    }

    const gruposRestantes = disjuntorAcionado
      ? 0
      : Math.max(0, todosGrupos.length - loteAtual.length);

    await refreshAgentRunStatus(ctx, UNIMED_AGENT_SLUG, body.loteId);

    if (runId && !disjuntorAcionado && gruposRestantes === 0) {
      await finalizeFreeLoadIfDone(ctx, MODULE_SLUGS.COPARTICIPACAO, runId, body.loteId);
    }

    return NextResponse.json({
      status: disjuntorAcionado
        ? "ABORTADO_POR_DISJUNTOR"
        : gruposRestantes > 0
          ? "EM_ANDAMENTO"
          : "CONCLUIDO",
      gruposProcessados: loteAtual.length,
      linhasSincronizadas,
      linhasComErro,
      disjuntorAcionado,
      motivoDisjuntor: disjuntorAcionado ? motivoDisjuntor : null,
      gruposRestantes,
    });
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    const message =
      error instanceof Error ? error.message : "Erro ao sincronizar envelope.";
    return NextResponse.json(
      { status: "ERRO", mensagem: message },
      { status: 500 }
    );
  }
}