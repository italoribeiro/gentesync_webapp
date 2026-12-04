/**
 * =========================================================================================
 * ARQUIVO: src/services/billing.service.ts
 * CAMADA:  Client Service (Cobrança e Assinatura)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  2.4.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cliente HTTP tipado da tela `/billing`: resumo de cobrança, checkout e verificação de pagamento.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consome: `/api/billing/summary`, `/api/billing/checkout`, `/api/billing/sync` e `/api/billing/payment`
 * - Consumido por: `src/app/(dashboard)/billing/page.tsx`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do serviço de cobrança.
 * - [28/11/2026] v1.0.1: Adicionada a verificação de pagamento (sincronização manual).
 * - [28/11/2026] v2.0.0: Catálogo de planos por vidas; `requestCheckout(planCode)`.
 * - [29/11/2026] v2.1.0: Pagamento no site (`fetchOpenCharge`, `fetchPixPayment`, `fetchBoletoPayment`).
 * - [30/11/2026] v2.2.0: `courtesyUntil` e `discount` no resumo.
 * - [01/12/2026] v2.3.0: Cartões da vitrine, cupom (`previewCouponCode`, `requestCheckout(plan, cupom)`).
 * - [01/12/2026] v2.4.0: Troca de plano, desistência do agendamento, cancelamento e reativação.
 * =========================================================================================
 */

import type { PlanCardView } from "@/modules/billing/plan-catalog";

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

/** Cartão de plano da vitrine (`modules/billing/plan-catalog.ts`). */
export type BillingPlanOption = PlanCardView;

export interface BillingSummary {
  moduleSlug: string;
  access: { state: BillingAccessState; isLocked: boolean };
  canManageBilling: boolean;
  rangeLabel: string | null;
  /** Plano sugerido pela faixa de funcionários declarada (apenas sugestão). */
  suggestedPlanCode: string | null;
  /** Plano da assinatura atual (nulo quando ainda não há assinatura). */
  currentPlanCode: string | null;
  /** Plano da assinatura (pode estar fora da vitrine); preço contratado. */
  currentPlan: { code: string; name: string; priceCents: number; maxLives: number | null } | null;
  /** Vidas do ciclo vigente; nulo com o módulo bloqueado. */
  usage: {
    used: number;
    limit: number | null;
    source: "free" | "plan" | "unlimited";
    /** Vidas aguardando com status "Fora do plano". */
    outOfPlanLives: number;
  } | null;
  plans: BillingPlanOption[];
  subscription: {
    status: string;
    provider: string | null;
    currentPeriodEnd: string | null;
    hasProviderSubscription: boolean;
  } | null;
  charges: BillingCharge[];
  /** Cortesia em vigor até este instante (exclusivo); nulo sem cortesia. */
  courtesyUntil: string | null;
  /** A empresa pode usar cupom (primeira assinatura). */
  couponEligible: boolean;
  /** Downgrade agendado para o próximo ciclo. */
  pendingPlanChange: { planCode: string; planName: string; effectiveOn: string | null } | null;
  /** Diferença de troca de plano em aberto. */
  openProration: { amountCents: number; dueDate: string | null; status: string } | null;
  /** Cancelamento pedido (acesso até o fim do período pago). */
  cancellation: { requestedAt: string; accessUntil: string | null } | null;
  /** Desconto em vigor (ou agendado) para as cobranças. */
  discount: {
    kind: "percent" | "fixed" | "price";
    percentOff: number | null;
    amountOffCents: number | null;
    priceCents: number | null;
    startsOn: string;
    endsOn: string | null;
  } | null;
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
export async function requestCheckout(planCode: string, couponCode: string | null = null): Promise<CheckoutResponse> {
  const response = await fetch("/api/billing/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ planCode, couponCode }),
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
export interface OpenCharge {
  chargeId: string;
  amountCents: number;
  dueDate: string | null;
  /** `PENDING` ou `OVERDUE`. */
  chargeStatus: string;
  invoiceUrl: string | null;
}

export interface PixPayment {
  chargeId: string;
  /** PNG em base64, sem prefixo. */
  qrCodeImage: string;
  copyPaste: string;
  expiresAt: string | null;
}

export interface BoletoPayment {
  chargeId: string;
  digitableLine: string;
  pdfUrl: string | null;
  dueDate: string | null;
}

async function fetchPayment<T>(method: "summary" | "pix" | "boleto"): Promise<T> {
  const response = await fetch(`/api/billing/payment?method=${method}`, { cache: "no-store" });
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.mensagem || "Não foi possível obter os dados de pagamento.");
  }

  return payload as T;
}

/** Cobrança em aberto (valor, vencimento e link da fatura do Asaas). */
export function fetchOpenCharge(): Promise<OpenCharge> {
  return fetchPayment<OpenCharge>("summary");
}

/** QR Code Pix e código copia e cola da cobrança em aberto. */
export function fetchPixPayment(): Promise<PixPayment> {
  return fetchPayment<PixPayment>("pix");
}

/** Linha digitável e PDF do boleto da cobrança em aberto. */
export function fetchBoletoPayment(): Promise<BoletoPayment> {
  return fetchPayment<BoletoPayment>("boleto");
}
export interface CouponPreview {
  valid: boolean;
  message: string;
  firstChargeCents: number | null;
  offerLabel: string | null;
}

/**
 * Confere um cupom para o plano escolhido (não grava nada).
 */
export async function previewCouponCode(planCode: string, code: string): Promise<CouponPreview> {
  const response = await fetch("/api/billing/coupon", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ planCode, code }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.mensagem || "Não foi possível conferir o cupom.");
  return payload as CouponPreview;
}
export interface PlanChangePreview {
  kind: "upgrade" | "downgrade" | "lateral";
  mode: "immediate_prorated" | "immediate_free" | "next_cycle";
  /** Nulo na definição do plano inicial (só pelo painel). */
  fromPlan: { code: string; name: string } | null;
  toPlan: { code: string; name: string; priceCents: number };
  prorationCents: number;
  remainingDays: number;
  cycleDays: number;
  effectiveOn: string;
  message: string;
}

async function billingCall<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.mensagem || "Não foi possível concluir a operação.");
  return payload.data as T;
}

/** Prévia da troca de plano (não grava nada). */
export const previewPlanChange = (planCode: string) =>
  billingCall<PlanChangePreview>("/api/billing/plan-change/preview", { method: "POST", body: JSON.stringify({ planCode }) });

/** Troca o plano (upgrade agora com a diferença; downgrade agendado). */
export const requestPlanChange = (planCode: string) =>
  billingCall<PlanChangePreview & { charge: { id: string; dueDate: string | null } | null }>("/api/billing/plan-change", {
    method: "POST",
    body: JSON.stringify({ planCode }),
  });

/** Desiste do downgrade agendado. */
export const cancelScheduledPlanChange = () => billingCall<{ canceled: boolean }>("/api/billing/plan-change", { method: "DELETE" });

/** Cancela a assinatura no fim do período pago. */
export const cancelSubscription = (reason: string) =>
  billingCall<{ accessUntil: string | null }>("/api/billing/cancel", { method: "POST", body: JSON.stringify({ reason: reason || undefined }) });

/** Desfaz o cancelamento antes do fim do período pago. */
export const reactivateSubscription = () => billingCall<{ nextDueDate: string }>("/api/billing/reactivate", { method: "POST" });