/**
 * =========================================================================================
 * ARQUIVO: src/modules/billing/coupons.ts
 * CAMADA:  Domain / Regra Pura (Cupons de Desconto)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO (decisões do usuário, 01/12/2026):
 * - Cupom vale só na PRIMEIRA assinatura da empresa (nunca teve cobrança confirmada).
 * - Precisa estar ativo, dentro da validade (de/até, inclusive), valer para o plano escolhido
 *   (lista de planos vazia = todos) e ter usos disponíveis; um uso por empresa.
 * - O código é comparado sem diferença de maiúsculas/minúsculas e sem espaços.
 * - Cupom e campanha não se somam: a regra de preço usa o maior desconto.
 * Funções puras (sem I/O).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `lib/billing/offers.ts`, `lib/admin/coupons.ts`, telas de cobrança e do painel
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

export interface CouponRule {
  id: string;
  code: string;
  kind: "percent" | "fixed";
  percentOff: number | null;
  amountOffCents: number | null;
  planIds: string[] | null;
  validFrom: string;
  /** Último dia de validade (inclusive); nulo = sem fim. */
  validUntil: string | null;
  maxRedemptions: number | null;
  /** Meses de desconto; nulo = sem prazo. */
  durationMonths: number | null;
  isActive: boolean;
}

/** Código normalizado: maiúsculas, sem espaços. */
export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

/** O código tem formato aceito (3 a 40 letras, números, `-` ou `_`)? */
export function isValidCouponCode(code: string): boolean {
  return /^[A-Z0-9_-]{3,40}$/.test(code);
}

/**
 * Motivo de o cupom não poder ser usado (nulo quando pode).
 */
export function couponProblem(
  coupon: CouponRule | null,
  context: {
    today: string;
    planId: string;
    redemptions: number;
    alreadyRedeemedByCompany: boolean;
    companyHasPaidBefore: boolean;
  }
): string | null {
  if (!coupon) return "Cupom não encontrado.";
  if (!coupon.isActive) return "Este cupom não está disponível.";
  if (context.companyHasPaidBefore) return "Cupom vale só na primeira assinatura.";
  if (coupon.validFrom > context.today) return "Este cupom ainda não está valendo.";
  if (coupon.validUntil !== null && coupon.validUntil < context.today) return "Este cupom expirou.";
  if (coupon.planIds !== null && coupon.planIds.length > 0 && !coupon.planIds.includes(context.planId)) {
    return "Este cupom não vale para o plano escolhido.";
  }
  if (context.alreadyRedeemedByCompany) return "Sua empresa já usou este cupom.";
  if (coupon.maxRedemptions !== null && context.redemptions >= coupon.maxRedemptions) {
    return "Este cupom atingiu o limite de usos.";
  }
  return null;
}

/** "20% por 3 meses", "R$ 30,00 sem prazo". */
export function couponOfferLabel(coupon: Pick<CouponRule, "kind" | "percentOff" | "amountOffCents" | "durationMonths">): string {
  const value =
    coupon.kind === "percent"
      ? `${(coupon.percentOff ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`
      : ((coupon.amountOffCents ?? 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const duration =
    coupon.durationMonths === null
      ? "sem prazo"
      : `por ${coupon.durationMonths} ${coupon.durationMonths === 1 ? "mês" : "meses"}`;
  return `${value} ${duration}`;
}
