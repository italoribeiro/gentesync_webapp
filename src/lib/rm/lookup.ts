/**
 * =========================================================================================
 * ARQUIVO: src/lib/rm/lookup.ts
 * CAMADA:  Core / Infrastructure (RM Lookup Client - TBCONSULTASQL)
 * PRODUTO: GenteSync Enterprise SaaS - SDK TOTVS RM
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Conector HTTP para a API de Consultas SQL do TOTVS RM. Utilizado pelo motor de
 * enriquecimento para auditar colaboradores/dependentes via Chapa e Nome.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Migração do RmLookupClientService.java com parametrização
 *   multi-tenant (sentença, coligada e sistema dinâmicos por organização).
 * =========================================================================================
 */

import { executeRmFetch, RmConnectionConfig } from "./client";

/**
 * Estrutura de retorno esperada da Consulta SQL (TBCONSULTASQL) do TOTVS RM.
 */
export interface RmLookupResult {
  CODCOLIGADA?: number | string;
  CHAPA?: string;
  NRODEPEND?: number | string;
  CODSITUACAO?: string;
  [key: string]: unknown;
}

/**
 * Consulta beneficiário (titular ou dependente) na API de Consultas SQL do TOTVS RM.
 *
 * @param config Configuração RM ativa da organização
 * @param chapa Matrícula funcional do titular extraída da planilha
 * @param nome Nome do beneficiário que utilizou o plano (ou titular)
 * @returns Lista de registros retornados pela consulta SQL no RM
 */
export async function consultarBeneficiarioRm(
  config: RmConnectionConfig,
  chapa: string | null | undefined,
  nome: string | null | undefined
): Promise<RmLookupResult[]> {
  const chapaParam = chapa && chapa.trim().length > 0 ? chapa.trim() : "null";
  const nomeParam = nome && nome.trim().length > 0 ? nome.trim() : "null";

  const paramStringRaw = `CHAPA=${chapaParam};NOME=${nomeParam}`;
  const paramStringEncoded = encodeURIComponent(paramStringRaw);

  const rota = config.rotaConsultaSql.endsWith("/")
    ? config.rotaConsultaSql
    : `${config.rotaConsultaSql}/`;

  const endpointUrl = `${config.hostUrl}${rota}${config.codSentencaLookup}/${config.codColigadaLookup}/${config.codSistemaLookup}/?parameters=${paramStringEncoded}`;

  const response = await executeRmFetch({
    method: "GET",
    url: endpointUrl,
    config,
    codColigada: config.codColigadaLookup,
    codSistema: config.codSistemaLookup,
    timeoutMs: 10000,
  });

  if (!response.ok) {
    throw new Error(
      `Erro HTTP ${response.status} ao consultar RM: ${response.text.slice(0, 300)}`
    );
  }

  if (!response.text || response.text.trim() === "") {
    return [];
  }

  const parsed = JSON.parse(response.text);
  return Array.isArray(parsed) ? (parsed as RmLookupResult[]) : [];
}