"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/history/page.tsx
 * CAMADA:  Presentation / Histórico de Cargas & Integrações
 * PRODUTO: GenteSync Enterprise SaaS
 * =========================================================================================
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  HeartPulse,
} from "lucide-react";
import {
  DashboardSummaryResponse,
  fetchDashboardSummary,
  formatCurrencyFromCents,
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

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao Dashboard
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">
            Histórico de Cargas
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Visualize todos os lotes importados e o status de integração no TOTVS RM.
          </p>
        </div>

        <Link
          href="/agents/unimed-copart"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition"
        >
          <HeartPulse className="h-4 w-4" />
          Ir para Coparticipação Unimed
        </Link>
      </div>

      {loading && (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          Carregando histórico de cargas...
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!loading && !error && data && data.batches.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <FileSpreadsheet className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <h2 className="text-base font-bold text-slate-800">
            Nenhuma carga registrada ainda
          </h2>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Assim que você importar sua primeira planilha de coparticipação Unimed, o lote e seu status de integração aparecerão aqui.
          </p>
          <Link
            href="/agents/unimed-copart"
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
          >
            Fazer primeira carga
          </Link>
        </div>
      )}

      {!loading && !error && data && data.batches.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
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
                {data.batches.map((batch) => {
                  const fullySynced = batch.runStatus === "completed";

                  return (
                    <tr key={batch.batchId} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <div className="font-semibold text-slate-900">
                          {batch.competence}
                        </div>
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
                        {fullySynced ? (
                          <>
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Integrado
                            </span>
                            {batch.notIntegratedCount > 0 && (
                              <span className="ml-1.5 inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                                {batch.notIntegratedCount} sem integração
                              </span>
                            )}
                          </>
                        ) : (
                          <div className="flex flex-wrap gap-1.5 text-xs">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 font-medium">
                              Histórico: {batch.historySyncedCount}/{batch.totalRecords}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-medium">
                              <Clock className="h-3 w-3" />
                              Folha: {batch.envelopeSyncedCount}/{batch.totalRecords}
                            </span>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}