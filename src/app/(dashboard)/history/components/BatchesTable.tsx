/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/history/components/BatchesTable.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Histórico de Cargas
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Tabela dos lotes (faturas) importados: lote, data da carga, quantidade de registros, valor total
 * e situação de integração no TOTVS RM. Somente apresentação.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/components/view-card.tsx`, `BatchIntegrationBadge.tsx`
 * - Consumido por: `history/page.tsx`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Extraído de `history/page.tsx`.
 * =========================================================================================
 */

import { ViewCard } from "@/components/view-card";
import {
  formatCurrencyFromCents,
  type DashboardBatchItem,
} from "@/services/dashboard.service";
import { BatchIntegrationBadge } from "./BatchIntegrationBadge";

interface BatchesTableProps {
  batches: DashboardBatchItem[];
}

export function BatchesTable({ batches }: BatchesTableProps) {
  return (
    <ViewCard padding="none">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-5 py-3.5 font-semibold">Lote / Competência</th>
              <th className="px-5 py-3.5 font-semibold">Data da Carga</th>
              <th className="px-5 py-3.5 font-semibold text-right">Registros</th>
              <th className="px-5 py-3.5 font-semibold text-right">Valor Total</th>
              <th className="px-5 py-3.5 font-semibold">Integração RM</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {batches.map((batch) => (
              <tr key={batch.batchId} className="hover:bg-slate-50/70">
                <td className="px-5 py-4">
                  <div className="font-semibold text-slate-900">{batch.competence}</div>
                  <div className="text-xs text-slate-400 font-mono truncate max-w-50">
                    {batch.batchId}
                  </div>
                </td>
                <td className="px-5 py-4 text-xs text-slate-600">
                  {new Date(batch.createdAt).toLocaleString("pt-BR")}
                </td>
                <td className="px-5 py-4 text-right font-medium text-slate-800">
                  {batch.totalRecords.toLocaleString("pt-BR")}
                </td>
                <td className="px-5 py-4 text-right font-semibold text-slate-900">
                  {formatCurrencyFromCents(batch.totalAmountCents)}
                </td>
                <td className="px-5 py-4">
                  <BatchIntegrationBadge
                    runStatus={batch.runStatus}
                    totalRecords={batch.totalRecords}
                    historySyncedCount={batch.historySyncedCount}
                    envelopeSyncedCount={batch.envelopeSyncedCount}
                    notIntegratedCount={batch.notIntegratedCount}
                    outOfPlanCount={batch.outOfPlanCount ?? 0}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ViewCard>
  );
}
