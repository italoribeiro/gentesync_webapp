/**
 * =========================================================================================
 * ARQUIVO: src/modules/dashboard/summary.service.ts
 * CAMADA:  Domain / Business Rules (Módulo Dashboard & Histórico)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  2.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Consolida os indicadores operacionais e financeiros da organização diretamente sobre o
 * schema real da tabela `public.unimed_staging`:
 * - Converte `coparticipacao_valor` (numeric) para centavos inteiros para soma exata.
 * - Classifica o ciclo de vida pelo campo `status_integracao`:
 *     - `< 3`: Pendente de integração no RM (aguardando auditoria ou envio).
 *     - `>= 3`: Integrado no Histórico de Assistência à Saúde do TOTVS RM.
 *     - `>= 4`: Integrado no Envelope de Pagamento (PFMOVTEMP / Folha).
 * - Agrupa os registros por `num_contrato` (lote/fatura) para exibição no Histórico.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação inicial do módulo de agregação do Dashboard.
 * - [25/11/2026] v2.0.0: Alinhamento com o schema real em português de `unimed_staging`
 *   (`num_contrato`, `data_importacao`, `coparticipacao_valor`, `status_integracao`).
 * =========================================================================================
 */

export interface RawUnimedStagingRecord {
  id: number;
  num_contrato: string;
  data_importacao: string;
  coparticipacao_valor: number | string;
  status_integracao: number;
}

export interface AggregatedBatch {
  batchId: string;
  competence: string;
  createdAt: string;
  totalRecords: number;
  totalAmountCents: number;
  historySyncedCount: number;
  envelopeSyncedCount: number;
  pendingCount: number;
}

export interface DashboardSummaryResult {
  rmConfigured: boolean;
  kpis: {
    totalRecords: number;
    totalAmountCents: number;
    historySyncedCount: number;
    envelopeSyncedCount: number;
    pendingCount: number;
    totalBatches: number;
  };
  batches: AggregatedBatch[];
}

/**
 * Processa os registros brutos da tabela `unimed_staging` e retorna KPIs consolidados
 * e lotes agrupados por número de contrato/fatura.
 */
export function buildDashboardSummary(
  records: RawUnimedStagingRecord[],
  rmConfigured: boolean
): DashboardSummaryResult {
  let totalRecords = 0;
  let totalAmountCents = 0;
  let historySyncedCount = 0;
  let envelopeSyncedCount = 0;
  let pendingCount = 0;

  const batchMap = new Map<string, AggregatedBatch>();

  for (const row of records) {
    totalRecords += 1;

    // Conversão segura de valor decimal (numeric) para centavos inteiros
    const numericValue = Number(row.coparticipacao_valor ?? 0);
    const cents = Number.isFinite(numericValue)
      ? Math.round(numericValue * 100)
      : 0;
    totalAmountCents += cents;

    const status = Number(row.status_integracao ?? 1);
    const isHistory = status >= 3;
    const isEnvelope = status >= 4;
    const isPending = !isHistory && !isEnvelope;

    if (isHistory) historySyncedCount += 1;
    if (isEnvelope) envelopeSyncedCount += 1;
    if (isPending) pendingCount += 1;

    const contractKey = row.num_contrato || "Contrato sem identificação";
    const existing = batchMap.get(contractKey);

    if (!existing) {
      batchMap.set(contractKey, {
        batchId: contractKey,
        competence: `Contrato ${contractKey}`,
        createdAt: row.data_importacao,
        totalRecords: 1,
        totalAmountCents: cents,
        historySyncedCount: isHistory ? 1 : 0,
        envelopeSyncedCount: isEnvelope ? 1 : 0,
        pendingCount: isPending ? 1 : 0,
      });
    } else {
      existing.totalRecords += 1;
      existing.totalAmountCents += cents;
      if (isHistory) existing.historySyncedCount += 1;
      if (isEnvelope) existing.envelopeSyncedCount += 1;
      if (isPending) existing.pendingCount += 1;
    }
  }

  return {
    rmConfigured,
    kpis: {
      totalRecords,
      totalAmountCents,
      historySyncedCount,
      envelopeSyncedCount,
      pendingCount,
      totalBatches: batchMap.size,
    },
    batches: Array.from(batchMap.values()),
  };
}