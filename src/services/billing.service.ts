/**
 * =========================================================================================
 * ARQUIVO: src/services/billing.service.ts
 * CAMADA:  Client Service (Cobrança e Assinatura)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  2.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cliente HTTP tipado da tela `/billing`: resumo de cobrança, checkout e verificação de pagamento.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consome: `/api/billing/summary`, `/api/billing/checkout` e `/api/billing/sync`
 * - Consumido por: `src/app/(dashboard)/billing/page.tsx`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do serviço de cobrança.
 * - [28/11/2026] v1.0.1: Adicionada a verificação de pagamento (sincronização manual).
 * - [28/11/2026] v2.0.0: Catálogo de planos por vidas; `requestCheckout(planCode)`.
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

export interface BillingPlanOption {
  code: string;
  name: string;
  priceCents: number;
  /** Limite de vidas por ciclo; nulo = sob consulta. */
  maxLives: number | null;
  checkoutEnabled: boolean;
}

export interface BillingSummary {
  moduleSlug: string;
  access: { state: BillingAccessState; isLocked: boolean };
  canManageBilling: boolean;
  rangeLabel: string | null;
  /** Plano sugerido pela faixa de funcionários declarada (apenas sugestão). */
  suggestedPlanCode: string | null;
  /** Plano da assinatura atual (nulo quando ainda não há assinatura). */
  currentPlanCode: string | null;
  plans: BillingPlanOption[];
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
 * Inicia (ou retoma) o checkout do plano escolhido e devolve o link da fatura.
 */
export async function requestCheckout(planCode: string): Promise<CheckoutResponse> {
  const response = await fetch("/api/billing/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ planCode }),
  });
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.mensagem || "Não foi possível iniciar o pagamento.");
  }

  return payload as CheckoutResponse;
}

export interface SyncResponse {
  skipped: boolean;
  chargesSynced: number;
  statusBefore: string;
  statusAfter: string;
  subscriptionChanged: boolean;
}

/**
 * Consulta o provedor e corrige o estado local da assinatura e das cobranças (chamada
 * automaticamente pela tela enquanto o pagamento está pendente).
 */
export async function requestBillingSync(): Promise<SyncResponse> {
  const response = await fetch("/api/billing/sync", { method: "POST" });
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.mensagem || "Não foi possível verificar o pagamento.");
  }

  return payload as SyncResponse;
}