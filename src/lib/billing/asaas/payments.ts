/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/asaas/payments.ts
 * CAMADA:  Core / Infrastructure (Dados de Pagamento de uma Cobrança no Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.2.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Busca, para uma cobrança já existente, o QR Code Pix (imagem base64 + "copia e cola") e a linha
 * digitável do boleto, para o usuário pagar dentro do GenteSync. Funciona com cobranças
 * `billingType: UNDEFINED` (a assinatura não muda de forma de pagamento). Cartão de crédito NÃO é
 * tratado aqui: é pago somente na fatura hospedada do Asaas (fora do escopo PCI do GenteSync).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `client.ts`
 * - Consumido por: `src/lib/billing/open-charge.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação (pixQrCode e identificationField).
 * - [30/11/2026] v1.1.0: `deleteAsaasPayment` com novas tentativas (cortesia).
 * - [01/12/2026] v1.2.0: `createAsaasPayment` (cobrança avulsa) e `getAsaasPayment` (diferença do upgrade).
 * =========================================================================================
 */

import { AsaasError, asaasRequest, type AsaasCallContext } from "./client";
import type { AsaasPayment } from "./subscriptions";

export interface AsaasPixQrCode {
  /** Imagem PNG do QR Code em base64 (sem o prefixo `data:`). */
  encodedImage: string;
  /** Código "copia e cola". */
  payload: string;
  /** Validade do QR Code (`AAAA-MM-DD HH:mm:ss`). */
  expirationDate?: string | null;
}

export interface AsaasIdentificationField {
  /** Linha digitável. */
  identificationField: string;
  nossoNumero?: string;
  barCode?: string;
}

/**
 * QR Code Pix de uma cobrança. A imagem não é gravada na auditoria (somente a validade).
 */
export async function getAsaasPixQrCode(ctx: AsaasCallContext, paymentId: string) {
  return asaasRequest<AsaasPixQrCode>(ctx, {
    operation: "payment.pixQrCode",
    method: "GET",
    path: `/payments/${encodeURIComponent(paymentId)}/pixQrCode`,
    auditResponse: (parsed) => ({
      expirationDate: (parsed as AsaasPixQrCode | null)?.expirationDate ?? null,
      omitted: "encodedImage, payload",
    }),
  });
}

/**
 * Linha digitável do boleto de uma cobrança.
 */
export async function getAsaasIdentificationField(ctx: AsaasCallContext, paymentId: string) {
  return asaasRequest<AsaasIdentificationField>(ctx, {
    operation: "payment.identificationField",
    method: "GET",
    path: `/payments/${encodeURIComponent(paymentId)}/identificationField`,
  });
}

/**
 * Remove uma cobrança ainda não paga. O sandbox do Asaas às vezes responde 500 na primeira
 * tentativa e aceita na seguinte: até 3 tentativas. 404 ou "já removida" contam como sucesso.
 */
export async function deleteAsaasPayment(ctx: AsaasCallContext, paymentId: string): Promise<void> {
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await asaasRequest<{ deleted?: boolean }>(ctx, {
        operation: "payment.delete",
        method: "DELETE",
        path: `/payments/${encodeURIComponent(paymentId)}`,
      });
      return;
    } catch (error) {
      if (error instanceof AsaasError && error.status === 404) return;
      lastError = error;
      if (!(error instanceof AsaasError) || (error.status !== null && error.status < 500)) break;
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }

  throw lastError;
}
/**
 * Cria uma cobrança AVULSA (fora da assinatura), em que o pagador escolhe Pix, boleto ou cartão
 * (`billingType: UNDEFINED`). Usada na diferença proporcional do upgrade.
 */
export async function createAsaasPayment(
  ctx: AsaasCallContext,
  input: { customerId: string; valueInReais: number; dueDate: string; description: string; externalReference: string }
) {
  return asaasRequest<AsaasPayment>(ctx, {
    operation: "payment.create",
    method: "POST",
    path: "/payments",
    body: {
      customer: input.customerId,
      billingType: "UNDEFINED",
      value: input.valueInReais,
      dueDate: input.dueDate,
      description: input.description,
      externalReference: input.externalReference,
    },
  });
}

/**
 * Consulta uma cobrança.
 */
export async function getAsaasPayment(ctx: AsaasCallContext, paymentId: string) {
  return asaasRequest<AsaasPayment>(ctx, {
    operation: "payment.get",
    method: "GET",
    path: `/payments/${encodeURIComponent(paymentId)}`,
  });
}