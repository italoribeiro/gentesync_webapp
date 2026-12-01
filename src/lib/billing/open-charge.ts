/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/open-charge.ts
 * CAMADA:  Core / Billing (Cobrança em Aberto e Formas de Pagamento no Site)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Localiza a cobrança em aberto (pendente ou vencida) da assinatura do módulo da organização e
 * devolve os dados para pagar no site: Pix (QR Code e copia e cola) ou boleto (linha digitável e
 * PDF). O id da cobrança NUNCA vem do navegador: é sempre derivado da assinatura da organização
 * ativa, então um usuário não consegue consultar cobranças de outra empresa. Havendo mais de uma
 * em aberto, usa a de vencimento mais antigo. A fatura hospedada do Asaas continua disponível
 * como alternativa (e é o único caminho para cartão).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `asaas/subscriptions.ts`, `asaas/payments.ts`
 * - Consumido por: `src/app/api/billing/payment/route.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * - [01/12/2026] v1.1.0: Inclui a diferença de troca de plano em aberto (cobrança avulsa).
 * =========================================================================================
 */

import { createAdminClient } from "@/lib/supabase/admin";
import type { AsaasCallContext } from "@/lib/billing/asaas/client";
import {
  listAsaasSubscriptionPayments,
  type AsaasPayment,
} from "@/lib/billing/asaas/subscriptions";
import {
  getAsaasIdentificationField,
  getAsaasPayment,
  getAsaasPixQrCode,
} from "@/lib/billing/asaas/payments";
import { reaisToCents } from "@/modules/billing/asaas-mapping";

export interface OpenChargeSummary {
  chargeId: string;
  amountCents: number;
  dueDate: string | null;
  /** `PENDING` ou `OVERDUE`. */
  chargeStatus: string;
  /** Fatura hospedada do Asaas (Pix, boleto ou cartão). */
  invoiceUrl: string | null;
}

export interface PixPaymentData {
  chargeId: string;
  /** PNG em base64, sem prefixo. */
  qrCodeImage: string;
  copyPaste: string;
  expiresAt: string | null;
}

export interface BoletoPaymentData {
  chargeId: string;
  digitableLine: string;
  pdfUrl: string | null;
  dueDate: string | null;
}

const OPEN_STATUSES = new Set(["PENDING", "OVERDUE"]);

/**
 * Escolhe a cobrança em aberto de vencimento mais antigo (função pura, exportada para teste).
 */
export function pickOpenPayment(payments: readonly AsaasPayment[]): AsaasPayment | null {
  const open = payments.filter(
    (payment) => !payment.deleted && payment.status !== undefined && OPEN_STATUSES.has(payment.status)
  );

  open.sort((a, b) => (a.dueDate ?? "9999-12-31").localeCompare(b.dueDate ?? "9999-12-31"));
  return open[0] ?? null;
}

async function findOpenPayment(
  organizationId: string,
  moduleSlug: string,
  requestedBy: string | null
): Promise<{ payment: AsaasPayment; callCtx: AsaasCallContext } | null> {
  const admin = createAdminClient();

  const { data: subscription, error } = await admin
    .from("module_subscriptions")
    .select("status, external_subscription_id")
    .eq("organization_id", organizationId)
    .eq("module_slug", moduleSlug)
    .maybeSingle();

  if (error) throw error;

  const callCtx: AsaasCallContext = { organizationId, moduleSlug, requestedBy };
  const candidates: AsaasPayment[] = [];

  if (subscription?.external_subscription_id && subscription.status !== "canceled") {
    const listed = await listAsaasSubscriptionPayments(callCtx, subscription.external_subscription_id);
    candidates.push(...(listed.data.data ?? []));
  }

  // Diferença de troca de plano em aberto (cobrança avulsa, fora da assinatura).
  const { data: prorations, error: prorationError } = await admin
    .from("billing_expected_charges")
    .select("external_charge_id")
    .eq("organization_id", organizationId)
    .eq("module_slug", moduleSlug)
    .eq("charge_kind", "proration")
    .in("status", ["expected", "overdue"]);
  if (prorationError) throw prorationError;

  for (const proration of prorations ?? []) {
    if (!proration.external_charge_id) continue;
    const remote = await getAsaasPayment(callCtx, proration.external_charge_id as string);
    candidates.push(remote.data);
  }

  const payment = pickOpenPayment(candidates);
  return payment ? { payment, callCtx } : null;
}

/**
 * Resumo da cobrança em aberto (nulo quando não há).
 */
export async function getOpenChargeSummary(
  organizationId: string,
  moduleSlug: string,
  requestedBy: string | null
): Promise<OpenChargeSummary | null> {
  const found = await findOpenPayment(organizationId, moduleSlug, requestedBy);
  if (!found) return null;

  const { payment } = found;
  return {
    chargeId: payment.id,
    amountCents: payment.value !== undefined ? reaisToCents(payment.value) : 0,
    dueDate: payment.dueDate ?? null,
    chargeStatus: payment.status ?? "PENDING",
    invoiceUrl: payment.invoiceUrl ?? null,
  };
}

/**
 * QR Code Pix da cobrança em aberto (nulo quando não há cobrança em aberto).
 */
export async function getOpenChargePix(
  organizationId: string,
  moduleSlug: string,
  requestedBy: string | null
): Promise<PixPaymentData | null> {
  const found = await findOpenPayment(organizationId, moduleSlug, requestedBy);
  if (!found) return null;

  const { data } = await getAsaasPixQrCode(found.callCtx, found.payment.id);
  return {
    chargeId: found.payment.id,
    qrCodeImage: data.encodedImage,
    copyPaste: data.payload,
    expiresAt: data.expirationDate ?? null,
  };
}

/**
 * Linha digitável e PDF do boleto da cobrança em aberto (nulo quando não há cobrança em aberto).
 */
export async function getOpenChargeBoleto(
  organizationId: string,
  moduleSlug: string,
  requestedBy: string | null
): Promise<BoletoPaymentData | null> {
  const found = await findOpenPayment(organizationId, moduleSlug, requestedBy);
  if (!found) return null;

  const { data } = await getAsaasIdentificationField(found.callCtx, found.payment.id);
  return {
    chargeId: found.payment.id,
    digitableLine: data.identificationField,
    pdfUrl: found.payment.bankSlipUrl ?? null,
    dueDate: found.payment.dueDate ?? null,
  };
}
