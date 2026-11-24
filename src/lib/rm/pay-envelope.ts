/**
 * =========================================================================================
 * ARQUIVO: src/lib/rm/pay-envelope.ts
 * CAMADA:  Core / Infrastructure (RM DataServer Client - FopLancExternoData)
 * PRODUTO: GenteSync Enterprise SaaS - SDK TOTVS RM
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Gerencia o ciclo completo (POST, GET, PUT, DELETE) na tabela temporária de movimento da
 * folha (PFMOVTEMP via DataServer FopLancExternoData).
 * Implementa o padrão UPSERT Silencioso: se o POST falhar por chave duplicada, consulta
 * o IDMOVTEMP oculto via filtro OData e atualiza o valor via PUT.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Migração do RmPayEnvelopeClientService.java para TypeScript.
 * =========================================================================================
 */

import { executeRmFetch, RmConnectionConfig } from "./client";

/**
 * Payload JSON esperado pelo DataServer FopLancExternoData (PFMOVTEMP).
 */
export interface RmPayEnvelopePayload {
  CODCOLIGADA: number;
  CHAPA: string;
  CODEVENTO: string;
  VALOR: number;
  ANOCOMP: number;
  MESCOMP: number;
  DATAINCLUSAO: string;
  IDMOVTEMP: number;
}

/**
 * Resultado padronizado das operações no Envelope de Pagamento do RM.
 */
export interface RmEnvelopeResult {
  sucesso: boolean;
  duplicado: boolean;
  erroPeriodo: boolean;
  idRm: string | null;
  mensagemErro: string | null;
}

/**
 * Monta a chave primária composta exigida pelo DataServer FopLancExternoData.
 * Layout: COLIGADA$_$CHAPA$_$ANO$_$MES$_$EVENTO$_$IDMOVTEMP
 *
 * @param p Payload do movimento
 * @param idMovTemp Identificador interno alocado pelo RM
 * @returns Chave primária composta formatada
 */
function montarChavePrimariaEnvelope(
  p: RmPayEnvelopePayload,
  idMovTemp: string | number
): string {
  return `${p.CODCOLIGADA}$_$${p.CHAPA}$_$${p.ANOCOMP}$_$${p.MESCOMP}$_$${p.CODEVENTO}$_$${idMovTemp}`;
}

/**
 * Extrai o ID gerado pelo RM em respostas HTTP 2xx.
 */
function extrairIdSucesso(jsonResponse: string): string {
  try {
    const parsed = JSON.parse(jsonResponse);
    if (parsed?.data?.id !== undefined) {
      return String(parsed.data.id);
    }
  } catch {
    // Fallback padrão
  }
  return "-1";
}

/**
 * Classifica erros retornados pelo DataServer FopLancExternoData.
 */
function classificarErroEnvelope(
  httpCode: number,
  errorJson: string
): RmEnvelopeResult {
  let mensagemDetalhada = `Erro HTTP ${httpCode} na API do RM.`;
  let duplicado = false;
  let erroPeriodo = false;

  try {
    if (errorJson) {
      const parsed = JSON.parse(errorJson);
      if (Array.isArray(parsed?.messages) && parsed.messages.length > 0) {
        const detail = String(parsed.messages[0]?.detail || "");
        const lower = detail.toLowerCase();
        mensagemDetalhada = `RM: ${detail.replace(/\r?\n/g, " ").trim()}`;

        if (lower.includes("chave duplicada") || lower.includes("já existe")) {
          duplicado = true;
        }
        if (lower.includes("fechada") || lower.includes("encerrado")) {
          erroPeriodo = true;
        }
      }
    }
  } catch {
    // Mantém mensagem HTTP padrão
  }

  return {
    sucesso: false,
    duplicado,
    erroPeriodo,
    idRm: null,
    mensagemErro: mensagemDetalhada,
  };
}

/**
 * Consulta o DataServer via filtro OData para descobrir o IDMOVTEMP existente no RM.
 *
 * @param config Configuração RM ativa
 * @param p Payload com as chaves de busca
 * @returns IDMOVTEMP encontrado ou null
 */
async function buscarIdMovTempExistente(
  config: RmConnectionConfig,
  p: RmPayEnvelopePayload
): Promise<string | null> {
  try {
    const filtro = `?$filter=CODCOLIGADA eq ${p.CODCOLIGADA} and CHAPA eq '${p.CHAPA}' and ANOCOMP eq ${p.ANOCOMP} and MESCOMP eq ${p.MESCOMP} and CODEVENTO eq '${p.CODEVENTO}'`;
    const url = `${config.hostUrl}${config.rotaFopEnvelope}${filtro.replace(/ /g, "%20")}`;

    const response = await executeRmFetch({
      method: "GET",
      url,
      config,
      codColigada: p.CODCOLIGADA,
      codSistema: "P",
      timeoutMs: 10000,
    });

    if (response.ok && response.text) {
      const parsed = JSON.parse(response.text);
      if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
        const id = parsed.items[0]?.IDMOVTEMP;
        return id !== undefined ? String(id) : null;
      }
    }
  } catch {
    // Retorna null para tratamento no chamador
  }
  return null;
}

