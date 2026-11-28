/**
 * =========================================================================================
 * ARQUIVO: src/app/api/settings/rm/route.ts
 * CAMADA:  API Route Handler (Configuração Multi-Tenant do TOTVS RM)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * - GET:  Retorna os parâmetros RM da organização ativa sem nunca expor a senha real.
 * - POST: Exige permissão RBAC `rm:configure` (owner/admin), criptografa a senha em
 *         AES-256-GCM e realiza upsert na tabela `rm_connections`.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação dos endpoints GET e POST /api/settings/rm com RBAC.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { guardErrorResponse } from "@/lib/subscription-guard";
import { assertPermission } from "@/lib/rbac";
import { encryptSecret } from "@/lib/crypto";
import { normalizeBaseUrl } from "@/lib/rm/client";

const rmSettingsSchema = z.object({
  hostUrl: z.string().url("Informe uma URL válida (ex: https://rm.empresa.com.br:8051)."),
  authUser: z.string().min(1, "Informe o usuário de integração do RM."),
  authPass: z.string().optional(),
  rotaConsultaSql: z
    .string()
    .default("/api/framework/v1/consultaSQLServer/RealizaConsulta/"),
  codSentencaLookup: z.string().min(1).default("IR_ASU_003"),
  codColigadaLookup: z.coerce.number().int().min(1).default(1),
  codSistemaLookup: z.string().min(1).max(3).default("G"),
  rotaFopAssistencia: z
    .string()
    .default("/rmsrestdataserver/rest/FopHstAssistenciaSaudeData"),
  rotaFopEnvelope: z
    .string()
    .default("/rmsrestdataserver/rest/FopLancExternoData"),
  evtSaudeTitular: z.string().optional().nullable(),
  evtSaudeDependente: z.string().optional().nullable(),
  evtEnvelopeTitular: z.string().optional().nullable(),
  evtEnvelopeDependente: z.string().optional().nullable(),
});

/**
 * GET /api/settings/rm
 * Retorna a configuração RM atual da organização com a senha mascarada.
 */
export async function GET() {
  try {
    const { supabase, organizationId, role } = await getActiveOrgContext();

    const { data, error } = await supabase
      .from("rm_connections")
      .select(
        "host_url, auth_user, rota_consulta_sql, cod_sentenca_lookup, cod_coligada_lookup, cod_sistema_lookup, rota_fop_assistencia, rota_fop_envelope, evt_saude_titular, evt_saude_dependente, evt_envelope_titular, evt_envelope_dependente, last_tested_at, updated_at"
      )
      .eq("organization_id", organizationId)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      return NextResponse.json({
        configured: false,
        role,
        settings: null,
      });
    }

    return NextResponse.json({
      configured: true,
      role,
      settings: {
        hostUrl: data.host_url,
        authUser: data.auth_user,
        hasPasswordSaved: true,
        rotaConsultaSql: data.rota_consulta_sql,
        codSentencaLookup: data.cod_sentenca_lookup,
        codColigadaLookup: data.cod_coligada_lookup,
        codSistemaLookup: data.cod_sistema_lookup,
        rotaFopAssistencia: data.rota_fop_assistencia,
        rotaFopEnvelope: data.rota_fop_envelope,
        evtSaudeTitular: data.evt_saude_titular ?? "",
        evtSaudeDependente: data.evt_saude_dependente ?? "",
        evtEnvelopeTitular: data.evt_envelope_titular ?? "",
        evtEnvelopeDependente: data.evt_envelope_dependente ?? "",
        lastTestedAt: data.last_tested_at,
        updatedAt: data.updated_at,
      },
    });
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    const message =
      error instanceof Error ? error.message : "Erro ao carregar configurações RM.";
    return NextResponse.json(
      { status: "ERRO", mensagem: message },
      { status: 500 }
    );
  }
}

/**
 * POST /api/settings/rm
 * Salva ou atualiza a conexão TOTVS RM da organização (protegido por RBAC `rm:configure`).
 */
export async function POST(request: NextRequest) {
  try {
    const { supabase, organizationId, role } = await getActiveOrgContext();
    assertPermission(role, "rm:configure");

    const body = rmSettingsSchema.parse(await request.json());

    // Verifica se já existe registro para permitir atualização sem redigitar a senha
    const { data: existing } = await supabase
      .from("rm_connections")
      .select("id, encrypted_auth_pass")
      .eq("organization_id", organizationId)
      .maybeSingle();

    let encryptedPass = existing?.encrypted_auth_pass ?? "";
    if (body.authPass && body.authPass.trim().length > 0) {
      encryptedPass = encryptSecret(body.authPass);
    }

    if (!encryptedPass) {
      return NextResponse.json(
        {
          status: "ERRO",
          mensagem: "A senha do TOTVS RM é obrigatória no primeiro cadastro.",
        },
        { status: 400 }
      );
    }

    const payload = {
      organization_id: organizationId,
      host_url: normalizeBaseUrl(body.hostUrl),
      auth_user: body.authUser.trim(),
      encrypted_auth_pass: encryptedPass,
      rota_consulta_sql: body.rotaConsultaSql.trim(),
      cod_sentenca_lookup: body.codSentencaLookup.trim(),
      cod_coligada_lookup: body.codColigadaLookup,
      cod_sistema_lookup: body.codSistemaLookup.trim(),
      rota_fop_assistencia: body.rotaFopAssistencia.trim(),
      rota_fop_envelope: body.rotaFopEnvelope.trim(),
      evt_saude_titular: body.evtSaudeTitular?.trim() || null,
      evt_saude_dependente: body.evtSaudeDependente?.trim() || null,
      evt_envelope_titular: body.evtEnvelopeTitular?.trim() || null,
      evt_envelope_dependente: body.evtEnvelopeDependente?.trim() || null,
      updated_at: new Date().toISOString(),
    };

    const { error: upsertError } = await supabase
      .from("rm_connections")
      .upsert(payload, { onConflict: "organization_id" });

    if (upsertError) throw upsertError;

    return NextResponse.json({
      status: "SUCESSO",
      mensagem: "Configurações do TOTVS RM salvas com segurança.",
    });
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    const isForbidden =
      error instanceof Error && error.message.includes("Acesso negado (RBAC)");
    const message =
      error instanceof z.ZodError
        ? error.issues[0]?.message ?? "Dados inválidos."
        : error instanceof Error
          ? error.message
          : "Erro ao salvar configurações RM.";

    return NextResponse.json(
      { status: "ERRO", mensagem: message },
      { status: isForbidden ? 403 : 400 }
    );
  }
}