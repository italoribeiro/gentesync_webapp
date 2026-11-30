/**
 * =========================================================================================
 * ARQUIVO: src/modules/unimed/plan-limit.ts
 * CAMADA:  Domain / Regra Pura (Limite de Vidas do Plano)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * O plano processa até `limite` VIDAS por ciclo de cobrança. Vida = pessoa (titular ou dependente)
 * que aparece com coparticipação nas faturas do ciclo, contada uma única vez no ciclo, somando
 * todas as faturas. Linhas excedentes ficam "Fora do plano" (status 9) e não são processadas.
 * - Identidade da vida (`lifeKey`): dígitos do CPF do titular + nome de quem usou (ou do titular,
 *   se vazio), sem acentos, em maiúsculas e com espaços simples. Dependentes não têm CPF próprio
 *   na planilha; por isso o nome entra na chave.
 * - Admissão na ORDEM DA PLANILHA. Uma vida já contada no ciclo (por outra fatura) não consome o
 *   limite de novo; todas as linhas de uma vida admitida são admitidas.
 * - `limite = null` significa sem limite (organização sem plano numérico, ex.: ativação manual).
 * - Ciclo (`cycleKey`): `P:<fim do período pago>` com assinatura; `M:<aaaa-mm>` sem assinatura;
 *   `FREE` na carga gratuita.
 * Funções puras (sem I/O), testáveis isoladamente.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Tabela: `plan_usage_lives` (migration 006)
 * - Consumido por: `src/lib/plan-usage.ts` (upload e readmissão)
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação (inclui o resumo e o texto do aviso de vidas fora do plano).
 * =========================================================================================
 */

/** Status de `unimed_staging.status_integracao` para a linha que passou do limite do plano. */
export const STATUS_OUT_OF_PLAN = 9;

/** Campos da linha da planilha usados para identificar a vida. */
export interface LifeSource {
  cpf_titular: string | null | undefined;
  nome_usou: string | null | undefined;
  nome_titular: string | null | undefined;
}

/**
 * Normaliza um nome para comparação: sem acentos, maiúsculas, só letras/dígitos e espaços simples.
 */
