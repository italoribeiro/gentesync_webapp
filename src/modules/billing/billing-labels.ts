/**
 * =========================================================================================
 * ARQUIVO: src/modules/billing/billing-labels.ts
 * CAMADA:  Domain / Presentation Rules (Textos e Tons da Tela de Cobrança)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Concentra, em dados (sem JSX), o que a tela `/billing` mostra para cada situação: título,
 * texto e tom do selo por estado de acesso ao módulo; mensagens de plano indisponível; rótulo e
 * tom de cada status de cobrança. Mantém a regra fora dos arquivos `.tsx` (que só apresentam).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/modules/billing/module-access.ts` (estados de acesso)
 * - Consumido por: `src/app/(dashboard)/billing/page.tsx` e `billing/components/*`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Extraído de `billing/page.tsx`.
 * =========================================================================================
 */

import type { ModuleAccessState } from "@/modules/billing/module-access";

/** Tom visual de um selo (traduzido para cores pelo widget `StatusPill`). */
export type PresentationTone = "success" | "warning" | "danger" | "info" | "neutral";

export interface AccessPresentation {
  title: string;
  text: string;
  tone: PresentationTone;
}

/** Título, texto e tom do selo para cada estado de acesso ao módulo. */
export const ACCESS_PRESENTATION: Record<ModuleAccessState, AccessPresentation> = {
  free_available: {
    title: "Carga gratuita disponível",
    text: "Você pode processar uma fatura completa, até o envio ao TOTVS RM, sem custo. Assine quando quiser continuar.",
    tone: "success",
  },
  free_in_progress: {
    title: "Carga gratuita em andamento",
    text: "Conclua o envio da fatura atual ao RM. Novas cargas exigem uma assinatura.",
    tone: "success",
  },
  free_consumed: {
    title: "Carga gratuita utilizada",
    text: "Assine um plano para importar e processar novas cargas. O histórico segue disponível para consulta.",
    tone: "warning",
  },
  subscribed: {
    title: "Assinatura ativa",
    text: "Todos os recursos do módulo estão liberados.",
    tone: "success",
  },
  past_due_grace: {
    title: "Pagamento em atraso",
    text: "Regularize o pagamento para evitar o bloqueio do módulo.",
    tone: "warning",
  },
  blocked: {
    title: "Módulo bloqueado",
    text: "A assinatura não está em vigor. Regularize o pagamento para voltar a operar.",
    tone: "warning",
  },
};

/**
 * Texto do limite de vidas de um plano ("Até 50 vidas" ou "Sob consulta").
 */
export function livesLimitLabel(maxLives: number | null): string {
  return maxLives === null ? "Acima do último limite" : `Até ${maxLives.toLocaleString("pt-BR")} vidas`;
}

/** Explicação do que é uma "vida", exibida na seleção de planos. */
export const LIVES_EXPLANATION =
  "Vida é cada pessoa (titular ou dependente) que aparece com coparticipação nas faturas do ciclo de cobrança. " +
  "O plano processa até o limite de vidas; as demais ficam como “Fora do plano” até a troca de plano ou o próximo ciclo.";

/** Aviso sobre a forma de pagamento com cartão. */
export const CARD_VIA_ASAAS_NOTICE =
  "Pagamentos com cartão são feitos somente na página segura do Asaas, sem passar pelos nossos servidores.";

export type PaymentMethod = "pix" | "boleto" | "card";

/** Ordem e rótulos das formas de pagamento no painel. */
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: "Pix",
  boleto: "Boleto",
  card: "Cartão",
};

/** Textos de apoio de cada forma de pagamento. */
export const PAYMENT_METHOD_HINTS: Record<PaymentMethod, string> = {
  pix: "Abra o app do seu banco, escolha Pix e leia o QR Code ou cole o código. A confirmação costuma levar poucos segundos.",
  boleto: "Pague pelo app ou internet banking com a linha digitável. A compensação do boleto leva até 3 dias úteis.",
  card:
    "Por segurança, o cartão é digitado somente na página do Asaas, nossa instituição de pagamento. " +
    "Os dados do cartão não passam pelos servidores do GenteSync.",
};

/**
 * Data `AAAA-MM-DD` (ou `AAAA-MM-DD HH:mm:ss`) para exibição em pt-BR, sem deslocamento de fuso.
 */
export function formatProviderDate(value: string | null): string | null {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  if (!match) return value;
  const [, year, month, day, hour, minute] = match;
  return hour ? `${day}/${month}/${year} às ${hour}:${minute}` : `${day}/${month}/${year}`;
}

export interface ChargePresentation {
  label: string;
  tone: PresentationTone;
}

/** Rótulo e tom para cada status de cobrança (`billing_expected_charges.status`). */
export const CHARGE_PRESENTATION: Record<string, ChargePresentation> = {
  expected: { label: "Aguardando pagamento", tone: "neutral" },
  confirmed: { label: "Pago", tone: "success" },
  overdue: { label: "Vencida", tone: "danger" },
  divergent: { label: "Divergente", tone: "warning" },
  canceled: { label: "Cancelada", tone: "neutral" },
  refunded: { label: "Estornada", tone: "info" },
};

/** Benefícios exibidos no cartão do plano. */
export const PLAN_FEATURES: readonly string[] = [
  "Saneamento e Data Quality de faturas",
  "Raio-X automático no TOTVS RM",
  "Gravação no Histórico de Saúde e Folha",
  "Cadastro de Operadores DP e Visualizadores",
];

/**
 * Presentation de um status de cobrança, com fallback para status desconhecidos.
 */
export function chargePresentation(status: string): ChargePresentation {
  return CHARGE_PRESENTATION[status] ?? { label: status, tone: "neutral" };
}

function brDate(date: string): string {
  const [year, month, day] = date.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

function dayBefore(date: string): string {
  const [year, month, day] = date.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
}

/**
 * Aviso de cortesia para o cliente (`courtesyUntil` é o primeiro instante sem cortesia).
 */
export function courtesyNotice(courtesyUntil: string): string {
  const lastDay = dayBefore(new Date(new Date(courtesyUntil).getTime() - 3 * 60 * 60 * 1000).toISOString());
  return `Sua empresa está em cortesia do GenteSync até ${brDate(lastDay)}. Nenhuma cobrança será gerada nesse período.`;
}

/**
 * Aviso de desconto para o cliente.
 */
export function discountNotice(discount: {
  kind: "percent" | "fixed" | "price";
  percentOff: number | null;
  amountOffCents: number | null;
  priceCents?: number | null;
  startsOn: string;
  endsOn: string | null;
}): string {
  const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const value =
    discount.kind === "percent"
      ? `${(discount.percentOff ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`
      : money(discount.amountOffCents ?? 0);
  const period = discount.endsOn
    ? `nas cobranças com vencimento de ${brDate(discount.startsOn)} a ${brDate(dayBefore(discount.endsOn))}`
    : `nas cobranças com vencimento a partir de ${brDate(discount.startsOn)}`;
  if (discount.kind === "price") {
    return `Preço promocional de ${money(discount.priceCents ?? 0)} ${period}. O valor de cada fatura já vem com a promoção.`;
  }
  return `Desconto de ${value} ${period}. O valor de cada fatura já vem com o desconto.`;
}