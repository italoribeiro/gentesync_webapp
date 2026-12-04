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
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Migração do UnimedEnrichmentService.java para arquitetura chunked.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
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
  chunkSize: z.number().int().min(1).max(30).default(15),
});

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

    // 1. Busca o próximo lote de registros pendentes (Status 1)
    const { data: pendentes, error: fetchError } = await stagingDb
      .from("unimed_staging")
      .select("id, funcional_titular, nome_usou, nome_titular")
      .eq("organization_id", organizationId)
      .eq("batch_id", body.loteId)
      .eq("status_integracao", 1)
      .order("id", { ascending: true })
      .limit(body.chunkSize);

    if (fetchError) throw fetchError;

    if (!pendentes || pendentes.length === 0) {
      return NextResponse.json({
        status: "CONCLUIDO",
        processados: 0,
        validos: 0,
        alertas: 0,
        erros: 0,
        restantes: 0,
      });
    }

    let validos = 0;
    let alertas = 0;
    let erros = 0;

    // 2. Processamento paralelo controlado do lote atual
    const updates = await Promise.all(
      pendentes.map(async (linha) => {
        const chapaBusca = linha.funcional_titular?.trim();

        if (!chapaBusca) {
          erros++;
          return {
            id: linha.id,
            status_integracao: 4,
            motivo_erro: "Matrícula (Chapa) ausente na planilha da Unimed.",
          };
        }

        const nomeBusca =
          linha.nome_usou && linha.nome_usou.trim().length > 0
            ? linha.nome_usou.trim()
            : linha.nome_titular?.trim() || "";

        try {
          const resultados = await consultarBeneficiarioRm(
            rmConfig,
            chapaBusca,
            nomeBusca
          );

          if (!resultados || resultados.length === 0) {
            erros++;
            return {
              id: linha.id,
              status_integracao: 4,
              motivo_erro: `Beneficiário não localizado no RM (Chapa: ${chapaBusca} | Nome: ${nomeBusca}).`,
            };
          }

          const rm = resultados[0];
          const nroDepend =
            rm.NRODEPEND !== undefined && rm.NRODEPEND !== null
              ? String(rm.NRODEPEND).trim()
              : "0";
          const codSituacao = rm.CODSITUACAO ? String(rm.CODSITUACAO).trim() : "";

          const eventoResolvido =
            nroDepend === "0"
              ? rmConfig.evtSaudeTitular?.trim() || null
              : rmConfig.evtSaudeDependente?.trim() || null;

          const isDemitido = codSituacao.toUpperCase() === "D";

          if (isDemitido) {
            alertas++;
          } else {
            validos++;
          }

          return {
            id: linha.id,
            erp_cod_empresa:
              rm.CODCOLIGADA !== undefined ? String(rm.CODCOLIGADA).trim() : "",
            erp_matricula: rm.CHAPA ? String(rm.CHAPA).trim() : "",
            erp_nro_depend: nroDepend,
            erp_situac_fun: codSituacao,
            erp_evento: eventoResolvido,
            status_integracao: isDemitido ? 3 : 2,
            motivo_erro: isDemitido
              ? "Atenção: Colaborador com situação [D - Demitido] no RM."
              : null,
          };
        } catch (err) {
          erros++;
          const msg = err instanceof Error ? err.message : String(err);
          return {
            id: linha.id,
            status_integracao: 4,
            motivo_erro: `Falha de comunicação com TOTVS RM: ${msg}`,
          };
        }
      })
    );

    // 3. Persistência individual dos resultados do lote
    await Promise.all(
      updates.map(({ id, ...fields }) =>
        stagingDb
          .from("unimed_staging")
          .update(fields)
          .eq("id", id)
          .eq("organization_id", organizationId)
      )
    );

    // 4. Conta quantos registros ainda restam no Status 1
    const { count: restantes } = await stagingDb
      .from("unimed_staging")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId)
      .eq("batch_id", body.loteId)
      .eq("status_integracao", 1);

    await refreshAgentRunStatus(ctx, UNIMED_AGENT_SLUG, body.loteId);

    return NextResponse.json({
      status: restantes && restantes > 0 ? "EM_ANDAMENTO" : "CONCLUIDO",
      processados: pendentes.length,
      validos,
      alertas,
      erros,
      restantes: restantes ?? 0,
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