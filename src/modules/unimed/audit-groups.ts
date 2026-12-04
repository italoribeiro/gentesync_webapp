/**
 * =========================================================================================
 * ARQUIVO: src/modules/unimed/audit-groups.ts
 * CAMADA:  Domain / Agente Unimed (Agrupamento da auditoria por pessoa)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    03/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * A consulta de auditoria no TOTVS RM recebe CHAPA + NOME (sentença `IR_ASU_003`). Uma fatura tem
 * várias linhas por pessoa (uma por procedimento): no lote do SEBRAE, 3.413 linhas e só 278 pares
 * chapa + nome. Antes a auditoria consultava o RM uma vez por LINHA (92% das consultas repetidas);
 * agora consulta uma vez por PESSOA e aplica a mesma resposta a todas as linhas dela. O resultado
 * é idêntico, porque a pergunta ao RM é a mesma.
 * - O nome da busca segue a regra anterior: quem usou (`nome_usou`), senão o titular.
 * - Linhas sem chapa formam um grupo próprio, que não consulta o RM (vira erro de auditoria).
 * - A ordem dos grupos é a da primeira linha de cada pessoa na planilha (ordem de `id`).
 * Função pura.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `api/agents/unimed/audit-chunk/route.ts`
 *
 * CHANGELOG:
 * - [03/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

export interface AuditRowLike {
  id: number;
  funcional_titular: string | null;
  nome_usou: string | null;
  nome_titular: string | null;
}

export interface AuditLookupGroup {
  /** Chave da pessoa (`chapa|nome`); vazia quando falta a chapa. */
  key: string;
  /** Chapa enviada ao RM (vazia = sem chapa na planilha). */
  chapa: string;
  /** Nome enviado ao RM. */
  nome: string;
  /** Linhas do staging que recebem o resultado desta consulta. */
  ids: number[];
}

/** Nome usado na consulta: quem usou o plano; sem ele, o titular. */
export function lookupName(row: Pick<AuditRowLike, "nome_usou" | "nome_titular">): string {
  const usou = row.nome_usou?.trim();
  return usou ? usou : row.nome_titular?.trim() || "";
}

/**
 * Agrupa as linhas pendentes por pessoa (chapa + nome), na ordem da primeira aparição.
 */
export function groupAuditLookups(rows: readonly AuditRowLike[]): AuditLookupGroup[] {
  const groups = new Map<string, AuditLookupGroup>();

  for (const row of rows) {
    const chapa = row.funcional_titular?.trim() ?? "";
    const nome = lookupName(row);
    const key = chapa ? `${chapa}|${nome}` : "";
    const group = groups.get(key);
    if (group) group.ids.push(row.id);
    else groups.set(key, { key, chapa, nome, ids: [row.id] });
  }

  return [...groups.values()];
}
