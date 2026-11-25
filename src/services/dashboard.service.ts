/**
 * =========================================================================================
 * ARQUIVO: src/services/dashboard.service.ts
 * CAMADA:  Frontend Service (Dashboard & Histórico)
 * PRODUTO: GenteSync Enterprise SaaS
 * =========================================================================================
 */

export interface DashboardBatchItem {
  batchId: string;
  competence: string;
  createdAt: string;
  totalRecords: number;
  totalAmountCents: number;
  historySyncedCount: number;
  envelopeSyncedCount: number;
  pendingCount: number;
}

export interface DashboardSummaryResponse {
  rmConfigured: boolean;
  kpis: {
    totalRecords: number;
    totalAmountCents: number;
    historySyncedCount: number;
    envelopeSyncedCount: number;
    pendingCount: number;
    totalBatches: number;
  };
  batches: DashboardBatchItem[];
}

export async function fetchDashboardSummary(): Promise<DashboardSummaryResponse> {
  const response = await fetch("/api/dashboard/summary", {
    method: "GET",
    cache: "no-store",
  });

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Não foi possível carregar o resumo.");
  }

  return payload as DashboardSummaryResponse;
}

export function formatCurrencyFromCents(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}