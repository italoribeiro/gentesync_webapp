/**
 * =========================================================================================
 * ARQUIVO: src/lib/unimed-staging.ts
 * CAMADA:  Core / Agente Unimed (Leitura completa do staging)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    03/12/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * O PostgREST (Supabase) devolve no máximo 1.000 linhas por consulta. Faturas maiores ficavam
 * cortadas: a tela mostrava só 1.000 linhas nos cards e, pior, o envio ao RM consolidava por
 * pessoa só o que vinha nas primeiras 1.000 linhas (valor parcial e um segundo lançamento para a
 * mesma pessoa na rodada seguinte). `fetchAllStagingRows` lê a fatura inteira em páginas,
 * sempre filtrando pela organização e pelo lote, em ordem de `id` (paginação estável).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `api/agents/unimed/{staging,sync-history-chunk,sync-envelope-chunk,revert-envelope}`
 *
 * CHANGELOG:
 * - [03/12/2026] v1.0.0: Criação.
 * - [03/12/2026] v1.1.0: Filtra pelo lote (`batch_id`), não mais pelo número do contrato.
 * =========================================================================================
 */

import type { SupabaseClient } from "@supabase/supabase-js";

const PAGE_SIZE = 1000;

export interface StagingRowsQuery {
  organizationId: string;
  /** Id do lote (`unimed_staging.batch_id`). */
  batchId: string;
  /** Colunas do `select` (ex.: `"id, recibo_rm"`). */
  columns: string;
  /** Só estas situações de `status_integracao` (todas, se omitido). */
  statuses?: readonly number[];
  /** Só linhas com `recibo_rm` preenchido. */
  withReceipt?: boolean;
}

/**
 * Todas as linhas da fatura que atendem ao filtro, em ordem de `id`.
 */
export async function fetchAllStagingRows<T>(
  client: SupabaseClient,
  query: StagingRowsQuery
): Promise<T[]> {
  const rows: T[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    let request = client
      .from("unimed_staging")
      .select(query.columns)
      .eq("organization_id", query.organizationId)
      .eq("batch_id", query.batchId);

    if (query.statuses) request = request.in("status_integracao", [...query.statuses]);
    if (query.withReceipt) request = request.not("recibo_rm", "is", null);

    const { data, error } = await request.order("id", { ascending: true }).range(from, from + PAGE_SIZE - 1);
    if (error) throw error;

    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE_SIZE) break;
  }

  return rows;
}
