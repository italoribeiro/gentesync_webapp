/**
 * =========================================================================================
 * ARQUIVO: src/services/billing.service.ts
 * CAMADA:  Client Service (Cobrança e Assinatura)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cliente HTTP tipado da tela `/billing`: consulta o resumo de cobrança e inicia o checkout.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consome: `/api/billing/summary` e `/api/billing/checkout`
 * - Consumido por: `src/app/(dashboard)/billing/page.tsx`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do serviço de cobrança.
 * =========================================================================================
 */

export type BillingAccessState =
  | "free_available"
  | "free_in_progress"
  | "free_consumed"
  | "subscribed"
  | "past_due_grace"
  | "blocked";

export interface BillingCharge {
  id: string;
  reference_period: string;
  due_date: string | null;
  expected_amount_cents: number;
  status: string;
  received_amount_cents: number | null;
}

export interface BillingSummary {
  moduleSlug: string;
  access: { state: BillingAccessState; isLocked: boolean };
  canManageBilling: boolean;
  rangeLabel: string | null;
  planProblem: "no_range" | "unknown_range" | "no_plan" | null;
  plan: {
    name: string;
    priceCents: number;
    billingCycle: string;
    checkoutEnabled: boolean;
  } | null;
  subscription: {
    status: string;
    provider: string | null;
    currentPeriodEnd: string | null;
    hasProviderSubscription: boolean;
  } | null;
  charges: BillingCharge[];
}

export interface CheckoutResponse {
  invoiceUrl: string | null;
  dueDate: string | null;
  amountCents: number;
  planName: string;
  reused: boolean;
}

/**
 * Consulta o resumo de cobrança da organização.
 */
export async function fetchBillingSummary(): Promise<BillingSummary> {
  const response = await fetch("/api/billing/summary", { cache: "no-store" });
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Não foi possível carregar os dados de cobrança.");
  }

  return payload as BillingSummary;
}

/**
 * Inicia (ou retoma) o checkout e devolve o link da fatura.
 */
export async function requestCheckout(): Promise<CheckoutResponse> {
  const response = await fetch("/api/billing/checkout", { method: "POST" });
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.mensagem || "Não foi possível iniciar o pagamento.");
  }

  return payload as CheckoutResponse;
}
