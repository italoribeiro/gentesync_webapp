"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/page.tsx
 * CAMADA:  Presentation / Painel de Administração (Visão Geral)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Visão geral da plataforma: empresas, receita recorrente (MRR), recebido no mês, assinaturas
 * por situação, cobranças em atraso, divergências e webhooks com falha (com atalhos para as
 * telas de detalhe). Os cálculos ficam em `modules/admin/overview.ts`.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `services/admin.service.ts`, `components/kpi-card.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import Link from "next/link";
import { AlertBanner } from "@/components/alert-banner";
import { KpiCard } from "@/components/kpi-card";
import { PageHeader } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
import { ViewCard } from "@/components/view-card";
import { subscriptionPresentation } from "@/modules/admin/admin-labels";
import { fetchAdminOverview } from "@/services/admin.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";
import { useAdminData } from "./use-admin-data";

export default function AdminOverviewPage() {
  const { data, error, loading } = useAdminData(fetchAdminOverview);

  return (
    <div className="max-w-6xl space-y-6">
      <PageHeader title="Visão geral" description="Situação da plataforma e da cobrança de todas as empresas." />

      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {loading && !data && <p className="text-sm text-slate-500">Carregando...</p>}

      {data && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard label="Empresas" value={data.totalClients} />
            <KpiCard
              label="Receita recorrente (MRR)"
              value={formatCurrencyFromCents(data.mrrCents)}
              detail={`${data.payingSubscriptions} assinatura(s) pagante(s); ${data.manualSubscriptions} manual(is)`}
              tone="success"
            />
            <KpiCard label="Recebido no mês" value={formatCurrencyFromCents(data.receivedThisMonthCents)} />
            <KpiCard
              label="Em atraso"
              value={formatCurrencyFromCents(data.overdueCents)}
              detail={`${data.overdueCount} cobrança(s)`}
              tone={data.overdueCount > 0 ? "danger" : "default"}
            />
          </div>

          {(data.failedEvents > 0 || data.divergentCount > 0) && (
            <AlertBanner
              variant="warning"
              title="Itens que pedem atenção"
              action={
                <Link href="/admin/billing" className="text-xs font-semibold text-amber-900 underline">
                  Abrir controle do Asaas
                </Link>
              }
            >
              {data.failedEvents} webhook(s) com falha e {data.divergentCount} cobrança(s) divergente(s).
            </AlertBanner>
          )}

          <ViewCard title="Assinaturas por situação">
            <div className="flex flex-wrap gap-2">
              {Object.entries(data.subscriptionsByStatus).length === 0 && (
                <span className="text-sm text-slate-500">Nenhuma assinatura ainda.</span>
              )}
              {Object.entries(data.subscriptionsByStatus).map(([status, count]) => {
                const presentation = subscriptionPresentation(status);
                return (
                  <StatusPill key={status} tone={presentation.tone}>
                    {presentation.label}: {count}
                  </StatusPill>
                );
              })}
            </div>
          </ViewCard>
        </>
      )}
    </div>
  );
}
