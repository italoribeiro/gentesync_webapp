/**
 * =========================================================================================
 * ARQUIVO: src/app/api/agents/unimed/audit-chunk/route.ts
 * CAMADA:  API Route Handler (Auditoria / Enriquecimento em Lotes)
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Processa um lote (chunk) de registros com Status 1 na `unimed_staging`, consultando o
 * TOTVS RM via TBCONSULTASQL para enriquecer Coligada, Chapa, Dependente, Situação e Evento.
 * Retorna `restantes` para que o front-end controle o loop e a barra de progresso.
 * Desde 03/12/2026 consulta o RM uma vez por PESSOA (chapa + nome, `groupAuditLookups`) e aplica a
 * resposta a todas as linhas dela: no lote do SEBRAE, 278 consultas em vez de 3.413. Cada rodada
 * trata `chunkSize` pessoas (padrão 30), com no máximo 6 consultas simultâneas ao RM; grava uma
 * atualização por pessoa (com erro conferido) e só recalcula o status do lote no fim.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Migração do UnimedEnrichmentService.java para arquitetura chunked.
 * - [03/12/2026] v2.0.0: Uma consulta ao RM por pessoa (antes uma por linha), concorrência limitada,
 *   atualização agrupada com erro conferido, status do lote só no fim. Lote (`loteId`) e eventos da
 *   Conexão RM.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchAllStagingRows } from "@/lib/unimed-staging";
import { mapWithConcurrency } from "@/lib/async-pool";
import { groupAuditLookups, type AuditLookupGroup, type AuditRowLike } from "@/modules/unimed/audit-groups";
import { folhaEventsOf, missingFolhaEvents, missingFolhaEventsMessage } from "@/modules/unimed/folha-events";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { guardAgentOperation, guardErrorResponse } from "@/lib/subscription-guard";
import { MODULE_SLUGS, UNIMED_AGENT_SLUG } from "@/modules/billing/module-access";
import { refreshAgentRunStatus } from "@/lib/agent-runs";
import { loadOrganizationRmConfig } from "@/lib/rm/client";
import { consultarBeneficiarioRm } from "@/lib/rm/lookup";

const auditChunkSchema = z.object({
  /** Id do lote (cada importação é um lote; o contrato se repete todo mês). */
  loteId: z.string().uuid(),
  // Eventos não vêm mais do navegador: sempre os da Conexão RM.
  /** Pessoas (chapa + nome) por rodada; cada uma pode ter várias linhas na fatura. */
  chunkSize: z.number().int().min(1).max(60).default(30),
});

const RM_CONCURRENCY = 6;
const DB_CONCURRENCY = 8;
const UPDATE_BATCH = 300;

type AuditFields = {
  status_integracao: number;
  motivo_erro: string | null;
  erp_cod_empresa?: string;
  erp_matricula?: string;
  erp_nro_depend?: string;
  erp_situac_fun?: string;
  erp_evento?: string | null;
};

/**
 * Consulta uma pessoa no RM e devolve os campos que valem para todas as linhas dela.
 */
