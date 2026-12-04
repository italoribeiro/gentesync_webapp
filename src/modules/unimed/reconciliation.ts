/**
 * =========================================================================================
 * ARQUIVO: src/modules/unimed/reconciliation.ts
 * CAMADA:  Domain / Agente Unimed (Painel de conciliação do lote)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    03/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO (pedido do Italo, 03/12/2026):
 * Quatro totais do lote, em qualquer etapa da esteira:
 * 1. Base do lote: todas as linhas importadas.
 * 2. Agrupado Histórico RM: linhas que seguem para a folha (status 2, 5, 6, 7, 8: auditadas e não
 *    terminais), consolidadas como o envio de histórico (coligada + chapa + dependente + evento).
 * 3. Agrupado Envelope: as mesmas linhas, consolidadas como o envelope (coligada + chapa + evento).
 * 4. Conciliação: Base − Histórico, explicada pelas linhas que não seguem para a folha (status 1
 *    aguardando auditoria, 3 demitido, 4 não localizado no RM, 9 fora do plano). Histórico e
 *    Envelope consolidam as mesmas linhas: diferença entre eles é erro e aparece como divergência.
 * Situações: "Aguardando auditoria" (nada auditado), "Conciliado" (base = histórico = envelope),
 * "Diferença explicada" (só as exclusões acima) e "Divergência" (sobra sem explicação).
 * Valores em centavos. Função pura.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `agents/unimed-copart/components/ReconciliationPanel.tsx`
 *
 * CHANGELOG:
 * - [03/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

/** Status que seguem para a folha (histórico e envelope). */
export const FLOW_STATUSES: readonly number[] = [2, 5, 6, 7, 8];

/** Linhas que não seguem para a folha, na ordem em que aparecem na explicação. */
export const EXCLUSIONS = [
  { status: 1, label: "Aguardando auditoria" },
  { status: 3, label: "Demitidos" },
  { status: 4, label: "Não localizados no RM" },
  { status: 9, label: "Fora do plano" },
] as const;

export interface ReconRow {
  status_integracao: number;
  coparticipacao_valor: number;
}

export interface ReconGroup {
  valorTotal: number;
}

export type ReconState = "awaiting" | "reconciled" | "explained" | "divergent";

export interface ReconExclusion {
  label: string;
  count: number;
  cents: number;
}

export interface Reconciliation {
  base: { count: number; cents: number };
  history: { groups: number; cents: number };
  envelope: { groups: number; cents: number };
  /** Base − Histórico. */
  differenceCents: number;
  /** Histórico − Envelope (deve ser 0). */
  historyEnvelopeCents: number;
  /** Parte da diferença que não é explicada pelas exclusões. */
  unexplainedCents: number;
  exclusions: ReconExclusion[];
  state: ReconState;
}

const toCents = (value: number) => Math.round((Number(value) || 0) * 100);

/**
 * Calcula a conciliação a partir das linhas do lote e das consolidações (de `FLOW_STATUSES`).
 */
export function reconcileBatch(
  rows: readonly ReconRow[],
  historyGroups: readonly ReconGroup[],
  envelopeGroups: readonly ReconGroup[]
): Reconciliation {
  const base = { count: rows.length, cents: rows.reduce((acc, row) => acc + toCents(row.coparticipacao_valor), 0) };
  const history = { groups: historyGroups.length, cents: historyGroups.reduce((acc, g) => acc + toCents(g.valorTotal), 0) };
  const envelope = { groups: envelopeGroups.length, cents: envelopeGroups.reduce((acc, g) => acc + toCents(g.valorTotal), 0) };

  const exclusions = EXCLUSIONS.map(({ status, label }) => {
    const matching = rows.filter((row) => row.status_integracao === status);
    return { label, count: matching.length, cents: matching.reduce((acc, row) => acc + toCents(row.coparticipacao_valor), 0) };
  }).filter((item) => item.count > 0);

  const differenceCents = base.cents - history.cents;
  const historyEnvelopeCents = history.cents - envelope.cents;
  const explainedCents = exclusions.reduce((acc, item) => acc + item.cents, 0);
  const unexplainedCents = differenceCents - explainedCents;
  const flowRows = rows.filter((row) => FLOW_STATUSES.includes(row.status_integracao)).length;

  let state: ReconState;
  if (historyEnvelopeCents !== 0 || unexplainedCents !== 0) state = "divergent";
  else if (flowRows === 0 && rows.length > 0) state = "awaiting";
  else if (differenceCents === 0) state = "reconciled";
  else state = "explained";

  return { base, history, envelope, differenceCents, historyEnvelopeCents, unexplainedCents, exclusions, state };
}
