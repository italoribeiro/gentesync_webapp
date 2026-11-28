"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/history/page.tsx
 * CAMADA:  Presentation / Histórico de Cargas & Integrações (orquestração)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  2.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Lista os lotes (faturas) importados e a situação de integração no TOTVS RM, lendo o resumo do
 * Dashboard (`agent_runs`). A tela é somente leitura e permanece acessível mesmo com o módulo
 * bloqueado. A interface é composta por widgets reutilizáveis (`PageHeader`, `AlertBanner`,
 * `EmptyState`, `ViewCard`) e pelos componentes `BatchesTable` e `BatchIntegrationBadge`.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação da tela de histórico de cargas agrupado por contrato.
 * - [28/11/2026] v1.1.0: Selo "Integrado" e aviso "N sem integração" (execução concluída).
 * - [28/11/2026] v2.0.0: Refatorada em widgets reutilizáveis (`BatchesTable`,
 *   `BatchIntegrationBadge`, `PageHeader`, `AlertBanner`, `EmptyState`).
 * =========================================================================================
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, FileSpreadsheet, HeartPulse } from "lucide-react";
import { AlertBanner } from "@/components/alert-banner";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { ViewCard } from "@/components/view-card";
import { BatchesTable } from "./components/BatchesTable";
import {
  DashboardSummaryResponse,
  fetchDashboardSummary,
} from "@/services/dashboard.service";

export default function HistoryPage() {
  const [data, setData] = useState<DashboardSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchDashboardSummary()
      .then((res) => setData(res))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const hasData = !loading && !error && data !== null;

  return (
    <div className="space-y-6 max-w-6xl">
      <PageHeader
        eyebrow={
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao Dashboard
          </Link>
        }
        title="Histórico de Cargas"
        description="Visualize todos os lotes importados e o status de integração no TOTVS RM."
        actions={
          <Link
            href="/agents/unimed-copart"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition"
          >
            <HeartPulse className="h-4 w-4" />
            Ir para Coparticipação Unimed
          </Link>
        }
      />

      {loading && (
        <ViewCard className="text-center text-sm text-slate-500" padding="lg">
          Carregando histórico de cargas...
        </ViewCard>
      )}

      {error && <AlertBanner variant="error">{error}</AlertBanner>}

      {hasData && data.batches.length === 0 && (
        <EmptyState
          icon={FileSpreadsheet}
          title="Nenhuma carga registrada ainda"
          description="Assim que você importar sua primeira planilha de coparticipação Unimed, o lote e seu status de integração aparecerão aqui."
          action={
            <Link
              href="/agents/unimed-copart"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
            >
              Fazer primeira carga
            </Link>
          }
        />
      )}

      {hasData && data.batches.length > 0 && <BatchesTable batches={data.batches} />}
    </div>
  );
}
