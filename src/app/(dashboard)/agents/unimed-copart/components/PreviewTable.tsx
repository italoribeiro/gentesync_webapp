"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/agents/unimed-copart/components/PreviewTable.tsx
 * CAMADA:  Presentation / Agente Unimed (Sintéticas de Histórico e Envelope)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    03/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Prévia consolidada (Map-Reduce) que será enviada ao RM, com busca (chapa, coligada), filtro por
 * evento, totais do resultado filtrado e paginação. O botão de envio continua na página e envia a
 * prévia inteira (os filtros só mudam a visualização).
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
  distinctEvents,
  EMPTY_PREVIEW_FILTERS,
  filterPreviewRows,
  PAGE_SIZES,
  paginate,
  sumValues,
  type PreviewFilters,
} from "@/modules/unimed/table-filters";
import { formatBrl, type SyntheticPreviewRow } from "@/services/unimed-agent.service";

interface PreviewTableProps {
  rows: SyntheticPreviewRow[];
  /** Histórico mostra a coluna Dependente; o envelope consolida por chapa. */
  showDependente: boolean;
}

const field = "px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white";

export function PreviewTable({ rows, showDependente }: PreviewTableProps) {
  const [filters, setFilters] = useState<PreviewFilters>(EMPTY_PREVIEW_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);

  const events = useMemo(() => distinctEvents(rows), [rows]);
  const filtered = useMemo(() => filterPreviewRows(rows, filters), [rows, filters]);
  const totalValue = useMemo(() => sumValues(filtered.map((row) => row.valorTotal)), [filtered]);
  const totalLines = useMemo(() => filtered.reduce((acc, row) => acc + row.qtdLinhas, 0), [filtered]);
  const current = paginate(filtered, page, pageSize);
  const hasFilter = filters.search !== "" || filters.evento !== "all";

  function update(next: Partial<PreviewFilters>) {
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
            placeholder="Buscar chapa ou coligada"
            className={`${field} pl-8 w-56`}
          />
        </div>
        <select value={filters.evento} onChange={(event) => update({ evento: event.target.value })} className={field}>
          <option value="all">Todos os eventos</option>
          {events.map((evento) => (
            <option key={evento} value={evento}>
              Evento {evento}
            </option>
          ))}
        </select>
        {hasFilter && (
          <button
            type="button"
            onClick={() => update(EMPTY_PREVIEW_FILTERS)}
            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <X className="h-3.5 w-3.5" />
            Limpar filtros
          </button>
        )}
        <span className="ml-auto text-xs text-slate-600">
          {filtered.length.toLocaleString("pt-BR")} lançamento(s) de {totalLines.toLocaleString("pt-BR")} linha(s) ·{" "}
          <strong>{formatBrl(totalValue)}</strong>
          {hasFilter && ` (de ${rows.length.toLocaleString("pt-BR")})`}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-600 uppercase">
            <tr>
              <th className="p-2.5">Coligada</th>
              <th className="p-2.5">Chapa</th>
              {showDependente && <th className="p-2.5">Dependente</th>}
              <th className="p-2.5">Evento RM</th>
              <th className="p-2.5 text-center">Linhas Agrupadas</th>
              <th className="p-2.5 text-right">Valor Consolidado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {current.items.map((row) => (
              <tr key={row.chave}>
                <td className="p-2.5 font-semibold">{row.coligada}</td>
                <td className="p-2.5 font-semibold">{row.chapa}</td>
                {showDependente && <td className="p-2.5">{row.dependente}</td>}
                <td className="p-2.5">{row.evento}</td>
                <td className="p-2.5 text-center">{row.qtdLinhas}</td>
                <td className="p-2.5 text-right font-bold text-emerald-700">{formatBrl(row.valorTotal)}</td>
              </tr>
            ))}
            {current.items.length === 0 && (
              <tr>
                <td colSpan={showDependente ? 6 : 5} className="p-6 text-center text-slate-500">
                  {rows.length === 0 ? "Nada para enviar nesta etapa." : "Nenhum lançamento com esses filtros."}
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
