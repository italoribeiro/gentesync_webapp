/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/asaas/payments.ts
 * CAMADA:  Core / Infrastructure (Dados de Pagamento de uma Cobrança no Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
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
 * =========================================================================================
 */

import { asaasRequest, type AsaasCallContext } from "./client";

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
