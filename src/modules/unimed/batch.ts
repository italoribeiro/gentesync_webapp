/**
 * =========================================================================================
 * ARQUIVO: src/modules/unimed/batch.ts
 * CAMADA:  Domain / Agente Unimed (Lotes de importação)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    03/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO (decisões de 03/12/2026):
 * Cada importação é um LOTE (o número do contrato se repete todo mês). Regras puras:
 * - Competência = mês da fatura, informado no upload (`AAAA-MM`), guardado como o 1º dia do mês.
 *   Sugestão: o mês no nome do arquivo ("SEBRAE CE 11.2026.CSV" → 2026-11); senão, o mês atual.
 * - Rótulo: "Contrato 51994042060 · Lote 3 · Novembro/26" (competência "não informada" nos lotes
 *   antigos).
 * - A competência da folha (Ano/Mês Comp.) vem preenchida com o mesmo mês do lote.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `api/agents/unimed/{upload,staging}`, `modules/dashboard/summary.service.ts`,
 *   `agents/unimed-copart/page.tsx` e componentes
 *
 * CHANGELOG:
 * - [03/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

const MONTHS = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
] as const;

/** `AAAA-MM` válido (mês 01 a 12, ano 2000 a 2099). */
export function isCompetenceInput(value: string | null | undefined): value is string {
  return /^20\d{2}-(0[1-9]|1[0-2])$/.test(value ?? "");
}

/** `AAAA-MM` → data do 1º dia do mês (`AAAA-MM-01`), como o banco guarda. */
export function competenceToDate(value: string): string {
  return `${value}-01`;
}

/** `AAAA-MM-DD` (ou `AAAA-MM`) → `AAAA-MM`; nulo se vazio ou inválido. */
export function competenceOf(date: string | null | undefined): string | null {
  const month = (date ?? "").slice(0, 7);
  return isCompetenceInput(month) ? month : null;
}

/** "Novembro/26" (ou "não informada"). */
export function formatCompetence(date: string | null | undefined): string {
  const month = competenceOf(date);
  if (!month) return "competência não informada";
  const [year, mm] = month.split("-");
  return `${MONTHS[Number(mm) - 1]}/${year.slice(2)}`;
}

/** Ano e mês numéricos da competência (para preencher a folha); nulo se não informada. */
export function competenceParts(date: string | null | undefined): { year: number; month: number } | null {
  const month = competenceOf(date);
  if (!month) return null;
  const [year, mm] = month.split("-");
  return { year: Number(year), month: Number(mm) };
}

/**
 * Sugestão de competência pelo nome do arquivo ("11.2026", "11-2026", "2026-11", "11_2026"...).
 * Sem mês reconhecível no nome, usa o mês de `today` (`AAAA-MM-DD`).
 */
export function suggestCompetence(fileName: string | null | undefined, today: string): string {
  const name = fileName ?? "";
  const monthYear = name.match(/(?:^|[^\d])(0[1-9]|1[0-2])[.\-_/ ](20\d{2})(?!\d)/);
  if (monthYear) return `${monthYear[2]}-${monthYear[1]}`;
  const yearMonth = name.match(/(?:^|[^\d])(20\d{2})[.\-_/ ](0[1-9]|1[0-2])(?!\d)/);
  if (yearMonth) return `${yearMonth[1]}-${yearMonth[2]}`;
  return today.slice(0, 7);
}

export interface BatchLabelInput {
  contractNumber: string | null;
  batchNumber: number | null;
  competence: string | null;
}

/** "Contrato 51994042060 · Lote 3 · Novembro/26". */
export function batchLabel(batch: BatchLabelInput): string {
  const parts = [
    batch.contractNumber ? `Contrato ${batch.contractNumber}` : "Contrato não identificado",
    batch.batchNumber ? `Lote ${batch.batchNumber}` : "Lote sem número",
    formatCompetence(batch.competence),
  ];
  return parts.join(" · ");
}
