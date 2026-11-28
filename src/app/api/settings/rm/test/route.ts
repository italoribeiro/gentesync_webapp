/**
 * =========================================================================================
 * ARQUIVO: src/app/api/settings/rm/test/route.ts
 * CAMADA:  API Route Handler (Teste de Conectividade TOTVS RM)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Executa um ping autenticado real (Basic Auth) contra a API de Consulta SQL do TOTVS RM
 * informada no Wizard, medindo latência em ms e validando credenciais/firewall antes de
 * liberar o uso dos agentes.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do endpoint POST /api/settings/rm/test.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { guardErrorResponse } from "@/lib/subscription-guard";
import { assertPermission } from "@/lib/rbac";
import { decryptSecret } from "@/lib/crypto";
import {
  executeRmFetch,
  normalizeBaseUrl,
  RmConnectionConfig,
} from "@/lib/rm/client";

const testConnectionSchema = z.object({
  hostUrl: z.string().url("URL do servidor RM inválida."),
  authUser: z.string().min(1, "Usuário RM obrigatório."),
  authPass: z.string().optional(),
  rotaConsultaSql: z
    .string()
    .default("/api/framework/v1/consultaSQLServer/RealizaConsulta/"),
  codSentencaLookup: z.string().default("IR_ASU_003"),
  codColigadaLookup: z.coerce.number().int().default(1),
  codSistemaLookup: z.string().default("G"),
});

/**
 * POST /api/settings/rm/test
 * Realiza teste real de autenticação e rede contra o servidor TOTVS RM.
 */
export async function POST(request: NextRequest) {
  const startedAt = Date.now();

  try {
    const { supabase, organizationId, role } = await getActiveOrgContext();
    assertPermission(role, "rm:configure");

    const body = testConnectionSchema.parse(await request.json());

    let plainPass = body.authPass?.trim() || "";

    // Se a senha não foi digitada no formulário, recupera a senha já salva no banco
    if (!plainPass) {
      const { data: saved } = await supabase
        .from("rm_connections")
        .select("encrypted_auth_pass")
        .eq("organization_id", organizationId)
        .maybeSingle();

      if (saved?.encrypted_auth_pass) {
        plainPass = decryptSecret(saved.encrypted_auth_pass);
      }
    }

    if (!plainPass) {
      return NextResponse.json(
        {
          status: "ERRO",
          mensagem: "Informe a senha do TOTVS RM para testar a conexão.",
        },
        { status: 400 }
      );
    }

    const tempConfig: RmConnectionConfig = {
      hostUrl: normalizeBaseUrl(body.hostUrl),
      authUser: body.authUser.trim(),
      authPass: plainPass,
      rotaConsultaSql: body.rotaConsultaSql,
      codSentencaLookup: body.codSentencaLookup,
      codColigadaLookup: body.codColigadaLookup,
      codSistemaLookup: body.codSistemaLookup,
      rotaFopAssistencia: "/rmsrestdataserver/rest/FopHstAssistenciaSaudeData",
      rotaFopEnvelope: "/rmsrestdataserver/rest/FopLancExternoData",
    };

    const rota = tempConfig.rotaConsultaSql.endsWith("/")
      ? tempConfig.rotaConsultaSql
      : `${tempConfig.rotaConsultaSql}/`;

    const testUrl = `${tempConfig.hostUrl}${rota}${tempConfig.codSentencaLookup}/${tempConfig.codColigadaLookup}/${tempConfig.codSistemaLookup}/?parameters=CHAPA=0;NOME=TESTE`;

    const response = await executeRmFetch({
      method: "GET",
      url: testUrl,
      config: tempConfig,
      codColigada: tempConfig.codColigadaLookup,
      codSistema: tempConfig.codSistemaLookup,
      timeoutMs: 8000,
    });

    const latencyMs = Date.now() - startedAt;

    if (response.ok) {
      // Atualiza timestamp de último teste bem-sucedido caso a conexão já exista
      await supabase
        .from("rm_connections")
        .update({ last_tested_at: new Date().toISOString() })
        .eq("organization_id", organizationId);

      return NextResponse.json({
        status: "SUCESSO",
        httpStatus: response.status,
        latencyMs,
        mensagem: `Conexão autenticada com sucesso no TOTVS RM (${latencyMs} ms).`,
      });
    }

    const erroDetalhe =
      response.status === 401 || response.status === 403
        ? "Credenciais inválidas ou usuário sem permissão na API do RM."
        : `Servidor RM respondeu com HTTP ${response.status}.`;

    return NextResponse.json(
      {
        status: "ERRO",
        httpStatus: response.status,
        latencyMs,
        mensagem: erroDetalhe,
      },
      { status: 400 }
    );
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    const latencyMs = Date.now() - startedAt;
    const message =
      error instanceof Error
        ? error.name === "AbortError"
          ? "Tempo limite excedido (8s). Verifique URL, porta ou firewall do servidor RM."
          : error.message
        : "Falha de rede ao conectar no TOTVS RM.";

    return NextResponse.json(
      { status: "ERRO", latencyMs, mensagem: message },
      { status: 502 }
    );
  }
}