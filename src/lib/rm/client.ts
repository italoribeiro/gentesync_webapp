/**
 * =========================================================================================
 * ARQUIVO: src/lib/rm/client.ts
 * CAMADA:  Core / Infrastructure (HTTP Base Client & Auth)
 * PRODUTO: GenteSync Enterprise SaaS - SDK TOTVS RM
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Centraliza a configuração de conexão multi-tenant com o TOTVS RM, geração de Basic Auth
 * dinâmico, montagem de headers obrigatórios do ERP e controle de timeout HTTP.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação inicial do SDK base migrado da arquitetura Java GenteSync.
 * =========================================================================================
 */

import { SupabaseClient } from "@supabase/supabase-js";
import { decryptSecret } from "@/lib/crypto";

/**
 * Representa a configuração ativa do TOTVS RM já descriptografada em memória (apenas Server-Side).
 */
export interface RmConnectionConfig {
  hostUrl: string;
  authUser: string;
  authPass: string;
  rotaConsultaSql: string;
  codSentencaLookup: string;
  codColigadaLookup: number;
  codSistemaLookup: string;
  rotaFopAssistencia: string;
  rotaFopEnvelope: string;
  evtSaudeTitular?: string | null;
  evtSaudeDependente?: string | null;
  evtEnvelopeTitular?: string | null;
  evtEnvelopeDependente?: string | null;
}

/**
 * Opções para disparo de requisições HTTP ao servidor TOTVS RM.
 */
export interface RmRequestOptions {
  method: "GET" | "POST" | "PUT" | "DELETE";
  url: string;
  config: RmConnectionConfig;
  codColigada: number | string;
  codSistema: string;
  body?: unknown;
  timeoutMs?: number;
}

/**
 * Normaliza a URL base removendo barras finais duplicadas.
 *
 * @param url URL informada pelo cliente na tela de configuração
 * @returns URL limpa sem barra no final
 */
export function normalizeBaseUrl(url: string): string {
  return (url || "").trim().replace(/\/+$/, "");
}

/**
 * Gera o header Authorization no padrão Basic Auth em Base64 dinamicamente.
 *
 * @param user Usuário de integração do TOTVS RM
 * @param pass Senha em texto plano (descriptografada apenas em memória)
 * @returns String pronta para o header HTTP Authorization
 */
export function buildRmBasicAuth(user: string, pass: string): string {
  const token = Buffer.from(`${user}:${pass}`, "utf8").toString("base64");
  return `Basic ${token}`;
}

/**
 * Monta os headers padrão exigidos pelos DataServers e APIs REST do TOTVS RM.
 *
 * @param config Configuração da conexão RM da organização
 * @param codColigada Código da coligada alvo da operação
 * @param codSistema Código do sistema RM (Ex: 'P' para Folha/Labore, 'G' para Global)
 * @returns Objeto de headers HTTP
 */
export function buildRmHeaders(
  config: RmConnectionConfig,
  codColigada: number | string,
  codSistema: string
): Record<string, string> {
  return {
    Authorization: buildRmBasicAuth(config.authUser, config.authPass),
    "Content-Type": "application/json",
    Accept: "application/json",
    CODCOLIGADA: String(codColigada),
    CODSISTEMA: codSistema,
    CODUSUARIO: config.authUser,
  };
}

/**
 * Executa uma requisição HTTP ao TOTVS RM com proteção de timeout via AbortController.
 * Essencial para evitar travamentos em Serverless Functions da Vercel.
 *
 * @param options Parâmetros completos da requisição RM
 * @returns Objeto contendo status HTTP e texto bruto da resposta
 */
export async function executeRmFetch(
  options: RmRequestOptions
): Promise<{ status: number; ok: boolean; text: string }> {
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 15000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(options.url, {
      method: options.method,
      headers: buildRmHeaders(
        options.config,
        options.codColigada,
        options.codSistema
      ),
      body:
        options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
      cache: "no-store",
    });

    const text = await response.text();
    return {
      status: response.status,
      ok: response.ok,
      text,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Carrega do Supabase a configuração RM da organização ativa e descriptografa a senha.
 *
 * @param supabase Instância server-side do Supabase Client
 * @param organizationId UUID da organização do usuário logado
 * @returns Configuração RM pronta para uso nos serviços de integração
 */
export async function loadOrganizationRmConfig(
  supabase: SupabaseClient,
  organizationId: string
): Promise<RmConnectionConfig> {
  const { data, error } = await supabase
    .from("rm_connections")
    .select("*")
    .eq("organization_id", organizationId)
    .single();

  if (error || !data) {
    throw new Error(
      "Conexão com o TOTVS RM não configurada para esta organização. Acesse Configurações > RM."
    );
  }

  return {
    hostUrl: normalizeBaseUrl(data.host_url),
    authUser: data.auth_user,
    authPass: decryptSecret(data.encrypted_auth_pass),
    rotaConsultaSql: data.rota_consulta_sql,
    codSentencaLookup: data.cod_sentenca_lookup,
    codColigadaLookup: data.cod_coligada_lookup,
    codSistemaLookup: data.cod_sistema_lookup,
    rotaFopAssistencia: data.rota_fop_assistencia,
    rotaFopEnvelope: data.rota_fop_envelope,
    evtSaudeTitular: data.evt_saude_titular,
    evtSaudeDependente: data.evt_saude_dependente,
    evtEnvelopeTitular: data.evt_envelope_titular,
    evtEnvelopeDependente: data.evt_envelope_dependente,
  };
}