export function normalizePersonName(name: string | null | undefined): string {
  return (name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Chave da vida: `<dígitos do CPF do titular>|<nome normalizado de quem usou>`.
 */
export function lifeKey(row: LifeSource): string {
  const cpf = (row.cpf_titular ?? "").replace(/\D/g, "");
  const person = normalizePersonName(row.nome_usou) || normalizePersonName(row.nome_titular);
  return `${cpf}|${person}`;
}

export interface LifeAllocation {
  /** Índices (na ordem da planilha) das linhas admitidas. */
  admittedIndexes: number[];
  /** Índices das linhas fora do plano. */
  outOfPlanIndexes: number[];
  /** Vidas novas admitidas nesta fatura (ainda não contadas no ciclo). */
  newLives: string[];
  /** Vidas que já estavam contadas no ciclo e reapareceram nesta fatura. */
  reusedLives: string[];
  /** Vidas distintas que ficaram fora do plano. */
  outOfPlanLives: string[];
  /** Vidas contadas no ciclo antes desta fatura. */
  usedBefore: number;
  /** Vidas contadas no ciclo depois desta fatura. */
  usedAfter: number;
  limit: number | null;
}

/**
 * Decide quais linhas entram no plano.
 *
 * @param rows Linhas da fatura, na ordem da planilha
 * @param alreadyCounted Vidas já contadas no ciclo (de outras faturas)
 * @param limit Limite de vidas do ciclo; `null` = sem limite
 */
export function allocateLives(
  rows: readonly LifeSource[],
  alreadyCounted: ReadonlySet<string>,
  limit: number | null
): LifeAllocation {
  const admittedLives = new Set<string>();
  const rejectedLives = new Set<string>();
  const newLives: string[] = [];
  const reusedLives: string[] = [];
  const admittedIndexes: number[] = [];
  const outOfPlanIndexes: number[] = [];
  let used = alreadyCounted.size;

  rows.forEach((row, index) => {
    const key = lifeKey(row);

    if (admittedLives.has(key)) {
      admittedIndexes.push(index);
      return;
    }

    if (rejectedLives.has(key)) {
      outOfPlanIndexes.push(index);
      return;
    }

    if (alreadyCounted.has(key)) {
      admittedLives.add(key);
      reusedLives.push(key);
      admittedIndexes.push(index);
      return;
    }

    if (limit === null || used < limit) {
      used += 1;
      admittedLives.add(key);
      newLives.push(key);
      admittedIndexes.push(index);
      return;
    }

    rejectedLives.add(key);
    outOfPlanIndexes.push(index);
  });

  return {
    admittedIndexes,
    outOfPlanIndexes,
    newLives,
    reusedLives,
    outOfPlanLives: [...rejectedLives],
    usedBefore: alreadyCounted.size,
    usedAfter: used,
    limit,
  };
}

/**
 * Chave do ciclo de contagem.
 *
 * @param freeLoad A carga é a gratuita
 * @param currentPeriodEnd Fim do período pago da assinatura (ISO), quando houver
 * @param now Data de referência (obrigatória: regra pura não lê o relógio)
 */
export function cycleKeyFor(
  freeLoad: boolean,
  currentPeriodEnd: string | null,
  now: Date
): string {
  if (freeLoad) return "FREE";
  if (currentPeriodEnd) return `P:${currentPeriodEnd.slice(0, 10)}`;
  const saoPaulo = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  return `M:${saoPaulo.toISOString().slice(0, 7)}`;
}

/** Resumo do limite devolvido pelo upload (`plano` na resposta da rota). */
export interface UploadPlanSummary {
  origem: "free" | "plan" | "unlimited";
  limite: number | null;
  vidasUsadasNoCiclo: number;
  vidasNovasAdmitidas: number;
  vidasJaContadas: number;
  vidasForaDoPlano: number;
  linhasForaDoPlano: number;
}

/**
 * Conta as linhas e as vidas distintas fora do plano em um conjunto de linhas da staging.
 */
export function summarizeOutOfPlan(
  rows: readonly (LifeSource & { status_integracao: number })[]
): { rows: number; lives: number } {
  const out = rows.filter((row) => row.status_integracao === STATUS_OUT_OF_PLAN);
  return { rows: out.length, lives: new Set(out.map(lifeKey)).size };
}

/**
 * Texto do aviso de vidas fora do plano (nulo quando não há).
 *
 * @param outOfPlan Linhas e vidas fora do plano na fatura aberta
 * @param upload Resumo do último upload, quando a fatura acabou de ser importada
 */
export function outOfPlanMessage(
  outOfPlan: { rows: number; lives: number },
  upload: UploadPlanSummary | null
): { title: string; text: string } | null {
  if (outOfPlan.rows === 0) return null;

  const vidas = outOfPlan.lives === 1 ? "1 vida" : `${outOfPlan.lives} vidas`;
  const linhas = outOfPlan.rows === 1 ? "1 lançamento" : `${outOfPlan.rows} lançamentos`;
  const scope =
    upload?.origem === "free"
      ? `A carga gratuita processa até ${upload.limite} vidas.`
      : upload?.limite
        ? `Seu plano processa até ${upload.limite} vidas por ciclo de cobrança e ${upload.vidasUsadasNoCiclo} já foram usadas.`
        : "O limite de vidas do plano foi atingido neste ciclo de cobrança.";

  return {
    title: `${vidas} fora do plano (${linhas})`,
    text:
      `${scope} Esses lançamentos ficam com o status "Fora do plano" e não serão enviados ao RM. ` +
      "Eles voltam a ser processados automaticamente ao contratar um plano maior ou no próximo ciclo.",
  };
}