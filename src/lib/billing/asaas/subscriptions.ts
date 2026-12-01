/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/asaas/subscriptions.ts
 * CAMADA:  Core / Infrastructure (Assinaturas e Cobranças do Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.2.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cria a assinatura mensal do módulo e consulta as cobranças geradas por ela.
 * - `billingType: UNDEFINED`: o pagador escolhe Pix, boleto ou cartão na fatura hospedada do
 *   Asaas (sem dados de cartão trafegando pelo GenteSync).
 * - A criação da assinatura NÃO confirma pagamento; a confirmação vem pelo webhook.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `client.ts`, `src/modules/billing/asaas-mapping.ts`
 * - Consumido por: `src/lib/billing/checkout.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação (assinatura mensal e listagem de cobranças).
 * - [28/11/2026] v1.0.2: Remoção de assinatura e paginação (`hasMore`) na listagem de cobranças.
 * - [28/11/2026] v1.0.1: Consulta de assinatura e campos extras de cobrança (para webhook e sincronização).
 * - [29/11/2026] v1.1.0: Alteração do valor da assinatura e de uma cobrança (mudança de preço pelo painel).
 * - [30/11/2026] v1.2.0: Alteração do próximo vencimento (cortesia).
 * =========================================================================================
 */

import { asaasRequest, type AsaasCallContext } from "./client";

export interface AsaasSubscription {
  id: string;
  status?: string;
  deleted?: boolean;
  value?: number;
  nextDueDate?: string;
}

export interface AsaasPayment {
  id: string;
  status?: string;
  value?: number;
  dueDate?: string;
  invoiceUrl?: string;
  /** PDF do boleto. */
  bankSlipUrl?: string | null;
  billingType?: string;
  deleted?: boolean;
  paymentDate?: string | null;
  confirmedDate?: string | null;
  subscription?: string | null;
  externalReference?: string | null;
}

interface AsaasList<T> {
  data: T[];
  hasMore?: boolean;
  totalCount?: number;
}

/**
 * Dados para criar a assinatura.
 */
export interface CreateSubscriptionInput {
  customerId: string;
  valueInReais: number;
  /** Vencimento da primeira cobrança (AAAA-MM-DD). */
  nextDueDate: string;
  description: string;
  externalReference: string;
}

/**
 * Cria a assinatura mensal no Asaas.
 */
export async function createAsaasSubscription(
  ctx: AsaasCallContext,
  input: CreateSubscriptionInput
) {
  return asaasRequest<AsaasSubscription>(ctx, {
    operation: "subscription.create",
    method: "POST",
    path: "/subscriptions",
    body: {
      customer: input.customerId,
      billingType: "UNDEFINED",
      cycle: "MONTHLY",
      value: input.valueInReais,
      nextDueDate: input.nextDueDate,
      description: input.description,
      externalReference: input.externalReference,
    },
  });
}

/**
 * Consulta uma assinatura (status ACTIVE, INACTIVE ou EXPIRED).
 */
export async function getAsaasSubscription(ctx: AsaasCallContext, subscriptionId: string) {
  return asaasRequest<AsaasSubscription>(ctx, {
    operation: "subscription.get",
    method: "GET",
    path: `/subscriptions/${encodeURIComponent(subscriptionId)}`,
  });
}

/**
 * Altera o valor da assinatura. `updatePendingPayments: false` mantém as cobranças já geradas
 * (elas são tratadas uma a uma por quem chama); as próximas saem com o novo valor.
 */
export async function updateAsaasSubscriptionValue(
  ctx: AsaasCallContext,
  subscriptionId: string,
  valueInReais: number
) {
  return asaasRequest<AsaasSubscription>(ctx, {
    operation: "subscription.updateValue",
    method: "PUT",
    path: `/subscriptions/${encodeURIComponent(subscriptionId)}`,
    body: { value: valueInReais, updatePendingPayments: false },
  });
}

/**
 * Altera o próximo vencimento da assinatura (a próxima cobrança será gerada nesta data). Usado
 * para suspender a cobrança durante a cortesia.
 */
export async function updateAsaasSubscriptionNextDueDate(
  ctx: AsaasCallContext,
  subscriptionId: string,
  nextDueDate: string
) {
  return asaasRequest<AsaasSubscription>(ctx, {
    operation: "subscription.updateNextDueDate",
    method: "PUT",
    path: `/subscriptions/${encodeURIComponent(subscriptionId)}`,
    body: { nextDueDate },
  });
}

/**
 * Altera o valor de uma cobrança ainda não paga.
 */
export async function updateAsaasPaymentValue(
  ctx: AsaasCallContext,
  paymentId: string,
  valueInReais: number
) {
  return asaasRequest<AsaasPayment>(ctx, {
    operation: "payment.updateValue",
    method: "PUT",
    path: `/payments/${encodeURIComponent(paymentId)}`,
    body: { value: valueInReais },
  });
}

/**
 * Remove uma assinatura no Asaas (as cobranças futuras deixam de ser geradas).
 */
export async function deleteAsaasSubscription(ctx: AsaasCallContext, subscriptionId: string) {
  return asaasRequest<{ deleted?: boolean; id?: string }>(ctx, {
    operation: "subscription.delete",
    method: "DELETE",
    path: `/subscriptions/${encodeURIComponent(subscriptionId)}`,
  });
}

/**
 * Lista as cobranças de uma assinatura (a primeira é gerada na criação).
 *
 * @param status Filtro opcional, ex.: `PENDING`
 */
export async function listAsaasSubscriptionPayments(
  ctx: AsaasCallContext,
  subscriptionId: string,
  status?: string
) {
  const query = status ? `?status=${encodeURIComponent(status)}&limit=100` : "?limit=100";

  return asaasRequest<AsaasList<AsaasPayment>>(ctx, {
    operation: "subscription.payments.list",
    method: "GET",
    path: `/subscriptions/${encodeURIComponent(subscriptionId)}/payments${query}`,
  });
}
