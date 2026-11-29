"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/components/BoletoPaymentView.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Billing
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Pagamento por boleto dentro do site: linha digitável (copiar), vencimento e PDF do boleto.
 * Em caso de falha, oferece a fatura do Asaas como alternativa. Somente apresentação.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/components/copy-field.tsx`, `alert-banner.tsx`
 * - Consumido por: `billing/components/PaymentPanel.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { FileText } from "lucide-react";
import { AlertBanner } from "@/components/alert-banner";
import { CopyField } from "@/components/copy-field";
import { formatProviderDate, PAYMENT_METHOD_HINTS } from "@/modules/billing/billing-labels";
import type { BoletoPayment } from "@/services/billing.service";

interface BoletoPaymentViewProps {
  data: BoletoPayment | null;
  loading: boolean;
  error: string | null;
  invoiceUrl: string | null;
  /** Tenta buscar de novo após uma falha. */
  onRetry: () => void;
}

export function BoletoPaymentView({ data, loading, error, invoiceUrl, onRetry }: BoletoPaymentViewProps) {
  if (loading) {
    return <p className="text-sm text-slate-500">Carregando o boleto...</p>;
  }

  if (error || !data) {
    return (
      <AlertBanner
        variant="warning"
        title="Não foi possível obter o boleto agora"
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

  const dueDate = formatProviderDate(data.dueDate);

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-700">{PAYMENT_METHOD_HINTS.boleto}</p>
      <CopyField label="Linha digitável" value={data.digitableLine} />
      <div className="flex flex-wrap items-center gap-4">
        {dueDate && <span className="text-xs text-slate-500">Vencimento: {dueDate}</span>}
        {data.pdfUrl && (
          <a
            href={data.pdfUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-xs font-semibold text-blue-700 hover:underline"
          >
            <FileText className="h-4 w-4" />
            Baixar boleto (PDF)
          </a>
        )}
      </div>
    </div>
  );
}
