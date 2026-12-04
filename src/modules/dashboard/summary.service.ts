/**
 * =========================================================================================
 * ARQUIVO: src/modules/dashboard/summary.service.ts
 * CAMADA:  Domain / Business Rules (Módulo Dashboard & Histórico)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  3.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Consolida os indicadores operacionais e financeiros da organização a partir de
 * `public.agent_runs` (uma linha por fatura/carga), sem varrer a staging a cada abertura:
 * - Totais e valor vêm de `total_rows` e `total_amount` (convertido para centavos inteiros).
 * - Os contadores por `status_integracao` vêm de `metadata.statusCounts`, mantidos pelas rotas
 *   de processamento (`src/lib/agent-runs.ts`).
 * - Semântica dos contadores (status reais gravados pelo agente Unimed):
 *     - Histórico gravado no RM: status 5 (histórico OK) e 7 (envelope OK).
 *     - Lançado no envelope de pagamento (PFMOVTEMP): status 7.
 *     - Pendente de ação: status 1, 2, 5, 6 e 8 (a auditar, a enviar ou com erro reprocessável).
 *     - Sem integração: status 3 (colaborador demitido) e 4 (não localizado no RM). São estados
 *       terminais e não contam como pendentes.
 * - Execuções sem `statusCounts` (legadas) são tratadas como totalmente pendentes.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação inicial do módulo de agregação do Dashboard.
 * - [25/11/2026] v2.0.0: Alinhamento com o schema real em português de `unimed_staging`
 *   (`num_contrato`, `data_importacao`, `coparticipacao_valor`, `status_integracao`).
 * - [28/11/2026] v3.0.0: Passa a ler `agent_runs` e corrige a classificação dos status
 *   (antes `>= 3` e `>= 4` não correspondiam aos status gravados). Novos campos por lote:
 *   `runStatus` e `notIntegratedCount`.
 * - [29/11/2026] v3.1.0: `outOfPlanCount` (status 9, fora do plano) por lote e no total.
 * =========================================================================================
 */

/**
 * Linha de `agent_runs` consumida pelo resumo.
 */
import { formatCompetence } from "@/modules/unimed/batch";

export interface RawAgentRunRecord {
  reference_key: string;
  /** Lote (014): número sequencial, contrato e competência (1º dia do mês). */
  batch_number?: number | null;
  contract_number?: string | null;
  competence?: string | null;
  status: string;
  total_rows: number | string | null;
  total_amount: number | string | null;
  created_at: string;
  metadata: { statusCounts?: Record<string, number> } | null;
}

export interface AggregatedBatch {
  batchId: string;
  /** "Lote 3 · Novembro/26". */
  competence: string;
  /** "Contrato 51994042060". */
  contract: string;
  createdAt: string;
  totalRecords: number;
  totalAmountCents: number;
  historySyncedCount: number;
  envelopeSyncedCount: number;
  pendingCount: number;
  /** Linhas terminais sem integração (demitido ou não localizado no RM). */
  notIntegratedCount: number;
  /** Linhas acima do limite de vidas do plano (status 9), sem processamento. */
  outOfPlanCount: number;
  /** Status da execução em `agent_runs.status`. */
  runStatus: string;
}

export interface DashboardSummaryResult {
  rmConfigured: boolean;
  kpis: {
    totalRecords: number;
    totalAmountCents: number;
    historySyncedCount: number;
    envelopeSyncedCount: number;
    pendingCount: number;
    outOfPlanCount: number;
    totalBatches: number;
  };
  batches: AggregatedBatch[];
}

/**
 * Converte um valor numérico (ou texto numérico) em inteiro, com 0 como fallback seguro.
 */
function toInt(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.round(n) : 0;
}

/**
 * Constrói o resumo do Dashboard e a lista de lotes a partir das execuções.
 *
 * @param runs Execuções (`agent_runs`) da organização, da mais recente para a mais antiga
 * @param rmConfigured Indica se a conexão TOTVS RM já está cadastrada
 */
export function buildDashboardSummary(
  runs: RawAgentRunRecord[],
  rmConfigured: boolean
): DashboardSummaryResult {
  const batches: AggregatedBatch[] = runs.map((run) => {
    const totalRecords = toInt(run.total_rows);
    const totalAmountCents = Math.round(Number(run.total_amount ?? 0) * 100) || 0;
    const counts = run.metadata?.statusCounts;
    const c = (status: number) => toInt(counts?.[String(status)]);

    const historySyncedCount = counts ? c(5) + c(7) : 0;
    const envelopeSyncedCount = counts ? c(7) : 0;
    const notIntegratedCount = counts ? c(3) + c(4) : 0;
    const outOfPlanCount = counts ? c(9) : 0;
    const pendingCount = counts
      ? c(1) + c(2) + c(5) + c(6) + c(8)
      : totalRecords;

    return {
      batchId: run.reference_key,
      competence: `${run.batch_number ? `Lote ${run.batch_number}` : "Lote sem número"} · ${formatCompetence(run.competence)}`,
      contract: run.contract_number ? `Contrato ${run.contract_number}` : "Contrato não identificado",
      createdAt: run.created_at,
      totalRecords,
      totalAmountCents,
      historySyncedCount,
      envelopeSyncedCount,
      pendingCount,
      notIntegratedCount,
      outOfPlanCount,
      runStatus: run.status,
    };
  });

  const sum = (pick: (b: AggregatedBatch) => number) =>
    batches.reduce((acc, batch) => acc + pick(batch), 0);

  return {
    rmConfigured,
    kpis: {
      totalRecords: sum((b) => b.totalRecords),
      totalAmountCents: sum((b) => b.totalAmountCents),
      historySyncedCount: sum((b) => b.historySyncedCount),
      envelopeSyncedCount: sum((b) => b.envelopeSyncedCount),
      pendingCount: sum((b) => b.pendingCount),
      outOfPlanCount: sum((b) => b.outOfPlanCount),
      totalBatches: batches.length,
    },
    batches,
  };
}
