/**
 * =========================================================================================
 * ARQUIVO: src/lib/async-pool.ts
 * CAMADA:  Core / Utilitário (Concorrência limitada)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    03/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Executa uma tarefa assíncrona para cada item com no máximo `limit` ao mesmo tempo (ex.: consultas
 * ao TOTVS RM sem sobrecarregar o servidor do cliente). Devolve os resultados na ordem dos itens;
 * a primeira falha interrompe (quem chama trata os erros por item, se quiser continuar).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `api/agents/unimed/audit-chunk/route.ts`
 *
 * CHANGELOG:
 * - [03/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  async function worker(): Promise<void> {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index], index);
    }
  }

  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, () => worker());
  await Promise.all(workers);
  return results;
}
