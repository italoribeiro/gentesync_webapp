"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/clients/components/ClientSections.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Painel de Administração
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Seções da ficha do cliente (cadastro, usuários, cobranças, cargas, webhooks, chamadas ao Asaas
 * e ações do painel), cada uma num `ViewCard` com `DataTable`. Somente apresentação.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `components/data-table.tsx`, `modules/admin/admin-labels.ts`
 * - Consumido por: `admin/(painel)/clients/[id]/page.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { DataTable } from "@/components/data-table";
import { StatusPill } from "@/components/status-pill";
import { ViewCard } from "@/components/view-card";
import { chargePresentation } from "@/modules/billing/billing-labels";
import {
  eventPresentation,
  formatDate,
  formatDateTime,
  runPresentation,
} from "@/modules/admin/admin-labels";
import type { AdminClientDetail } from "@/services/admin.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";

type Detail = AdminClientDetail;

function Field({ label, value }: { label: string; value: unknown }) {
  const text = Array.isArray(value) ? value.join(", ") : value === null || value === undefined || value === "" ? "—" : String(value);
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-sm text-slate-800">{text}</dd>
    </div>
  );
}

export function ClientSections({ detail }: { detail: Detail }) {
  const org = detail.organization as Record<string, unknown>;

  return (
    <div className="space-y-6">
      <ViewCard title="Cadastro">
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Field label="E-mail corporativo" value={org.email_corporativo} />
          <Field label="Telefone" value={org.telefone_comercial} />
          <Field label="WhatsApp" value={org.whatsapp} />
          <Field label="Cidade/UF" value={[org.cidade, org.uf].filter(Boolean).join(" / ")} />
          <Field label="Faixa de funcionários (declarada)" value={org.faixa_funcionarios} />
          <Field label="Coligadas" value={org.qtd_coligadas} />
          <Field label="Operadoras" value={org.operadoras} />
          <Field label="Responsável" value={org.admin_nome} />
          <Field label="E-mail do responsável" value={org.admin_email} />
        </dl>
      </ViewCard>

      <ViewCard title="Usuários" padding="none">
        <DataTable
          columns={[
            { header: "E-mail", render: (row) => row.email ?? row.userId },
            { header: "Papel", render: (row) => row.role },
            { header: "Último acesso", render: (row) => formatDateTime(row.lastSignInAt) },
          ]}
          rows={detail.members}
          rowKey={(row) => row.userId}
          emptyText="Nenhum usuário."
        />
      </ViewCard>

      <ViewCard title="Cobranças" padding="none">
        <DataTable
          columns={[
            { header: "Competência", render: (row) => row.reference_period },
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
                return (
                  <StatusPill tone={presentation.tone} size="sm">
                    {presentation.label}
                  </StatusPill>
                );
              },
            },
            { header: "Asaas", render: (row) => <span className="font-mono text-xs">{row.external_charge_id ?? "—"}</span> },
            { header: "Observação", className: "text-xs max-w-xs", render: (row) => row.notes ?? "" },
          ]}
          rows={detail.charges}
          rowKey={(row) => row.id}
          emptyText="Nenhuma cobrança."
        />
      </ViewCard>

      <ViewCard title="Cargas (faturas importadas)" padding="none">
        <DataTable
          columns={[
            { header: "Contrato", render: (row) => row.referenceKey },
            { header: "Importada em", render: (row) => formatDateTime(row.createdAt) },
            { header: "Linhas", align: "right", render: (row) => row.totalRows },
            { header: "Valor", align: "right", render: (row) => formatCurrencyFromCents(Math.round(row.totalAmount * 100)) },
            {
              header: "Situação",
              render: (row) => {
                const presentation = runPresentation(row.status);
                const outOfPlan = row.statusCounts?.["9"] ?? 0;
                return (
                  <div className="flex flex-wrap gap-1">
                    <StatusPill tone={presentation.tone} size="sm">
                      {presentation.label}
                    </StatusPill>
                    {outOfPlan > 0 && (
                      <StatusPill tone="warning" size="sm">
                        {outOfPlan} fora do plano
                      </StatusPill>
                    )}
                  </div>
                );
              },
            },
          ]}
          rows={detail.runs}
          rowKey={(row) => row.referenceKey}
          emptyText="Nenhuma carga."
        />
      </ViewCard>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <ViewCard title="Webhooks recebidos" padding="none">
          <DataTable
            columns={[
              { header: "Evento", render: (row) => row.event_type },
              { header: "Recebido", render: (row) => formatDateTime(row.received_at) },
              {
                header: "Situação",
                render: (row) => {
                  const presentation = eventPresentation(row);
                  return (
                    <span title={row.processing_error ?? undefined}>
                      <StatusPill tone={presentation.tone} size="sm">
                        {presentation.label}
                      </StatusPill>
                    </span>
                  );
                },
              },
            ]}
            rows={detail.events}
            rowKey={(row, index) => `${row.received_at}-${index}`}
            emptyText="Nenhum webhook."
          />
        </ViewCard>

        <ViewCard title="Chamadas ao Asaas" padding="none">
          <DataTable
            columns={[
              { header: "Operação", render: (row) => row.operation },
              { header: "Quando", render: (row) => formatDateTime(row.requested_at) },
              {
                header: "Resultado",
                render: (row) =>
                  row.error_message ? (
                    <span title={row.error_message}>
                      <StatusPill tone="danger" size="sm">
                        Erro {row.response_status ?? ""}
                      </StatusPill>
                    </span>
                  ) : (
                    <StatusPill tone="success" size="sm">
                      {row.response_status ?? "—"}
                    </StatusPill>
                  ),
              },
            ]}
            rows={detail.providerRequests}
            rowKey={(row, index) => `${row.requested_at}-${index}`}
            emptyText="Nenhuma chamada."
          />
        </ViewCard>
      </div>

      <ViewCard title="Ações do painel nesta empresa" padding="none">
        <DataTable
          columns={[
            { header: "Quando", render: (row) => formatDateTime(row.created_at) },
            { header: "Ação", render: (row) => row.action },
            { header: "Motivo", render: (row) => row.reason ?? "" },
          ]}
          rows={detail.adminActions}
          rowKey={(row, index) => `${row.created_at}-${index}`}
          emptyText="Nenhuma ação registrada."
        />
      </ViewCard>
    </div>
  );
}
