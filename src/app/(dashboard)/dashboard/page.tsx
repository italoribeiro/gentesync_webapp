"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/dashboard/page.tsx
 * CAMADA:  Presentation / Dashboard Inicial
 * PRODUTO: GenteSync Enterprise SaaS
 * =========================================================================================
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  FileSpreadsheet,
  HeartPulse,
  History,
  Settings,
} from "lucide-react";
import {
  DashboardSummaryResponse,
  fetchDashboardSummary,
  formatCurrencyFromCents,
} from "@/services/dashboard.service";

export default function DashboardHomePage() {
  const [data, setData] = useState<DashboardSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchDashboardSummary()
      .then((res) => setData(res))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-56 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-28 bg-white rounded-2xl border border-slate-200 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>{error ?? "Erro ao carregar o painel."}</span>
      </div>
    );
  }

  const { kpis, rmConfigured } = data;

  return (
    <div className="space-y-8 max-w-6xl">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Visão Geral</h1>
          <p className="text-sm text-slate-500 mt-1">
            Acompanhe o volume de registros tratados e o status das integrações com o TOTVS RM.
          </p>
        </div>

        <Link
          href="/agents/unimed-copart"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition shadow-xs"
        >
          <HeartPulse className="h-4 w-4" />
          Nova Carga Unimed
        </Link>
      </div>

      {/* Alerta caso RM ainda não esteja configurado */}
      {!rmConfigured && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Settings className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-900">
                Conexão TOTVS RM pendente
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                Configure a URL e as credenciais do servidor RM para habilitar a auditoria e o envio automático.
              </p>
            </div>
          </div>
          <Link
            href="/settings/rm"
            className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition"
          >
            Configurar RM
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Cards de KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Registros Tratados</span>
            <FileSpreadsheet className="h-4 w-4 text-blue-600" />
          </div>
          <div className="mt-3 text-3xl font-extrabold text-slate-900">
            {kpis.totalRecords.toLocaleString("pt-BR")}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Total financeiro: {formatCurrencyFromCents(kpis.totalAmountCents)}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Histórico de Saúde</span>
            <Database className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-3 text-3xl font-extrabold text-slate-900">
            {kpis.historySyncedCount.toLocaleString("pt-BR")}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Registros gravados no Histórico RM
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Integrados na Folha</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-3 text-3xl font-extrabold text-emerald-700">
            {kpis.envelopeSyncedCount.toLocaleString("pt-BR")}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Lançados no Envelope (PFMOVTEMP)
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase">
            <span>Pendentes</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-3 text-3xl font-extrabold text-slate-900">
            {kpis.pendingCount.toLocaleString("pt-BR")}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Aguardando auditoria ou envio
          </p>
        </div>
      </div>

      {/* Cards de Navegação Rápida */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Link
          href="/history"
          className="group bg-white rounded-2xl border border-slate-200 p-6 hover:border-blue-400 hover:shadow-sm transition flex items-center justify-between"
        >
          <div className="flex items-start gap-4">
            <div className="h-11 w-11 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <History className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 group-hover:text-blue-600 transition">
                Histórico de Cargas e Integrações
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {kpis.totalBatches} lote(s) processado(s). Consulte tudo que já foi carregado e integrado no RM.
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition shrink-0" />
        </Link>

        <Link
          href="/agents/unimed-copart"
          className="group bg-white rounded-2xl border border-slate-200 p-6 hover:border-emerald-400 hover:shadow-sm transition flex items-center justify-between"
        >
          <div className="flex items-start gap-4">
            <div className="h-11 w-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <HeartPulse className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 group-hover:text-emerald-700 transition">
                Agente Coparticipação Unimed
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Importar nova planilha Excel, auditar beneficiários no RM e sincronizar com a folha.
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 text-slate-400 group-hover:text-emerald-600 group-hover:translate-x-0.5 transition shrink-0" />
        </Link>
      </div>
    </div>
  );
}