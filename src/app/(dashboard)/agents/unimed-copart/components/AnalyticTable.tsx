"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/agents/unimed-copart/components/AnalyticTable.tsx
 * CAMADA:  Presentation / Agente Unimed (Tabela Analítica)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    03/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Linha a linha da fatura, com busca (nome, chapa, CPF, motivo do erro), filtros de status e de
 * situação no RM, totais do resultado filtrado e paginação. Regras em `modules/unimed/table-filters.ts`.
 * A página volta para a primeira quando um filtro muda.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `modules/unimed/table-filters.ts`, `components/table-pagination.tsx`
 * - Consumido por: `agents/unimed-copart/page.tsx`
 *
 * CHANGELOG:
 * - [03/12/2026] v1.0.0: Criação (antes a tabela mostrava todas as linhas de uma vez).
 * =========================================================================================
 */

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { TablePagination } from "@/components/table-pagination";
import {
  DEFAULT_PAGE_SIZE,
  EMPTY_ANALYTIC_FILTERS,
  filterAnalyticRows,
  PAGE_SIZES,
  paginate,
  SITUACAO_FILTERS,
  STATUS_FILTERS,
  sumValues,
  type AnalyticFilters,
  type SituacaoFilter,
  type StatusFilter,
} from "@/modules/unimed/table-filters";
import {
  formatBrl,
  getSituacaoRmLabel,
  getStatusIntegracaoLabel,
  type UnimedStagingRow,
} from "@/services/unimed-agent.service";

interface AnalyticTableProps {
  rows: UnimedStagingRow[];
}

const field = "px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white";

export function AnalyticTable({ rows }: AnalyticTableProps) {
  const [filters, setFilters] = useState<AnalyticFilters>(EMPTY_ANALYTIC_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);

  const filtered = useMemo(() => filterAnalyticRows(rows, filters), [rows, filters]);
  const totalValue = useMemo(() => sumValues(filtered.map((row) => row.coparticipacao_valor)), [filtered]);
  const current = paginate(filtered, page, pageSize);
  const hasFilter = filters.search !== "" || filters.status !== "all" || filters.situacao !== "all";

  function update(next: Partial<AnalyticFilters>) {
    setFilters((prev) => ({ ...prev, ...next }));
    setPage(1);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={filters.search}
            onChange={(event) => update({ search: event.target.value })}
            placeholder="Buscar nome, chapa ou CPF"
            className={`${field} pl-8 w-64`}
          />
        </div>
        <select value={filters.status} onChange={(event) => update({ status: event.target.value as StatusFilter })} className={field}>
          {STATUS_FILTERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select value={filters.situacao} onChange={(event) => update({ situacao: event.target.value as SituacaoFilter })} className={field}>
          {SITUACAO_FILTERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {hasFilter && (
          <button
            type="button"
            onClick={() => update(EMPTY_ANALYTIC_FILTERS)}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <X className="h-3.5 w-3.5" />
            Limpar filtros
          </button>
        )}
        <span className="ml-auto text-xs text-slate-600">
          {filtered.length.toLocaleString("pt-BR")} linha(s) · <strong>{formatBrl(totalValue)}</strong>
          {hasFilter && ` (de ${rows.length.toLocaleString("pt-BR")})`}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-600 uppercase">
            <tr>
              <th className="p-2.5">Col.</th>
              <th className="p-2.5">Chapa</th>
              <th className="p-2.5">Situação RM</th>
              <th className="p-2.5">Dep.</th>
              <th className="p-2.5">Beneficiário</th>
              <th className="p-2.5">Evento</th>
              <th className="p-2.5 text-right">Valor</th>
              <th className="p-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {current.items.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="p-2.5">{r.erp_cod_empresa || "-"}</td>
                <td className="p-2.5 font-semibold">{r.erp_matricula || r.funcional_titular || "-"}</td>
                <td className="p-2.5">{getSituacaoRmLabel(r.erp_situac_fun)}</td>
                <td className="p-2.5">{r.erp_nro_depend ?? "-"}</td>
                <td className="p-2.5">
                  <div className="font-medium text-slate-900">{r.nome_usou || r.nome_titular}</div>
                  {r.motivo_erro && <div className="text-[11px] text-red-600 mt-0.5">{r.motivo_erro}</div>}
                </td>
                <td className="p-2.5">{r.erp_evento || "-"}</td>
                <td className="p-2.5 text-right font-semibold">{formatBrl(r.coparticipacao_valor)}</td>
                <td className="p-2.5">
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                    {getStatusIntegracaoLabel(r.status_integracao)}
                  </span>
                </td>
              </tr>
            ))}
            {current.items.length === 0 && (
              <tr>
                <td colSpan={8} className="p-6 text-center text-slate-500">
                  Nenhuma linha com esses filtros.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <TablePagination
        page={current.page}
        totalPages={current.totalPages}
        total={current.total}
        from={current.from}
        to={current.to}
        pageSize={pageSize}
        pageSizes={PAGE_SIZES}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </div>
  );
}
