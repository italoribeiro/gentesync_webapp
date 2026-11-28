/**
 * =========================================================================================
 * ARQUIVO: src/modules/billing/billing-state.ts
 * CAMADA:  Domain / Business Rules (Estado de Cobrança e Assinatura a partir do Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Funções puras (sem I/O) que traduzem o que o Asaas informa (status de cobrança, eventos de
 * webhook, status da assinatura) para o estado local:
 * - `billing_expected_charges.status`: expected, confirmed, overdue, divergent, canceled,
 *   refunded.
 * - `module_subscriptions.status`: pending, active, past_due, canceled (+ período pago e
 *   início da inadimplência).
 *
 * Princípios:
 * - Monotonicidade: webhooks podem chegar repetidos ou fora de ordem (entrega "pelo menos
 *   uma vez"). Uma cobrança já confirmada nunca volta para vencida ou esperada.
 * - O mesmo cálculo serve ao webhook e à sincronização manual, para que ambos convirjam.
 * - Período pago: cada cobrança mensal confirmada libera o módulo até o vencimento + 1 mês.
 * - Início da inadimplência = vencimento da cobrança vencida (a carência conta a partir dele).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/lib/billing/webhook.ts` e `src/lib/billing/sync.ts`
 * - Complementa: `src/modules/billing/module-access.ts` (decide o acesso a partir do status)
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação das regras de estado de cobrança e assinatura.
 * =========================================================================================
 */

export type ChargeStatus =
  | "expected"
  | "confirmed"
  | "overdue"
  | "divergent"
  | "canceled"
  | "refunded";

export type SubscriptionStatus =
  | "inactive"
  | "pending"
  | "active"
  | "past_due"
  | "canceled";

/** Retrato das colunas de `module_subscriptions` que o estado de cobrança altera. */
export interface SubscriptionState {
  status: SubscriptionStatus;
  pastDueSince: string | null;
  currentPeriodEnd: string | null;
  canceledAt: string | null;
}

/** Cobrança reduzida ao que importa para derivar a assinatura. */
export interface ChargeSnapshot {
  status: ChargeStatus;
  /** Vencimento (AAAA-MM-DD). */
  dueDate: string | null;
}

/**
 * Converte o status de uma cobrança do Asaas (`payment.status`) para o status local.
 *
 * @param asaasStatus Valor de `payment.status`
 * @param deleted `payment.deleted`, quando presente
 */
export function chargeStatusFromAsaas(
  asaasStatus: string | undefined | null,
  deleted?: boolean | null
): ChargeStatus {
  if (deleted) return "canceled";

  switch (asaasStatus) {
    case "RECEIVED":
    case "CONFIRMED":
    case "RECEIVED_IN_CASH":
      return "confirmed";
    case "OVERDUE":
      return "overdue";
    case "REFUNDED":
    case "REFUND_REQUESTED":
    case "REFUND_IN_PROGRESS":
      return "refunded";
    case "CHARGEBACK_REQUESTED":
    case "CHARGEBACK_DISPUTE":
    case "AWAITING_CHARGEBACK_REVERSAL":
      return "divergent";
    default:
      // PENDING, AWAITING_RISK_ANALYSIS, AUTHORIZED e desconhecidos
      return "expected";
  }
}

/** Downgrades que NÃO são aceitos (evento atrasado ou fora de ordem). */
const BLOCKED_TRANSITIONS: Readonly<Record<ChargeStatus, readonly ChargeStatus[]>> = {
  expected: [],
  overdue: [],
  confirmed: ["expected", "overdue"],
  divergent: ["expected", "overdue"],
  refunded: ["expected", "overdue", "confirmed", "divergent"],
  canceled: ["expected", "overdue"],
};

/**
 * Aplica o status recebido sobre o atual sem aceitar regressões (monotonicidade).
 */
export function mergeChargeStatus(current: ChargeStatus, incoming: ChargeStatus): ChargeStatus {
  return BLOCKED_TRANSITIONS[current].includes(incoming) ? current : incoming;
}

