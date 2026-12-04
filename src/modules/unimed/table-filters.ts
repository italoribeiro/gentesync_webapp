/**
 * =========================================================================================
 * ARQUIVO: src/modules/unimed/table-filters.ts
 * CAMADA:  Domain / Agente Unimed (Filtros e paginação das tabelas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    03/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Faturas reais têm milhares de linhas; as tabelas do agente (Analítica e Sintéticas de Histórico e
 * Envelope) mostram uma página por vez, com filtros:
 * - Analítica: busca (nome, chapa, CPF, motivo do erro), status da esteira e situação no RM.
 * - Sintéticas: busca (chapa, coligada) e evento.
 * Os totais (quantidade e valor) são sempre do resultado filtrado, não só da página. Funções puras;
 * o Kanban não usa (já agrupa por etapa).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `agents/unimed-copart/components/{AnalyticTable,PreviewTable}.tsx`
 *
 * CHANGELOG:
 * - [03/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

/** Tamanhos de página oferecidos. */
export const PAGE_SIZES = [25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 50;

export interface Page<T> {
  items: T[];
  /** Página atual (1 em diante), já limitada ao total. */
  page: number;
  totalPages: number;
  total: number;
  /** Posição da primeira e da última linha mostradas (1 em diante; 0 sem linhas). */
  from: number;
  to: number;
}

/**
 * Recorta a página pedida (páginas fora do intervalo caem na primeira ou na última).
 */
export function paginate<T>(items: readonly T[], page: number, pageSize: number): Page<T> {
  const size = Math.max(1, Math.floor(pageSize));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, Math.floor(page)), totalPages);
  const start = (current - 1) * size;
  const slice = items.slice(start, start + size);
  return {
    items: slice,
    page: current,
    totalPages,
    total,
    from: total === 0 ? 0 : start + 1,
    to: start + slice.length,
  };
}

/** Texto de busca normalizado: minúsculas, sem acentos e sem espaços nas pontas. */
export function normalizeSearch(text: string | null | undefined): string {
  return (text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Soma em centavos (evita erro de ponto flutuante) e devolve em reais. */
export function sumValues(values: readonly number[]): number {
  return values.reduce((acc, value) => acc + Math.round((Number(value) || 0) * 100), 0) / 100;
}

// ----------------------------------------------------------------------------- Analítica

/** Grupos de status oferecidos no filtro (valores de `status_integracao`). */
export const STATUS_FILTERS = [
  { value: "all", label: "Todos os status", statuses: null },
  { value: "1", label: "1. Planilha (Cru)", statuses: [1] },
  { value: "2", label: "2. Válido RM", statuses: [2] },
  { value: "3", label: "3. Alerta Demitido", statuses: [3] },
  { value: "4", label: "4. Erro Auditoria", statuses: [4] },
  { value: "5", label: "5. Histórico OK", statuses: [5] },
  { value: "6", label: "6. Erro Histórico", statuses: [6] },
  { value: "7", label: "7. Envelope OK", statuses: [7] },
  { value: "8", label: "8. Erro Envelope", statuses: [8] },
  { value: "9", label: "9. Fora do Plano", statuses: [9] },
  { value: "errors", label: "Todos os erros (4, 6, 8)", statuses: [4, 6, 8] },
] as const;

export type StatusFilter = (typeof STATUS_FILTERS)[number]["value"];

/** Situação no RM (`erp_situac_fun`); "none" = ainda não auditado ou não encontrado. */
export const SITUACAO_FILTERS = [
  { value: "all", label: "Todas as situações" },
  { value: "A", label: "Ativo" },
  { value: "F", label: "Férias" },
  { value: "afastado", label: "Afastados" },
  { value: "D", label: "Demitido" },
  { value: "none", label: "Sem situação (não auditado)" },
] as const;

export type SituacaoFilter = (typeof SITUACAO_FILTERS)[number]["value"];

const AFASTADOS = new Set(["P", "T", "E", "L", "I"]);

export interface AnalyticRowLike {
  cpf_titular: string;
  funcional_titular: string | null;
  nome_titular: string | null;
  nome_usou: string | null;
  erp_matricula: string | null;
  erp_situac_fun: string | null;
  status_integracao: number;
  motivo_erro: string | null;
  coparticipacao_valor: number;
}

export interface AnalyticFilters {
  search: string;
  status: StatusFilter;
  situacao: SituacaoFilter;
}

export const EMPTY_ANALYTIC_FILTERS: AnalyticFilters = { search: "", status: "all", situacao: "all" };

function matchesSituacao(code: string | null, filter: SituacaoFilter): boolean {
  if (filter === "all") return true;
  const sit = code?.trim().toUpperCase() ?? "";
  if (filter === "none") return sit === "";
  if (filter === "afastado") return AFASTADOS.has(sit);
  return sit === filter;
}

/**
 * Linhas da Analítica que atendem aos filtros (na ordem original).
 */
export function filterAnalyticRows<T extends AnalyticRowLike>(rows: readonly T[], filters: AnalyticFilters): T[] {
  const term = normalizeSearch(filters.search);
  const digits = term.replace(/\D/g, "");
  const statuses = STATUS_FILTERS.find((option) => option.value === filters.status)?.statuses ?? null;

  return rows.filter((row) => {
    if (statuses && !(statuses as readonly number[]).includes(row.status_integracao)) return false;
    if (!matchesSituacao(row.erp_situac_fun, filters.situacao)) return false;
    if (!term) return true;

    const text = normalizeSearch(
      [row.nome_usou, row.nome_titular, row.erp_matricula, row.funcional_titular, row.motivo_erro].join(" ")
    );
    if (text.includes(term)) return true;
    // CPF: busca só pelos dígitos (aceita com ou sem pontuação).
    return digits.length >= 3 && row.cpf_titular.replace(/\D/g, "").includes(digits);
  });
}

// ----------------------------------------------------------------------------- Sintéticas

export interface PreviewRowLike {
  coligada: string;
  chapa: string;
  evento: string;
  valorTotal: number;
}

export interface PreviewFilters {
  search: string;
  /** Código do evento ou "all". */
  evento: string;
}

export const EMPTY_PREVIEW_FILTERS: PreviewFilters = { search: "", evento: "all" };

/** Eventos distintos das linhas consolidadas (para o filtro), em ordem. */
export function distinctEvents(rows: readonly PreviewRowLike[]): string[] {
  return [...new Set(rows.map((row) => row.evento).filter(Boolean))].sort();
}

/**
 * Linhas consolidadas que atendem aos filtros.
 */
export function filterPreviewRows<T extends PreviewRowLike>(rows: readonly T[], filters: PreviewFilters): T[] {
  const term = normalizeSearch(filters.search);
  return rows.filter((row) => {
    if (filters.evento !== "all" && row.evento !== filters.evento) return false;
    if (!term) return true;
    return normalizeSearch(`${row.chapa} ${row.coligada}`).includes(term);
  });
}
