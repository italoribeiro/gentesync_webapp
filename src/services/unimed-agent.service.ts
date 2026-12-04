/**
 * =========================================================================================
 * ARQUIVO: src/services/unimed-agent.service.ts
 * CAMADA:  Client Service (Orquestração Chunked, KPIs, Raio-X RM & Map-Reduce Preview)
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Centraliza toda a inteligência de front-end do Agente Unimed fora dos arquivos `.tsx`:
 * 1. Upload de planilha Excel (.xlsx/.xls).
 * 2. Loops chunked para Auditoria RM, Histórico de Saúde, Envelope e Botão de Pânico.
 * 3. Cálculo exato (em centavos) dos KPIs de integração e Raio-X por Situação RM.
 * 4. Simulação local de Map-Reduce para Preview Sintético antes da gravação no ERP.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do serviço completo do Agente Unimed.
 * =========================================================================================
 */

import type { FolhaEvents } from "@/modules/unimed/folha-events";
import type { UploadPlanSummary } from "@/modules/unimed/plan-limit";

/**
 * Linha retornada da tabela `unimed_staging`.
 */
export interface UnimedStagingRow {
  id: number;
  num_contrato: string;
  cpf_titular: string;
  funcional_titular: string | null;
  nome_titular: string | null;
  nome_usou: string | null;
  data_pagto_sinistro: string | null;
  procedimento_descricao: string | null;
  coparticipacao_valor: number;
  erp_cod_empresa: string | null;
  erp_matricula: string | null;
  erp_nro_depend: string | null;
  erp_situac_fun: string | null;
  erp_evento: string | null;
  status_integracao: number;
  recibo_rm: string | null;
  motivo_erro: string | null;
}

/**
 * Parâmetros da folha preenchidos pelo usuário no painel de contexto.
 */
export interface FolhaContextParams {
  anoComp: number;
  mesComp: number;
  nroPeriodo: number;
  dtPagto: string;
  reprocessarErros: boolean;
}

/**
 * Estado de progresso reportado em tempo real durante os loops chunked.
 */
export interface ChunkProgressState {
  active: boolean;
  label: string;
  processed: number;
  remaining: number;
  disjuntorAcionado?: boolean;
  motivoDisjuntor?: string | null;
}

/**
 * KPIs consolidados de integração (Fileira 1) e Raio-X por Situação RM (Fileira 2).
 */
export interface UnimedKpiSummary {
  totalQtd: number;
  totalVal: number;
  sucessoQtd: number;
  sucessoVal: number;
  alertaQtd: number;
  alertaVal: number;
  erroQtd: number;
  erroVal: number;
  ativosQtd: number;
  ativosVal: number;
  feriasQtd: number;
  feriasVal: number;
  afastadosQtd: number;
  afastadosVal: number;
  demitidosQtd: number;
  demitidosVal: number;
}

/**
 * Linha consolidada para Preview Sintético (Histórico ou Envelope).
 */
export interface SyntheticPreviewRow {
  chave: string;
  coligada: string;
  chapa: string;
  dependente?: string;
  evento: string;
  valorTotal: number;
  qtdLinhas: number;
}

/**
 * Formata um valor numérico para moeda brasileira (BRL).
 */
