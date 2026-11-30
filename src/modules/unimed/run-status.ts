/**
 * =========================================================================================
 * ARQUIVO: src/modules/unimed/run-status.ts
 * CAMADA:  Domain / Business Rules (Status da Execução do Agente Unimed)
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Deriva o status de uma execução (`agent_runs.status`) a partir da contagem de linhas da
 * staging por `status_integracao` (1 a 9). Função pura, sem I/O. A derivação a partir dos
 * dados evita divergência entre o status da execução e o das linhas.
 *
 * Ordem de decisão:
 * 1. `completed`:      há linhas lançadas no envelope (7) e nada pendente ou com erro
 *                      reprocessável (status 1, 2, 5, 6 e 8). Mesma definição de conclusão
 *                      usada pela carga grátis. Linhas 3 (demitido) e 4 (não localizado no RM)
 *                      são terminais e não impedem a conclusão; 9 (fora do plano) também não.
 * 2. `error`:          há erro de histórico (6) ou de envelope (8), ou todas as linhas
 *                      foram rejeitadas na auditoria (só status 4: nada avançou).
 * 3. `history_synced`: há linhas com histórico gravado (5) ou já no envelope (7).
 * 4. `audited`:        auditoria concluída (nada em 1) e há linhas válidas (2) ou alerta (3).
 * 5. `uploaded`:       demais casos (ex.: ainda há linhas a auditar).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por:
 *     - `src/lib/agent-runs.ts` (`refreshAgentRunStatus`)
 * - Mantém coerência com:
 *     - `finalizeFreeLoadIfDone` em `src/lib/subscription-guard.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.1.0: Status 9 ("Fora do plano") não impede a conclusão nem gera "error".
 * - [28/11/2026] v1.0.0: Criação da derivação de status da execução.
 * - [28/11/2026] v1.0.1: Execução com todas as linhas não localizadas no RM passa a ser `error`.
 * =========================================================================================
 */

/** Valores aceitos em `agent_runs.status` (ver migration 002). */
export type AgentRunStatus =
  | "uploaded"
  | "audited"
  | "history_synced"
  | "completed"
  | "error";

/** Quantidade de linhas por `status_integracao` (chaves 1 a 9). */
export type StagingStatusCounts = Readonly<Record<number, number>>;

/**
 * Deriva o status da execução a partir da contagem por status das linhas.
 */
export function deriveRunStatus(counts: StagingStatusCounts): AgentRunStatus {
  const c = (status: number) => counts[status] ?? 0;

  const pendingOrRetryable = c(1) + c(2) + c(5) + c(6) + c(8);

  if (c(7) > 0 && pendingOrRetryable === 0) return "completed";
  // Status 9 ("Fora do plano") não bloqueia a conclusão: a linha volta a 1 se for readmitida.
  const otherThanNotFound = c(1) + c(2) + c(3) + c(5) + c(7) + c(9);
  if (c(6) + c(8) > 0 || (c(4) > 0 && otherThanNotFound === 0)) return "error";
  if (c(5) + c(7) > 0) return "history_synced";
  if (c(1) === 0 && c(2) + c(3) > 0) return "audited";
  return "uploaded";
}
