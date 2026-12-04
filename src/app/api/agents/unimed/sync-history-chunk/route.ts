/**
 * =========================================================================================
 * ARQUIVO: src/app/api/agents/unimed/sync-history-chunk/route.ts
 * CAMADA:  API Route Handler (Sincronização Histórico de Saúde - Map-Reduce)
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Consolida registros elegíveis (Status 2 ou 6) via Map-Reduce e envia um lote de grupos
 * ao DataServer `FopHstAssistenciaSaudeData`. Aciona o Disjuntor imediatamente em caso de
 * período/folha fechada no RM.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Migração do UnimedHealthHistorySyncService.java para chunked API.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { folhaEventsOf, missingFolhaEvents, missingFolhaEventsMessage } from "@/modules/unimed/folha-events";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllStagingRows } from "@/lib/unimed-staging";
import type { UnimedStagingRecord } from "@/modules/unimed/map-reduce";
import { guardAgentOperation, guardErrorResponse } from "@/lib/subscription-guard";
import { MODULE_SLUGS, UNIMED_AGENT_SLUG } from "@/modules/billing/module-access";
import { refreshAgentRunStatus } from "@/lib/agent-runs";
import { loadOrganizationRmConfig } from "@/lib/rm/client";
import { enviarHistoricoSaudeRm } from "@/lib/rm/health-history";
import { consolidarParaHistoricoSaude } from "@/modules/unimed/map-reduce";

const syncHistorySchema = z.object({
  /** Id do lote (cada importação é um lote; o contrato se repete todo mês). */
  loteId: z.string().uuid(),
  anoComp: z.number().int(),
  mesComp: z.number().int().min(1).max(12),
  nroPeriodo: z.number().int().min(1),
  tipoValor: z.number().int().default(0),
  dtPagto: z.string().min(8),
  // Eventos não vêm mais do navegador: sempre os da Conexão RM (o zod descarta campos extras).
  reprocessarErros: z.boolean().default(false),
  chunkSize: z.number().int().min(1).max(20).default(10),
});

/**
 * POST /api/agents/unimed/sync-history-chunk
 * Sincroniza um lote de grupos consolidados no Histórico de Saúde do RM.
 */
export async function POST(request: NextRequest) {
  try {
    const body = syncHistorySchema.parse(await request.json());
    const ctx = await getActiveOrgContext();
    await guardAgentOperation(ctx, {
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
    const faltando = missingFolhaEvents(folhaEventsOf(rmConfig), "saude");
    if (faltando.length > 0) {
      return NextResponse.json({ status: "ERRO", mensagem: missingFolhaEventsMessage(faltando) }, { status: 422 });
    }

    const statusAlvo = body.reprocessarErros ? [2, 6] : [2];

    // 1. Carrega todos os registros elegíveis para garantir Map-Reduce íntegro por PK
    // Fatura inteira (paginada): a consolidação por pessoa precisa de todas as linhas elegíveis.
    const elegiveis = await fetchAllStagingRows<UnimedStagingRecord>(stagingDb, {
      organizationId,
      batchId: body.loteId,
      columns: "id, erp_cod_empresa, erp_matricula, erp_nro_depend, erp_evento, coparticipacao_valor",
      statuses: statusAlvo,
    });

    if (!elegiveis || elegiveis.length === 0) {
      return NextResponse.json({
        status: "CONCLUIDO",
        gruposProcessados: 0,
        linhasSincronizadas: 0,
        linhasComErro: 0,
        disjuntorAcionado: false,
        gruposRestantes: 0,
      });
    }

    // 2. Consolidação Map-Reduce e recorte do lote atual
    const todosGrupos = consolidarParaHistoricoSaude(elegiveis, body, rmConfig);
    const loteAtual = todosGrupos.slice(0, body.chunkSize);

    let linhasSincronizadas = 0;
    let linhasComErro = 0;
    let disjuntorAcionado = false;
    let motivoDisjuntor = "";

    // 3. Envio sequencial/controlado do lote para respeitar o Disjuntor imediatamente
    for (const grupo of loteAtual) {
      if (disjuntorAcionado) {
        await stagingDb
          .from("unimed_staging")
          .update({
            status_integracao: 6,
            motivo_erro: `Abortado pelo Disjuntor: ${motivoDisjuntor}`,
          })
          .in("id", grupo.stagingIds)
          .eq("organization_id", organizationId);

        linhasComErro += grupo.stagingIds.length;
        continue;
      }

      const resultado = await enviarHistoricoSaudeRm(rmConfig, grupo.payload);

      if (resultado.sucesso || resultado.duplicado) {
        await stagingDb
          .from("unimed_staging")
          .update({
            status_integracao: 5,
            motivo_erro: resultado.duplicado
              ? "Sincronizado (Já existia no RM)."
              : null,
          })
          .in("id", grupo.stagingIds)
          .eq("organization_id", organizationId);

        linhasSincronizadas += grupo.stagingIds.length;
      } else if (resultado.erroPeriodo) {
        disjuntorAcionado = true;
        motivoDisjuntor =
          resultado.mensagemErro || "Folha fechada ou período inválido no RM.";

        await stagingDb
          .from("unimed_staging")
          .update({
            status_integracao: 6,
            motivo_erro: motivoDisjuntor,
          })
          .in("id", grupo.stagingIds)
          .eq("organization_id", organizationId);

        linhasComErro += grupo.stagingIds.length;
      } else {
        await stagingDb
          .from("unimed_staging")
          .update({
            status_integracao: 6,
            motivo_erro: resultado.mensagemErro || "Erro ao integrar Histórico.",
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
      error instanceof Error ? error.message : "Erro ao sincronizar histórico.";
    return NextResponse.json(
      { status: "ERRO", mensagem: message },
      { status: 500 }
    );
  }
}