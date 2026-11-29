"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/components/PaymentPanel.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Billing
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Painel "Pagar fatura" da cobrança em aberto: valor, vencimento e a escolha da forma de
 * pagamento (Pix e boleto dentro do site; cartão somente na página do Asaas). A fatura do Asaas
 * fica sempre disponível como alternativa. A confirmação do pagamento continua automática
 * (webhook + `usePaymentWatch`): quando confirmada, a tela some com o painel.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `use-open-charge-payment.ts`, `segmented-control.tsx`, `view-card.tsx`,
 *   `PixPaymentView`, `BoletoPaymentView`, `HostedInvoiceNotice`
 * - Consumido por: `billing/page.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useState } from "react";
import { Barcode, CreditCard, ExternalLink, QrCode, Wallet } from "lucide-react";
import { AlertBanner } from "@/components/alert-banner";
import { SegmentedControl, type SegmentedOption } from "@/components/segmented-control";
import { StatusPill } from "@/components/status-pill";
import { ViewCard } from "@/components/view-card";
import { BoletoPaymentView } from "./BoletoPaymentView";
import { HostedInvoiceNotice } from "./HostedInvoiceNotice";
import { PixPaymentView } from "./PixPaymentView";
import { useOpenChargePayment } from "../use-open-charge-payment";
import {
  formatProviderDate,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from "@/modules/billing/billing-labels";
import { formatCurrencyFromCents } from "@/services/dashboard.service";

const METHOD_OPTIONS: readonly SegmentedOption<PaymentMethod>[] = [
  { value: "pix", label: PAYMENT_METHOD_LABELS.pix, icon: QrCode },
  { value: "boleto", label: PAYMENT_METHOD_LABELS.boleto, icon: Barcode },
  { value: "card", label: PAYMENT_METHOD_LABELS.card, icon: CreditCard },
];

/**
 * Para recarregar a fatura (ex.: após novo checkout), remonte o painel com outra `key`.
 */
export function PaymentPanel() {
  const [method, setMethod] = useState<PaymentMethod>("pix");
  const { charge, pix, boleto, loadPix, loadBoleto } = useOpenChargePayment();

  /** Troca a forma e busca os dados dela (uma vez por forma). */
  function handleMethodChange(next: PaymentMethod) {
    setMethod(next);
    if (next === "pix") loadPix();
    if (next === "boleto") loadBoleto();
  }

  const invoiceUrl = charge.data?.invoiceUrl ?? null;
  const dueDate = formatProviderDate(charge.data?.dueDate ?? null);
  const overdue = charge.data?.chargeStatus === "OVERDUE";

  return (
    <ViewCard
      padding="lg"
      title="Pagar fatura"
      description="Escolha a forma de pagamento. O módulo é liberado automaticamente após a confirmação."
      icon={
        <div className="h-12 w-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
          <Wallet className="h-6 w-6" />
        </div>
      }
      headerRight={
        overdue ? (
          <StatusPill tone="danger">Vencida</StatusPill>
        ) : (
          <StatusPill tone="neutral">Aguardando pagamento</StatusPill>
        )
      }
    >
      {charge.loading && <p className="text-sm text-slate-500">Carregando a fatura...</p>}

      {!charge.loading && charge.error && (
        <AlertBanner variant="warning">{charge.error}</AlertBanner>
      )}

      {charge.data && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <span className="text-2xl font-bold text-slate-900">
              {formatCurrencyFromCents(charge.data.amountCents)}
            </span>
            {dueDate && <span className="text-sm text-slate-500">Vencimento: {dueDate}</span>}
          </div>

          <SegmentedControl
            ariaLabel="Forma de pagamento"
            options={METHOD_OPTIONS}
            value={method}
            onChange={handleMethodChange}
          />

          <div role="tabpanel">
            {method === "pix" && (
              <PixPaymentView
                data={pix.data}
                loading={pix.loading}
                error={pix.error}
                invoiceUrl={invoiceUrl}
                onRetry={() => loadPix(true)}
              />
            )}
            {method === "boleto" && (
              <BoletoPaymentView
                data={boleto.data}
                loading={boleto.loading}
                error={boleto.error}
                invoiceUrl={invoiceUrl}
                onRetry={() => loadBoleto(true)}
              />
            )}
            {method === "card" && <HostedInvoiceNotice invoiceUrl={invoiceUrl} />}
          </div>

          {invoiceUrl && method !== "card" && (
            <a
              href={invoiceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 hover:text-slate-900"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Prefere pagar na página do Asaas? Abrir fatura
            </a>
          )}
        </div>
      )}
    </ViewCard>
  );
}
