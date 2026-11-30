"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/billing/page.tsx
 * CAMADA:  Presentation / Painel de Administração (Controle do Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Acompanhamento das tabelas de controle da integração com o Asaas: cobranças que pedem atenção
 * (vencidas, divergentes), webhooks com falha e recentes, chamadas ao Asaas com erro e recentes.
 * Somente leitura; para corrigir uma empresa, use "Conferir com o Asaas" na ficha dela.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `services/admin.service.ts`, `components/data-table.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import Link from "next/link";
import { useState } from "react";
import { AlertBanner } from "@/components/alert-banner";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { SegmentedControl } from "@/components/segmented-control";
import { StatusPill } from "@/components/status-pill";
import { ViewCard } from "@/components/view-card";
import { chargePresentation } from "@/modules/billing/billing-labels";
import { eventPresentation, formatDate, formatDateTime } from "@/modules/admin/admin-labels";
import { fetchBillingMonitor } from "@/services/admin.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";
import { useAdminData } from "../use-admin-data";

type Scope = "attention" | "all";

function OrgLink({ id, name }: { id: unknown; name: string | null }) {
  if (!id) return <span className="text-slate-400">—</span>;
  return (
    <Link href={`/admin/clients/${String(id)}`} className="text-blue-700 hover:underline">
      {name ?? String(id).slice(0, 8)}
    </Link>
  );
}

export default function AdminBillingMonitorPage() {
  const { data, error, loading, reload } = useAdminData(fetchBillingMonitor);
  const [scope, setScope] = useState<Scope>("attention");

  const events = scope === "attention" ? data?.failedEvents : data?.events;
  const requests = scope === "attention" ? data?.failedRequests : data?.requests;

  return (
    <div className="max-w-7xl space-y-6">
      <PageHeader
        title="Controle do Asaas"
        description="Webhooks recebidos, chamadas ao Asaas e cobranças que pedem atenção."
        actions={
          <button type="button" onClick={reload} className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-sm">
            Atualizar
          </button>
        }
      />

      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {loading && !data && <p className="text-sm text-slate-500">Carregando...</p>}

      {data && (
        <>
          <ViewCard title="Cobranças que pedem atenção" padding="none">
            <DataTable
              columns={[
                { header: "Empresa", render: (row) => <OrgLink id={row.organization_id} name={row.organization_name} /> },
                { header: "Vencimento", render: (row) => formatDate(row.due_date) },
                { header: "Esperado", align: "right", render: (row) => formatCurrencyFromCents(row.expected_amount_cents) },
                {
                  header: "Recebido",
                  align: "right",
                  render: (row) => (row.received_amount_cents !== null ? formatCurrencyFromCents(row.received_amount_cents) : "—"),
                },
                {
                  header: "Situação",
                  render: (row) => {
                    const presentation = chargePresentation(row.status);
                    return <StatusPill tone={presentation.tone} size="sm">{presentation.label}</StatusPill>;
                  },
                },
                { header: "Observação", className: "text-xs max-w-sm", render: (row) => row.notes ?? "" },
              ]}
              rows={data.attentionCharges}
              rowKey={(row) => row.id}
              emptyText="Nenhuma cobrança vencida ou divergente."
            />
          </ViewCard>

          <SegmentedControl<Scope>
            ariaLabel="Filtro"
            value={scope}
            onChange={setScope}
            options={[
              { value: "attention", label: "Só falhas" },
              { value: "all", label: "Recentes (todas)" },
            ]}
          />

          <ViewCard title="Webhooks recebidos" padding="none">
            <DataTable
              columns={[
                { header: "Recebido", render: (row) => formatDateTime(row.received_at) },
                { header: "Evento", render: (row) => row.event_type },
                { header: "Empresa", render: (row) => <OrgLink id={row.organization_id} name={row.organization_name} /> },
                {
                  header: "Situação",
                  render: (row) => {
                    const presentation = eventPresentation(row);
                    return <StatusPill tone={presentation.tone} size="sm">{presentation.label}</StatusPill>;
                  },
                },
                { header: "Erro", className: "text-xs max-w-sm", render: (row) => row.processing_error ?? "" },
              ]}
              rows={events ?? []}
              rowKey={(row) => row.id}
              emptyText={scope === "attention" ? "Nenhum webhook com falha." : "Nenhum webhook recebido."}
            />
          </ViewCard>

          <ViewCard title="Chamadas ao Asaas" padding="none">
            <DataTable
              columns={[
                { header: "Quando", render: (row) => formatDateTime(row.requested_at) },
                { header: "Operação", render: (row) => row.operation },
                { header: "Empresa", render: (row) => <OrgLink id={row.organization_id} name={row.organization_name} /> },
                {
                  header: "HTTP",
                  render: (row) => (
                    <StatusPill tone={row.error_message ? "danger" : "success"} size="sm">
                      {row.response_status ?? "—"}
                    </StatusPill>
                  ),
                },
                { header: "Tempo", align: "right", render: (row) => (row.duration_ms !== null ? `${row.duration_ms} ms` : "—") },
                { header: "Erro", className: "text-xs max-w-sm", render: (row) => row.error_message ?? "" },
              ]}
              rows={requests ?? []}
              rowKey={(row) => row.id}
              emptyText={scope === "attention" ? "Nenhuma chamada com erro." : "Nenhuma chamada."}
            />
          </ViewCard>
        </>
      )}
    </div>
  );
}
