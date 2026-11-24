/**
 * =========================================================================================
 * ARQUIVO: src/lib/rm/health-history.ts
 * CAMADA:  Core / Infrastructure (RM DataServer Client - FopHstAssistenciaSaudeData)
 * PRODUTO: GenteSync Enterprise SaaS - SDK TOTVS RM
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Realiza a escrita transacional (POST) no DataServer FopHstAssistenciaSaudeData do TOTVS RM,
 * classificando retornos de sucesso, falso-erro de chave duplicada (Code 0007) e bloqueio
 * de competência fechada (Disjuntor).
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Migração do RmHealthHistoryClientService.java para TypeScript.
 * =========================================================================================
 */

import { executeRmFetch, RmConnectionConfig } from "./client";

/**
 * Payload JSON esperado pelo DataServer FopHstAssistenciaSaudeData do TOTVS RM.
 */
export interface RmHealthHistoryPayload {
  CODCOLIGADA: number;
  CHAPA: string;
  NRODEPEND: number;
  ANOCOMP: number;
  MESCOMP: number;
  NROPERIODO: number;
  TIPOVALOR: number;
  DTPAGTO: string;
  CODEVENTO: string;
  VALOR: number;
  VALORORIGINAL: number;
  FOIALTERADO: number;
}

/**
 * Resultado padronizado do envio ao Histórico de Assistência à Saúde no RM.
 */
export interface RmHealthSyncResult {
  sucesso: boolean;
  duplicado: boolean;
  erroPeriodo: boolean;
  idRm: string | null;
  mensagemErro: string | null;
}

/**
 * Extrai o ID gerado pelo RM em respostas HTTP 2xx do DataServer.
 *
 * @param jsonResponse Corpo JSON retornado pelo RM
 * @returns ID gerado ou marcador padrão de sucesso
 */
function extrairIdSucesso(jsonResponse: string): string {
  try {
    const parsed = JSON.parse(jsonResponse);
    if (parsed?.data?.id !== undefined) {
      return String(parsed.data.id);
    }
  } catch {
    // Fallback silencioso caso o RM retorne corpo não-JSON
  }
  return "ID_GERADO_RM_SUCESSO";
}

/**
 * Extrai a tag "detail" do JSON de erro do TOTVS RM, limpando quebras de linha do C#.
 *
 * @param errorJson Corpo bruto retornado pelo RM em erro HTTP
 * @returns Mensagem legível ou null
 */
function extrairDetailDoJson(errorJson: string): string | null {
  try {
    const parsed = JSON.parse(errorJson);
    if (Array.isArray(parsed?.messages) && parsed.messages.length > 0) {
      const detail = String(parsed.messages[0]?.detail || "");
      if (detail) {
        return detail.replace(/\\r/g, "").replace(/\\n|\r\n|\n/g, " | ").trim();
      }
    }
  } catch {
    // Fallback por regex caso o JSON venha malformado
    const match = errorJson.match(/"detail"\s*:\s*"([^"]+)"/);
    if (match?.[1]) {
      return match[1].replace(/\\r/g, "").replace(/\\n/g, " | ").trim();
    }
  }
  return null;
}

/**
 * Classifica os erros específicos de domínio do DataServer RM.
 *
 * @param httpCode Código HTTP retornado
 * @param errorJson Corpo da resposta de erro
 * @returns Objeto RmHealthSyncResult classificado
 */
function classificarErroRm(
  httpCode: number,
  errorJson: string
): RmHealthSyncResult {
  if (!errorJson) {
    return {
      sucesso: false,
      duplicado: false,
      erroPeriodo: false,
      idRm: null,
      mensagemErro: `Erro de comunicação com o RM (HTTP ${httpCode}).`,
    };
  }

  const lower = errorJson.toLowerCase();

  // 1. Falso Erro (HTTP 500 com Code 0007) - Registro já existe no RM
  if (errorJson.includes('"code":"0007"') || lower.includes("chave duplicada")) {
    return {
      sucesso: false,
      duplicado: true,
      erroPeriodo: false,
      idRm: null,
      mensagemErro: "Sincronizado (Já existia no RM).",
    };
  }

  // 2. Período / Competência Fechada (Aciona Disjuntor)
  if (
    lower.includes("competência fechada") ||
    lower.includes("competencia fechada") ||
    lower.includes("período inválido") ||
    lower.includes("periodo invalido")
  ) {
    return {
      sucesso: false,
      duplicado: false,
      erroPeriodo: true,
      idRm: null,
      mensagemErro:
        "A folha de pagamento deste período já se encontra fechada no RM.",
    };
  }

  // 3. Erro real de negócio ou infraestrutura
  const detalheLimpo = extrairDetailDoJson(errorJson);
  return {
    sucesso: false,
    duplicado: false,
    erroPeriodo: false,
    idRm: null,
    mensagemErro: detalheLimpo ?? `Erro interno RM (HTTP ${httpCode}): ${errorJson.slice(0, 300)}`,
  };
}

/**
 * Envia um registro consolidado de coparticipação para o Histórico de Saúde do TOTVS RM.
 *
 * @param config Configuração RM ativa da organização
 * @param payload Payload consolidado (Map-Reduce) do beneficiário
 * @returns Resultado classificado da operação
 */
export async function enviarHistoricoSaudeRm(
  config: RmConnectionConfig,
  payload: RmHealthHistoryPayload
): Promise<RmHealthSyncResult> {
  try {
    const endpointUrl = `${config.hostUrl}${config.rotaFopAssistencia}`;

    const response = await executeRmFetch({
      method: "POST",
      url: endpointUrl,
      config,
      codColigada: payload.CODCOLIGADA,
      codSistema: "P",
      body: payload,
      timeoutMs: 15000,
    });

    if (response.ok) {
      return {
        sucesso: true,
        duplicado: false,
        erroPeriodo: false,
        idRm: extrairIdSucesso(response.text),
        mensagemErro: null,
      };
    }

    return classificarErroRm(response.status, response.text);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      sucesso: false,
      duplicado: false,
      erroPeriodo: false,
      idRm: null,
      mensagemErro: `Falha de rede com RM: ${msg}`,
    };
  }
}