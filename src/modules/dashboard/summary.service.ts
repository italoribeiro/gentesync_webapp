/**
 * =========================================================================================
 * ARQUIVO: src/modules/dashboard/summary.service.ts
 * CAMADA:  Domain / Business Rules (Módulo Dashboard & Histórico)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Consolida os indicadores operacionais e financeiros da organização a partir dos
 * registros de staging do módulo Unimed:
 * - Soma total de registros tratados e montante financeiro exato em centavos.
 * - Contabiliza separadamente registros gravados no Histórico de Saúde, no Envelope de
 *   Pagamento (PFMOVTEMP) e registros ainda pendentes de integração.
 * - Agrupa os registros por lote (`batch_id` ou `competence`) para exibição no Histórico.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Extração da regra de agregação de KPIs e lotes para módulo `.ts`
 *   dedicado, desacoplando a lógica de negócio da camada de API Route.
 * =========================================================================================
 */

export interface RawStagingRecord {
  id: string;
  batch_id: string | null;
  competence: string | null;
  status: string | null;
  amount_cents: number | null;
  history_synced: boolean | null;
  envelope_synced: boolean | null;
  created_at: string;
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
 * Processa os registros brutos de staging e retorna KPIs consolidados e lotes agrupados.
 */
export function buildDashboardSummary(
  records: RawStagingRecord[],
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

    // Garante soma segura em centavos inteiros para evitar imprecisão de ponto flutuante
    const cents = Math.round(Number(row.amount_cents ?? 0));
    totalAmountCents += cents;

    const isHistory = Boolean(row.history_synced);
    const isEnvelope = Boolean(row.envelope_synced);
    const isPending = !isHistory && !isEnvelope;

    if (isHistory) historySyncedCount += 1;
    if (isEnvelope) envelopeSyncedCount += 1;
    if (isPending) pendingCount += 1;

    // Chave de agrupamento prioriza batch_id; fallback para competência ou lote padrão
    const batchKey = row.batch_id || row.competence || "Lote Padrão";
    const existing = batchMap.get(batchKey);

    if (!existing) {
      batchMap.set(batchKey, {
        batchId: batchKey,
        competence: row.competence ?? "Não informada",
        createdAt: row.created_at,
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