export function formatBrl(value: number): string {
  return (Number(value) || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/**
 * Traduz o código de situação funcional do TOTVS RM para rótulo legível.
 */
export function getSituacaoRmLabel(cod: string | null): string {
  if (!cod) return "-";
  const map: Record<string, string> = {
    A: "Ativo",
    D: "Demitido",
    F: "Férias",
    P: "Afast. Previdência",
    T: "Acidente Trab.",
    E: "Lic. Maternidade",
    L: "Lic. s/ Vencimento",
    I: "Aposent. Invalidez",
    Z: "Admissão Próx. Mês",
  };
  return map[cod.trim().toUpperCase()] ?? `Cód: ${cod}`;
}

/**
 * Traduz o status numérico (1 a 9) da máquina de estados para texto amigável.
 */
export function getStatusIntegracaoLabel(status: number): string {
  const map: Record<number, string> = {
    1: "1. Planilha (Cru)",
    2: "2. Válido RM",
    3: "3. Alerta Demitido",
    4: "4. Erro Auditoria",
    5: "5. Histórico OK",
    6: "6. Erro Histórico",
    7: "7. Envelope OK",
    8: "8. Erro Envelope",
    9: "9. Fora do Plano",
  };
  return map[status] ?? `Status ${status}`;
}

/**
 * Calcula todos os KPIs de integração e o Raio-X por Situação RM usando aritmética em centavos.
 */
export function calculateUnimedKpis(rows: UnimedStagingRow[]): UnimedKpiSummary {
  const acc = {
    totalQtd: rows.length,
    totalCents: 0,
    sucessoQtd: 0,
    sucessoCents: 0,
    alertaQtd: 0,
    alertaCents: 0,
    erroQtd: 0,
    erroCents: 0,
    ativosQtd: 0,
    ativosCents: 0,
    feriasQtd: 0,
    feriasCents: 0,
    afastadosQtd: 0,
    afastadosCents: 0,
    demitidosQtd: 0,
    demitidosCents: 0,
  };

  for (const r of rows) {
    const cents = Math.round((Number(r.coparticipacao_valor) || 0) * 100);
    acc.totalCents += cents;

    if ([2, 5, 7].includes(r.status_integracao)) {
      acc.sucessoQtd++;
      acc.sucessoCents += cents;
    } else if ([1, 3].includes(r.status_integracao)) {
      acc.alertaQtd++;
      acc.alertaCents += cents;
    } else if ([4, 6, 8].includes(r.status_integracao)) {
      acc.erroQtd++;
      acc.erroCents += cents;
    }

    const sit = r.erp_situac_fun?.trim().toUpperCase();
    if (sit === "A") {
      acc.ativosQtd++;
      acc.ativosCents += cents;
    } else if (sit === "F") {
      acc.feriasQtd++;
      acc.feriasCents += cents;
    } else if (sit === "D") {
      acc.demitidosQtd++;
      acc.demitidosCents += cents;
    } else if (sit && ["P", "T", "E", "L", "I"].includes(sit)) {
      acc.afastadosQtd++;
      acc.afastadosCents += cents;
    }
  }

  return {
    totalQtd: acc.totalQtd,
    totalVal: acc.totalCents / 100,
    sucessoQtd: acc.sucessoQtd,
    sucessoVal: acc.sucessoCents / 100,
    alertaQtd: acc.alertaQtd,
    alertaVal: acc.alertaCents / 100,
    erroQtd: acc.erroQtd,
    erroVal: acc.erroCents / 100,
    ativosQtd: acc.ativosQtd,
    ativosVal: acc.ativosCents / 100,
    feriasQtd: acc.feriasQtd,
    feriasVal: acc.feriasCents / 100,
    afastadosQtd: acc.afastadosQtd,
    afastadosVal: acc.afastadosCents / 100,
    demitidosQtd: acc.demitidosQtd,
    demitidosVal: acc.demitidosCents / 100,
  };
}

/**
 * Gera o Preview Sintético (Map-Reduce) para Histórico de Saúde ou Envelope de Pagamento.
 *
 * @param rows Registros analíticos carregados
 * @param mode 'history' (agrupa por dependente) ou 'envelope' (agrupa na chapa do titular)
 * @param params Parâmetros da folha informados na tela
 */
export function buildSyntheticPreview(
  rows: UnimedStagingRow[],
  mode: "history" | "envelope",
  params: FolhaContextParams,
  eventos: FolhaEvents
): SyntheticPreviewRow[] {
  const elegiveis = rows.filter((r) => {
    if (mode === "history") {
      return params.reprocessarErros
        ? [2, 6].includes(r.status_integracao)
        : r.status_integracao === 2;
    }
    return params.reprocessarErros
      ? [5, 8].includes(r.status_integracao)
      : r.status_integracao === 5;
  });

  return consolidateForPreview(elegiveis, mode, eventos);
}

/**
 * Consolida linhas por pessoa como o envio ao RM: histórico por coligada + chapa + dependente +
 * evento; envelope por coligada + chapa + evento (o envelope soma titular e dependentes na chapa).
 * Usada pelas prévias e pelo painel de conciliação (mesmo cálculo do envio).
 */
export function consolidateForPreview(
  rows: UnimedStagingRow[],
  mode: "history" | "envelope",
  eventos: FolhaEvents
): SyntheticPreviewRow[] {
  const map = new Map<string, SyntheticPreviewRow & { cents: number }>();

  for (const r of rows) {
    const coligada = r.erp_cod_empresa?.trim() || "1";
    const chapa = r.erp_matricula?.trim() || "";
    const dependente = r.erp_nro_depend?.trim() || "0";
    // Mesma regra do servidor: histórico usa o evento da auditoria (ou o de saúde cadastrado);
    // envelope usa sempre o evento de envelope cadastrado.
    const evento =
      mode === "history"
        ? r.erp_evento?.trim() ||
          (dependente === "0" ? eventos.saudeTitular : eventos.saudeDependente) ||
          ""
        : (dependente === "0" ? eventos.envelopeTitular : eventos.envelopeDependente) || "";

    const chave =
      mode === "history"
        ? `${coligada}_${chapa}_${dependente}_${evento}`
        : `${coligada}_${chapa}_${evento}`;

    const cents = Math.round((Number(r.coparticipacao_valor) || 0) * 100);
    const existing = map.get(chave);

    if (existing) {
      existing.cents += cents;
      existing.valorTotal = existing.cents / 100;
      existing.qtdLinhas += 1;
    } else {
      map.set(chave, {
        chave,
        coligada,
        chapa,
        dependente: mode === "history" ? dependente : undefined,
        evento,
        cents,
        valorTotal: cents / 100,
        qtdLinhas: 1,
      });
    }
  }

  return Array.from(map.values());
}

/**
 * Lote de importação (cada upload é um lote; o contrato se repete todo mês).
 */
export interface UnimedBatchOption {
  id: string;
  numero: number | null;
  contrato: string | null;
  /** Mês da fatura (`AAAA-MM`); nulo nos lotes antigos. */
  competencia: string | null;
  /** "Contrato 51994042060 · Lote 3 · Novembro/26". */
  label: string;
  criadoEm: string;
}

/**
 * Busca os lotes da empresa e as linhas do lote escolhido (o mais recente, sem `loteId`).
 */
export async function fetchUnimedStaging(loteId?: string): Promise<{
  role: string;
  lotes: UnimedBatchOption[];
  loteAtivo: UnimedBatchOption | null;
  registros: UnimedStagingRow[];
  /** Totais da importação (linhas lidas da planilha e rejeitadas no Data Quality); nulo em cargas antigas. */
  importacao: { totalLinhasLidas: number; linhasRejeitadas: number } | null;
  /** Eventos da Folha da Conexão RM (só leitura na tela; as rotas usam estes). */
  eventos: FolhaEvents;
}> {
  const qs = loteId ? `?lote=${encodeURIComponent(loteId)}` : "";
  const res = await fetch(`/api/agents/unimed/staging${qs}`, {
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.mensagem || "Erro ao carregar staging.");
  return data;
}

/**
 * Upload recusado: já existe lote do mesmo contrato na mesma competência. A tela pode reenviar
 * com `confirmarComplemento` (planilha complementar).
 */
export class DuplicateBatchError extends Error {
  constructor(message: string, readonly existingBatches: string[]) {
    super(message);
    this.name = "DuplicateBatchError";
  }
}

/**
 * Envia a planilha da Unimed para saneamento e ingestão; cria um lote novo.
 *
 * @param competencia Mês da fatura (`AAAA-MM`)
 * @param confirmarComplemento Importar mesmo havendo lote do contrato nesta competência
 * @throws {DuplicateBatchError} quando há lote do contrato nesta competência e não houve confirmação
 */
export async function uploadUnimedSpreadsheet(
  file: File,
  competencia: string,
  confirmarComplemento = false
): Promise<{
  numContrato: string;
  lote: { id: string; numero: number; label: string };
  linhasInseridas: number;
  linhasRejeitadas: number;
  rejeicoes: string[];
  /** Limite de vidas aplicado nesta importação (nulo quando não se aplica). */
  plano: UploadPlanSummary | null;
}> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("competencia", competencia);
  if (confirmarComplemento) formData.append("confirmarComplemento", "true");

  const res = await fetch("/api/agents/unimed/upload", {
    method: "POST",
    body: formData,
  });
  const data = await res.json();
  if (res.status === 409 && data.podeConfirmarComplemento) {
    throw new DuplicateBatchError(data.mensagem, data.lotesExistentes ?? []);
  }
  if (!res.ok) throw new Error(data.mensagem || "Falha no upload da planilha.");
  return data;
}

/**
 * Exclui o lote inteiro do staging (requer RBAC `agent:panic`).
 */
export async function deleteUnimedBatch(loteId: string): Promise<void> {
  const res = await fetch(`/api/agents/unimed/staging?lote=${encodeURIComponent(loteId)}`, {
    method: "DELETE",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.mensagem || "Erro ao excluir carga.");
}

/**
 * Executa o loop chunked de Auditoria RM até zerar os registros Status 1.
 */
export async function runChunkedAudit(
  loteId: string,
  params: FolhaContextParams,
  onProgress: (state: ChunkProgressState) => void
): Promise<void> {
  let processed = 0;

  while (true) {
    const res = await fetch("/api/agents/unimed/audit-chunk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        loteId,
        // Pessoas por rodada (o RM é consultado uma vez por pessoa; cada uma tem várias linhas).
        chunkSize: 30,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.mensagem || "Falha na auditoria RM.");

    processed += data.processados ?? 0;
    onProgress({
      active: data.status === "EM_ANDAMENTO",
      label: "Auditando colaboradores no TOTVS RM...",
      processed,
      remaining: data.restantes ?? 0,
    });

    if (data.status !== "EM_ANDAMENTO") break;
  }
}

/**
 * Executa o loop chunked de Sincronização do Histórico de Saúde respeitando o Disjuntor.
 */
export async function runChunkedHistorySync(
  loteId: string,
  params: FolhaContextParams,
  onProgress: (state: ChunkProgressState) => void
): Promise<{ disjuntorAcionado: boolean; motivoDisjuntor?: string | null }> {
  let processed = 0;

  while (true) {
    const res = await fetch("/api/agents/unimed/sync-history-chunk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        loteId,
        anoComp: params.anoComp,
        mesComp: params.mesComp,
        nroPeriodo: params.nroPeriodo,
        dtPagto: `${params.dtPagto}T00:00:00-03:00`,
        reprocessarErros: params.reprocessarErros,
        chunkSize: 10,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.mensagem || "Falha no envio do Histórico.");

    processed += data.gruposProcessados ?? 0;
    onProgress({
      active: data.status === "EM_ANDAMENTO",
      label: "Enviando consolidação ao Histórico de Saúde RM...",
      processed,
      remaining: data.gruposRestantes ?? 0,
      disjuntorAcionado: data.disjuntorAcionado,
      motivoDisjuntor: data.motivoDisjuntor,
    });

    if (data.disjuntorAcionado) {
      return { disjuntorAcionado: true, motivoDisjuntor: data.motivoDisjuntor };
    }
    if (data.status !== "EM_ANDAMENTO") break;
  }

  return { disjuntorAcionado: false };
}

/**
 * Executa o loop chunked de Sincronização do Envelope de Pagamento (PFMOVTEMP / Upsert).
 */
export async function runChunkedEnvelopeSync(
  loteId: string,
  params: FolhaContextParams,
  onProgress: (state: ChunkProgressState) => void
): Promise<{ disjuntorAcionado: boolean; motivoDisjuntor?: string | null }> {
  let processed = 0;

  while (true) {
    const res = await fetch("/api/agents/unimed/sync-envelope-chunk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        loteId,
        anoComp: params.anoComp,
        mesComp: params.mesComp,
        dataInclusao: `${params.dtPagto}T00:00:00-03:00`,
        reprocessarErros: params.reprocessarErros,
        chunkSize: 10,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.mensagem || "Falha no envio do Envelope.");

    processed += data.gruposProcessados ?? 0;
    onProgress({
      active: data.status === "EM_ANDAMENTO",
      label: "Injetando lançamentos no Envelope RM (Upsert)...",
      processed,
      remaining: data.gruposRestantes ?? 0,
      disjuntorAcionado: data.disjuntorAcionado,
      motivoDisjuntor: data.motivoDisjuntor,
    });

    if (data.disjuntorAcionado) {
      return { disjuntorAcionado: true, motivoDisjuntor: data.motivoDisjuntor };
    }
    if (data.status !== "EM_ANDAMENTO") break;
  }

  return { disjuntorAcionado: false };
}

/**
 * Executa o loop chunked do Botão de Pânico (DELETE de recibos no Envelope RM).
 */
export async function runChunkedPanicRevert(
  loteId: string,
  onProgress: (state: ChunkProgressState) => void
): Promise<void> {
  let processed = 0;

  while (true) {
    const res = await fetch("/api/agents/unimed/revert-envelope", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ loteId, chunkSize: 10 }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.mensagem || "Falha ao reverter envelope.");

    processed += data.revertidos ?? 0;
    onProgress({
      active: data.status === "EM_ANDAMENTO",
      label: "Revertendo lançamentos no Envelope RM (Botão de Pânico)...",
      processed,
      remaining: data.recibosRestantes ?? 0,
    });

    if (data.status !== "EM_ANDAMENTO") break;
  }
}