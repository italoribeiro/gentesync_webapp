/**
 * =========================================================================================
 * ARQUIVO: src/modules/billing/pricing.ts
 * CAMADA:  Domain / Regra Pura (Preço Efetivo: Desconto e Cortesia)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    30/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Preço de uma cobrança pela DATA DE VENCIMENTO (decisões do usuário, 30/11/2026):
 * - Desconto vale para as cobranças com vencimento em [início, fim) (fim nulo = sem prazo).
 *   Em % acompanha o preço do plano (mudou o plano, muda o valor); em R$ é fixo.
 * - Um único desconto vale em cada data: o MAIOR (desconto do admin, campanha e cupom não se somam).
 * - Tipo `price` (campanha "o valor é X"): a cobrança sai pelo preço promocional.
 * - O Asaas não aceita cobrança abaixo de R$ 5,00: desconto que deixa o valor menor é recusado
 *   (para não cobrar, use cortesia).
 * - Cortesia: cobranças com vencimento antes do fim da cortesia não são cobradas.
 * Datas no formato `AAAA-MM-DD` (comparação por texto). Funções puras, sem I/O.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `lib/billing/pricing-sync.ts`, `lib/billing/charges.ts`, `lib/billing/checkout.ts`,
 *   `lib/admin/commercial.ts`, telas de cobrança e do painel
 *
 * CHANGELOG:
 * - [30/11/2026] v1.0.0: Criação.
 * - [01/12/2026] v1.1.0: Tipo `price` (preço promocional) e `bestDiscountOn` (vale só o maior desconto).
 * =========================================================================================
 */

/** Menor valor de cobrança aceito pelo Asaas (centavos). */
export const MIN_CHARGE_CENTS = 500;

export type DiscountKind = "percent" | "fixed" | "price";

export interface DiscountRule {
  id: string;
  kind: DiscountKind;
  percentOff: number | null;
  amountOffCents: number | null;
  /** Preço promocional (tipo `price`): a cobrança sai por este valor (nunca acima do preço do plano). */
  priceCents?: number | null;
  startsOn: string;
  endsOn: string | null;
  createdAt: string;
}

/**
 * Valor com desconto (sem limite mínimo; a validação do mínimo é feita por quem cria o desconto).
 */
export function discountedCents(listCents: number, rule: DiscountRule | null): number {
  if (!rule) return listCents;
  const value =
    rule.kind === "percent"
      ? Math.round(listCents * (1 - (rule.percentOff ?? 0) / 100))
      : rule.kind === "price"
        ? Math.min(listCents, rule.priceCents ?? listCents)
        : listCents - (rule.amountOffCents ?? 0);
  return Math.max(0, value);
}

/**
 * Desconto que vale numa data de vencimento (nulo se nenhum).
 */
export function activeDiscountOn(rules: readonly DiscountRule[], date: string): DiscountRule | null {
  const valid = rules.filter((rule) => rule.startsOn <= date && (rule.endsOn === null || date < rule.endsOn));
  if (valid.length === 0) return null;
  return [...valid].sort((a, b) =>
    a.startsOn === b.startsOn ? b.createdAt.localeCompare(a.createdAt) : b.startsOn.localeCompare(a.startsOn)
  )[0];
}

/**
 * O MAIOR desconto que vale numa data (o que deixa a cobrança mais barata). Desconto do admin,
 * campanha e cupom não se somam: vale só o maior (decisão do usuário, 01/12/2026).
 */
export function bestDiscountOn(
  listCents: number,
  rules: readonly DiscountRule[],
  date: string
): DiscountRule | null {
  const valid = rules.filter((rule) => rule.startsOn <= date && (rule.endsOn === null || date < rule.endsOn));
  if (valid.length === 0) return null;
  return [...valid].sort((a, b) => discountedCents(listCents, a) - discountedCents(listCents, b))[0];
}

/**
 * Preço de uma cobrança com vencimento em `date` (com o maior desconto que vale nessa data).
 */
export function priceOnDate(listCents: number, rules: readonly DiscountRule[], date: string): number {
  return discountedCents(listCents, bestDiscountOn(listCents, rules, date));
}

/**
 * Soma meses a uma data `AAAA-MM-DD` (último dia do mês quando o dia não existe).
 */
export function addMonthsToDate(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

export type DiscountSituation = "scheduled" | "active" | "ended";

/**
 * Situação do desconto numa data de referência (`AAAA-MM-DD`).
 */
export function discountSituation(rule: DiscountRule, today: string): DiscountSituation {
  if (rule.endsOn !== null && rule.endsOn <= today) return "ended";
  if (rule.startsOn > today) return "scheduled";
  return "active";
}

/**
 * A cortesia cobre uma data de vencimento?
 *
 * @param courtesyEndDate Primeiro dia SEM cortesia (`AAAA-MM-DD`), ou nulo
 */
export function courtesyCovers(courtesyEndDate: string | null, date: string): boolean {
  return courtesyEndDate !== null && date < courtesyEndDate;
}

/**
 * Validação do desconto contra o preço de tabela atual.
 *
 * @returns Mensagem de erro, ou nulo quando válido
 */
export function validateDiscount(
  listCents: number,
  kind: DiscountKind,
  value: number
): string | null {
  if (!Number.isFinite(value) || value <= 0) return "Informe um valor de desconto maior que zero.";
  if (kind === "percent" && value > 100) return "O desconto em % vai de 0,01 a 100.";
  if (kind !== "percent" && !Number.isInteger(value)) return "Valor em R$ inválido.";

  const result =
    kind === "percent"
      ? Math.round(listCents * (1 - value / 100))
      : kind === "price"
        ? Math.min(listCents, value)
        : listCents - value;

  if (result < MIN_CHARGE_CENTS) {
    return "Com esse desconto a cobrança ficaria abaixo de R$ 5,00 (mínimo do Asaas). Para não cobrar, use a cortesia.";
  }
  return null;
}
