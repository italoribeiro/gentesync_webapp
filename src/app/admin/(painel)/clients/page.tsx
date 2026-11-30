"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/clients/page.tsx
 * CAMADA:  Presentation / Painel de Administração (Clientes)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Lista das empresas clientes com busca por nome ou CNPJ: situação da assinatura, plano, valor
 * contratado, carga grátis, usuários e última carga. Cada linha abre a ficha da empresa.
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
import { DataTable, type DataTableColumn } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
import { ViewCard } from "@/components/view-card";
import {
  formatCnpj,
  formatDate,
  formatDateTime,
  freeLoadPresentation,
  subscriptionPresentation,
} from "@/modules/admin/admin-labels";
import { fetchAdminClients, type AdminClientRow } from "@/services/admin.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";
import { useAdminData } from "../use-admin-data";

const COLUMNS: readonly DataTableColumn<AdminClientRow>[] = [
  {
    header: "Empresa",
    render: (row) => (
      <div>
        <Link href={`/admin/clients/${row.id}`} className="font-semibold text-blue-700 hover:underline">
          {row.name}
        </Link>
        <p className="text-xs text-slate-500">{formatCnpj(row.cnpj)}</p>
      </div>
    ),
  },
  {
    header: "Assinatura",
    render: (row) => {
      const presentation = subscriptionPresentation(row.subscriptionStatus, row.provider);
      return (
        <div className="space-y-1">
          <StatusPill tone={presentation.tone} size="sm">
            {presentation.label}
          </StatusPill>
          {row.planName && <p className="text-xs text-slate-500">{row.planName}</p>}
        </div>
      );
    },
  },
  {
    header: "Valor",
    align: "right",
    render: (row) => (row.contractedCents !== null ? formatCurrencyFromCents(row.contractedCents) : "—"),
  },
  {
    header: "Período até",
    render: (row) => formatDate(row.currentPeriodEnd),
  },
  {
    header: "Carga grátis",
    render: (row) => {
      const presentation = freeLoadPresentation(row.freeLoad);
      return (
        <StatusPill tone={presentation.tone} size="sm">
          {presentation.label}
        </StatusPill>
      );
    },
  },
  { header: "Usuários", align: "right", render: (row) => row.members },
  { header: "Última carga", render: (row) => formatDateTime(row.lastRunAt) },
];

export default function AdminClientsPage() {
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const { data, error, loading } = useAdminData(() => fetchAdminClients(search), search);

  return (
    <div className="max-w-7xl space-y-6">
      <PageHeader title="Clientes" description="Empresas cadastradas, assinatura e uso." />

      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(input.trim());
        }}
      >
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Buscar por nome ou CNPJ"
          className="w-full max-w-md rounded-lg border border-slate-200 px-3 py-2 text-sm"
        />
        <button type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold">
          Buscar
        </button>
      </form>

      {error && <AlertBanner variant="error">{error}</AlertBanner>}

      <ViewCard padding="none" title={data ? `${data.length} empresa(s)` : "Empresas"}>
        {loading && !data ? (
          <p className="px-5 py-6 text-sm text-slate-500">Carregando...</p>
        ) : (
          <DataTable
            columns={COLUMNS}
            rows={data ?? []}
            rowKey={(row) => row.id}
            emptyText="Nenhuma empresa encontrada."
          />
        )}
      </ViewCard>
    </div>
  );
}
