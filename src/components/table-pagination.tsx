/**
 * =========================================================================================
 * ARQUIVO: src/components/table-pagination.tsx
 * CAMADA:  Presentation / Widget compartilhado (Paginação de tabelas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    03/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Rodapé de tabela: "1–50 de 3.413", linhas por página e navegação (primeira, anterior, próxima,
 * última). Somente apresentação: o recorte vem de `paginate` (`modules/unimed/table-filters.ts`).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `agents/unimed-copart/components/{AnalyticTable,PreviewTable}.tsx`
 *
 * CHANGELOG:
 * - [03/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

interface TablePaginationProps {
  page: number;
  totalPages: number;
  total: number;
  from: number;
  to: number;
  pageSize: number;
  pageSizes: readonly number[];
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

const navButton =
  "inline-flex items-center justify-center h-7 w-7 rounded-md border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:hover:bg-white";

export function TablePagination({
  page,
  totalPages,
  total,
  from,
  to,
  pageSize,
  pageSizes,
  onPageChange,
  onPageSizeChange,
}: TablePaginationProps) {
  const fmt = (value: number) => value.toLocaleString("pt-BR");

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 text-xs text-slate-600">
      <span>
        {total === 0 ? "Nenhuma linha" : `${fmt(from)}–${fmt(to)} de ${fmt(total)}`}
      </span>

      <div className="flex items-center gap-3">
        <label className="inline-flex items-center gap-1.5">
          Linhas por página
          <select
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
            className="px-2 py-1 border border-slate-300 rounded-md bg-white"
          >
            {pageSizes.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center gap-1">
          <button type="button" className={navButton} disabled={page <= 1} onClick={() => onPageChange(1)} title="Primeira página">
            <ChevronsLeft className="h-3.5 w-3.5" />
          </button>
          <button type="button" className={navButton} disabled={page <= 1} onClick={() => onPageChange(page - 1)} title="Página anterior">
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="px-2 tabular-nums">
            {fmt(page)} / {fmt(totalPages)}
          </span>
          <button type="button" className={navButton} disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} title="Próxima página">
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button type="button" className={navButton} disabled={page >= totalPages} onClick={() => onPageChange(totalPages)} title="Última página">
            <ChevronsRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
