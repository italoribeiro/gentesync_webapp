/**
 * =========================================================================================
 * ARQUIVO: src/components/data-table.tsx
 * CAMADA:  Presentation / UI Widget (Compartilhado)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Tabela simples a partir de uma lista de colunas (`header`, `render`, alinhamento) e de linhas.
 * Mostra `emptyText` quando não há linhas. Somente apresentação: não conhece regras de negócio.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: telas do painel de administração (`src/app/admin/**`)
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação do widget DataTable.
 * =========================================================================================
 */

import type { ReactNode } from "react";

export interface DataTableColumn<T> {
  header: string;
  render: (row: T) => ReactNode;
  align?: "left" | "right";
  className?: string;
}

interface DataTableProps<T> {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T, index: number) => string;
  emptyText?: string;
}

export function DataTable<T>({ columns, rows, rowKey, emptyText = "Nada para mostrar." }: DataTableProps<T>) {
  if (rows.length === 0) {
    return <p className="px-5 py-6 text-sm text-slate-500">{emptyText}</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500">
          <tr>
            {columns.map((column) => (
              <th
                key={column.header}
                className={`px-5 py-3 font-semibold whitespace-nowrap ${column.align === "right" ? "text-right" : ""}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row, index) => (
            <tr key={rowKey(row, index)} className="align-top">
              {columns.map((column) => (
                <td
                  key={column.header}
                  className={`px-5 py-3 text-slate-700 ${column.align === "right" ? "text-right" : ""} ${column.className ?? ""}`}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