/**
 * Soma meses a uma data AAAA-MM-DD, limitando o dia ao último dia do mês de destino
 * (31/01 + 1 mês = 28/02 ou 29/02).
 */
export function addMonthsToDate(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

/** Fim do período pago por uma cobrança mensal: vencimento + 1 mês (fim do dia, São Paulo). */
export function periodEndForPaidCharge(dueDate: string): string {
  return `${addMonthsToDate(dueDate, 1)}T23:59:59-03:00`;
}

/** Início da inadimplência: o vencimento da cobrança vencida (início do dia, São Paulo). */
export function pastDueSinceForCharge(dueDate: string): string {
  return `${dueDate}T00:00:00-03:00`;
}

/** Retorna o maior entre dois instantes ISO (nulos são ignorados). */
function laterOf(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return new Date(a).getTime() >= new Date(b).getTime() ? a : b;
}

/**
 * Efeito de UMA cobrança (vinda de webhook) sobre a assinatura.
 *
 * @param sub Estado atual da assinatura
 * @param charge Cobrança já com o status final (após `mergeChargeStatus`)
 * @param changed true se o status da cobrança mudou neste evento
 * @returns Novo estado, ou `null` quando nada deve mudar
 */
export function subscriptionAfterCharge(
  sub: SubscriptionState,
  charge: ChargeSnapshot,
  changed: boolean
): SubscriptionState | null {
  if (charge.status === "confirmed" && charge.dueDate) {
    return {
      ...sub,
      status: "active",
      pastDueSince: null,
      currentPeriodEnd: laterOf(sub.currentPeriodEnd, periodEndForPaidCharge(charge.dueDate)),
    };
  }

  if (
    charge.status === "overdue" &&
    changed &&
    charge.dueDate &&
    (sub.status === "active" || sub.status === "past_due")
  ) {
    return {
      ...sub,
      status: "past_due",
      pastDueSince: sub.pastDueSince ?? pastDueSinceForCharge(charge.dueDate),
    };
  }

  return null;
}

/**
 * Estado da assinatura derivado do conjunto de cobranças (usado pela sincronização).
 *
 * @param sub Estado atual
 * @param charges Todas as cobranças da assinatura no Asaas
 * @param asaasSubscriptionStatus `subscription.status` do Asaas (ACTIVE, INACTIVE, EXPIRED)
 * @param nowIso Instante de referência
 */
export function deriveSubscriptionFromCharges(
  sub: SubscriptionState,
  charges: ChargeSnapshot[],
  asaasSubscriptionStatus: string | undefined | null,
  nowIso: string
): SubscriptionState {
  const confirmed = charges
    .filter((c) => c.status === "confirmed" && c.dueDate)
    .sort((a, b) => (a.dueDate! < b.dueDate! ? 1 : -1));
  const overdue = charges
    .filter((c) => c.status === "overdue" && c.dueDate)
    .sort((a, b) => (a.dueDate! > b.dueDate! ? 1 : -1));

  const periodEnd = confirmed.length
    ? laterOf(sub.currentPeriodEnd, periodEndForPaidCharge(confirmed[0].dueDate!))
    : sub.currentPeriodEnd;

  if (asaasSubscriptionStatus === "INACTIVE" || asaasSubscriptionStatus === "EXPIRED") {
    return {
      status: "canceled",
      pastDueSince: sub.pastDueSince,
      currentPeriodEnd: periodEnd,
      canceledAt: sub.canceledAt ?? nowIso,
    };
  }

  if (overdue.length > 0) {
    return {
      status: "past_due",
      pastDueSince: pastDueSinceForCharge(overdue[0].dueDate!),
      currentPeriodEnd: periodEnd,
      canceledAt: null,
    };
  }

  if (confirmed.length > 0) {
    return { status: "active", pastDueSince: null, currentPeriodEnd: periodEnd, canceledAt: null };
  }

  return sub;
}
