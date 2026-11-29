"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/components/PixPaymentView.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Billing
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Pagamento por Pix dentro do site: QR Code (imagem base64 devolvida pelo Asaas), código copia e
 * cola e validade. Em caso de falha, oferece a fatura do Asaas como alternativa. Somente
 * apresentação.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/components/copy-field.tsx`, `alert-banner.tsx`
 * - Consumido por: `billing/components/PaymentPanel.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { AlertBanner } from "@/components/alert-banner";
import { CopyField } from "@/components/copy-field";
import { formatProviderDate, PAYMENT_METHOD_HINTS } from "@/modules/billing/billing-labels";
import type { PixPayment } from "@/services/billing.service";

interface PixPaymentViewProps {
  data: PixPayment | null;
  loading: boolean;
  error: string | null;
  invoiceUrl: string | null;
  /** Tenta buscar de novo após uma falha. */
  onRetry: () => void;
}

export function PixPaymentView({ data, loading, error, invoiceUrl, onRetry }: PixPaymentViewProps) {
  if (loading) {
    return <p className="text-sm text-slate-500">Gerando o QR Code Pix...</p>;
  }

  if (error || !data) {
    return (
      <AlertBanner
        variant="warning"
        title="Não foi possível gerar o Pix agora"
        action={
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onRetry}
              className="text-xs font-semibold text-amber-900 underline"
            >
              Tentar novamente
            </button>
            {invoiceUrl && (
              <a
                href={invoiceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-amber-900 underline"
              >
                Pagar na fatura do Asaas
              </a>
            )}
          </div>
        }
      >
        {error ?? "Tente novamente em instantes ou pague pela fatura do Asaas."}
      </AlertBanner>
    );
  }

  const expiresAt = formatProviderDate(data.expiresAt);

  return (
    <div className="flex flex-col md:flex-row gap-6 items-start">
      {/* eslint-disable-next-line @next/next/no-img-element -- imagem base64 gerada pelo provedor */}
      <img
        src={`data:image/png;base64,${data.qrCodeImage}`}
        alt="QR Code Pix para pagamento"
        width={192}
        height={192}
        className="h-48 w-48 rounded-lg border border-slate-200 bg-white p-2 shrink-0"
      />
      <div className="flex-1 w-full space-y-4">
        <p className="text-sm text-slate-700">{PAYMENT_METHOD_HINTS.pix}</p>
        <CopyField label="Pix copia e cola" value={data.copyPaste} multiline />
        {expiresAt && <p className="text-xs text-slate-500">QR Code válido até {expiresAt}.</p>}
      </div>
    </div>
  );
}
