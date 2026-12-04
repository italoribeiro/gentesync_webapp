/**
 * =========================================================================================
 * ARQUIVO: src/services/dashboard.service.ts
 * CAMADA:  Frontend Service (Dashboard & Histórico)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.2.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Encapsula a comunicação HTTP com `/api/dashboard/summary` para consumo de KPIs,
 * lotes agrupados por contrato, status da conexão TOTVS RM e a matriz de Entitlements
 * (assinatura ativa + permissões RBAC), além de fornecer formatação monetária BRL.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de:
 *     - `src/modules/billing/entitlements.ts` (tipo `OrganizationEntitlements`)
 *     - `src/app/api/dashboard/summary/route.ts` (endpoint HTTP `GET /api/dashboard/summary`)
 * - Consumido por:
 *     - `src/app/(dashboard)/dashboard/page.tsx` (renderização de KPIs e bloqueio de botões/cards)
 *     - `src/app/(dashboard)/history/page.tsx` (listagem de lotes e formatação de valores)
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação inicial do serviço de consulta do Dashboard e Histórico.
 * - [26/11/2026] v1.1.0: Adicionado campo `entitlements` na interface `DashboardSummaryResponse`.
 * - [26/11/2026] v1.2.0: Adicionada seção de correlações arquiteturais e comentários completos.
 * =========================================================================================
 */

import type { OrganizationEntitlements } from "@/modules/billing/entitlements";

/**
 * Representa um lote/contrato consolidado para exibição no Histórico de Cargas.
 */
export interface DashboardBatchItem {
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
  /** Linhas fora do plano (status 9). */
  outOfPlanCount?: number;
  /** Status da execução (`agent_runs.status`). */
  runStatus: string;
}

/**
 * Contrato completo retornado pelo endpoint `GET /api/dashboard/summary`.
 */
export interface DashboardSummaryResponse {
  rmConfigured: boolean;
  entitlements: OrganizationEntitlements;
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

/**
 * Consulta o resumo consolidado do Dashboard, lotes de staging e Entitlements do usuário.
 */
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

/**
 * Converte um valor inteiro em centavos para moeda brasileira formatada (BRL).
 */
export function formatCurrencyFromCents(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}