/**
 * Executa a chamada HTTP (POST, PUT ou DELETE) ao DataServer FopLancExternoData.
 */
async function executarRequisicaoEnvelope(
  method: "POST" | "PUT" | "DELETE",
  endpointUrl: string,
  config: RmConnectionConfig,
  payload?: RmPayEnvelopePayload,
  codColigadaOverride?: number | string
): Promise<RmEnvelopeResult> {
  try {
    const coligada = payload?.CODCOLIGADA ?? codColigadaOverride ?? 1;

    const response = await executeRmFetch({
      method,
      url: endpointUrl,
      config,
      codColigada: coligada,
      codSistema: "P",
      body: method === "POST" || method === "PUT" ? payload : undefined,
      timeoutMs: 15000,
    });

    if (response.ok) {
      let idGerado = extrairIdSucesso(response.text);
      if (method === "POST" && payload) {
        idGerado = montarChavePrimariaEnvelope(payload, idGerado);
      }
      return {
        sucesso: true,
        duplicado: false,
        erroPeriodo: false,
        idRm: idGerado,
        mensagemErro: null,
      };
    }

    return classificarErroEnvelope(response.status, response.text);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      sucesso: false,
      duplicado: false,
      erroPeriodo: false,
      idRm: null,
      mensagemErro: `Falha de conexão com RM (${method}): ${msg}`,
    };
  }
}

/**
 * Envia o movimento consolidado ao Envelope de Pagamento com padrão UPSERT Silencioso.
 * Tenta POST; caso já exista, busca o IDMOVTEMP via GET e atualiza via PUT.
 *
 * @param config Configuração RM ativa
 * @param payload Payload consolidado do colaborador/evento
 * @returns Resultado da operação com o recibo (chave primária composta) do RM
 */
export async function enviarMovimentoEnvelopeRm(
  config: RmConnectionConfig,
  payload: RmPayEnvelopePayload
): Promise<RmEnvelopeResult> {
  const endpointUrl = `${config.hostUrl}${config.rotaFopEnvelope}`;

  // Tentativa 1: Inserção Direta (POST com IDMOVTEMP = -1)
  const resultadoPost = await executarRequisicaoEnvelope(
    "POST",
    endpointUrl,
    config,
    payload
  );

  // Padrão UPSERT: Se duplicado, busca IDMOVTEMP oculto e dispara PUT
  if (!resultadoPost.sucesso && resultadoPost.duplicado) {
    const idMovTempExistente = await buscarIdMovTempExistente(config, payload);

    if (!idMovTempExistente) {
      return {
        sucesso: false,
        duplicado: true,
        erroPeriodo: false,
        idRm: null,
        mensagemErro:
          "Registro duplicado no RM, mas falha ao capturar o IDMOVTEMP para atualização.",
      };
    }

    const chavePrimariaRm = montarChavePrimariaEnvelope(
      payload,
      idMovTempExistente
    );
    const payloadAtualizado: RmPayEnvelopePayload = {
      ...payload,
      IDMOVTEMP: Number(idMovTempExistente),
    };

    const endpointPut = `${endpointUrl}/${encodeURIComponent(chavePrimariaRm)}`;
    const resultadoPut = await executarRequisicaoEnvelope(
      "PUT",
      endpointPut,
      config,
      payloadAtualizado
    );

    if (resultadoPut.sucesso) {
      return {
        sucesso: true,
        duplicado: true,
        erroPeriodo: false,
        idRm: chavePrimariaRm,
        mensagemErro: "Valor atualizado no envelope.",
      };
    }
    return resultadoPut;
  }

  return resultadoPost;
}

/**
 * Remove um lançamento do Envelope de Pagamento (Botão de Pânico / Estorno).
 *
 * @param config Configuração RM ativa
 * @param idRmComplexo Recibo salvo na coluna recibo_rm (Chave Primária Composta)
 * @returns Resultado da reversão no RM
 */
export async function deletarMovimentoEnvelopeRm(
  config: RmConnectionConfig,
  idRmComplexo: string
): Promise<RmEnvelopeResult> {
  const coligada = idRmComplexo.split("$_$")[0] || "1";
  const endpointUrl = `${config.hostUrl}${config.rotaFopEnvelope}/${encodeURIComponent(idRmComplexo)}`;

  return executarRequisicaoEnvelope(
    "DELETE",
    endpointUrl,
    config,
    undefined,
    coligada
  );
}