async function auditarPessoa(
  rmConfig: Awaited<ReturnType<typeof loadOrganizationRmConfig>>,
  grupo: AuditLookupGroup
): Promise<AuditFields> {
  if (!grupo.chapa) {
    return { status_integracao: 4, motivo_erro: "Matrícula (Chapa) ausente na planilha da Unimed." };
  }

  try {
    const resultados = await consultarBeneficiarioRm(rmConfig, grupo.chapa, grupo.nome);
    if (!resultados || resultados.length === 0) {
      return {
        status_integracao: 4,
        motivo_erro: `Beneficiário não localizado no RM (Chapa: ${grupo.chapa} | Nome: ${grupo.nome}).`,
      };
    }

    const rm = resultados[0];
    const nroDepend = rm.NRODEPEND !== undefined && rm.NRODEPEND !== null ? String(rm.NRODEPEND).trim() : "0";
    const codSituacao = rm.CODSITUACAO ? String(rm.CODSITUACAO).trim() : "";
    const isDemitido = codSituacao.toUpperCase() === "D";

    return {
      erp_cod_empresa: rm.CODCOLIGADA !== undefined ? String(rm.CODCOLIGADA).trim() : "",
      erp_matricula: rm.CHAPA ? String(rm.CHAPA).trim() : "",
      erp_nro_depend: nroDepend,
      erp_situac_fun: codSituacao,
      erp_evento: nroDepend === "0" ? rmConfig.evtSaudeTitular?.trim() || null : rmConfig.evtSaudeDependente?.trim() || null,
      status_integracao: isDemitido ? 3 : 2,
      motivo_erro: isDemitido ? "Atenção: Colaborador com situação [D - Demitido] no RM." : null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { status_integracao: 4, motivo_erro: `Falha de comunicação com TOTVS RM: ${msg}` };
  }
}

/**
 * POST /api/agents/unimed/audit-chunk
 * Audita um lote de registros pendentes (Status 1) contra o TOTVS RM.
 */
export async function POST(request: NextRequest) {
  try {
    const body = auditChunkSchema.parse(await request.json());
    const ctx = await getActiveOrgContext();
    await guardAgentOperation(ctx, {
      moduleSlug: MODULE_SLUGS.COPARTICIPACAO,
      permission: "agent:execute",
      intent: "run",
      runKey: body.loteId,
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

    // 1. Linhas pendentes (status 1) do lote, agrupadas por pessoa: o RM é consultado uma vez por
    //    chapa + nome e a resposta vale para todas as linhas dela (antes era uma consulta por linha).
    const pendentes = await fetchAllStagingRows<AuditRowLike>(stagingDb, {
      organizationId,
      batchId: body.loteId,
      columns: "id, funcional_titular, nome_usou, nome_titular",
      statuses: [1],
    });

    if (pendentes.length === 0) {
      await refreshAgentRunStatus(ctx, UNIMED_AGENT_SLUG, body.loteId);
      return NextResponse.json({ status: "CONCLUIDO", processados: 0, pessoas: 0, validos: 0, alertas: 0, erros: 0, restantes: 0 });
    }

    const grupos = groupAuditLookups(pendentes).slice(0, body.chunkSize);

    // 2. Consultas ao RM com concorrência limitada (não sobrecarregar o servidor TOTVS do cliente).
    const resultados = await mapWithConcurrency(grupos, RM_CONCURRENCY, async (grupo) => ({
      grupo,
      fields: await auditarPessoa(rmConfig, grupo),
    }));

    // 3. Uma atualização por pessoa (todas as linhas dela recebem o mesmo resultado), com erro conferido.
    let validos = 0;
    let alertas = 0;
    let erros = 0;
    let processados = 0;

    await mapWithConcurrency(resultados, DB_CONCURRENCY, async ({ grupo, fields }) => {
      for (let i = 0; i < grupo.ids.length; i += UPDATE_BATCH) {
        const { error } = await stagingDb
          .from("unimed_staging")
          .update(fields)
          .eq("organization_id", organizationId)
          .eq("batch_id", body.loteId)
          .eq("status_integracao", 1)
          .in("id", grupo.ids.slice(i, i + UPDATE_BATCH));
        if (error) throw error;
      }
      const linhas = grupo.ids.length;
      processados += linhas;
      if (fields.status_integracao === 2) validos += linhas;
      else if (fields.status_integracao === 3) alertas += linhas;
      else erros += linhas;
    });

    const restantes = Math.max(0, pendentes.length - processados);

    // O status do lote (contagens por status) é recalculado só no fim, e não a cada rodada.
    if (restantes === 0) await refreshAgentRunStatus(ctx, UNIMED_AGENT_SLUG, body.loteId);

    return NextResponse.json({
      status: restantes > 0 ? "EM_ANDAMENTO" : "CONCLUIDO",
      processados,
      pessoas: grupos.length,
      validos,
      alertas,
      erros,
      restantes,
    });
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    const message = error instanceof Error ? error.message : "Erro na auditoria.";
    return NextResponse.json(
      { status: "ERRO", mensagem: message },
      { status: 500 }
    );
  }
}